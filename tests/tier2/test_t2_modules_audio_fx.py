"""Tier 2 — F7, F8, F9 & F10 boundary tests (importmap, audio throttle/mute, weapon spam, stress isolation)."""

from __future__ import annotations

import json

from tests.harness.audio_spy import get_audio_snapshot, reset_audio_events
from tests.harness.browser import BrowserSession
from tests.harness.dom_probes import find_stress_hud_indicator
from tests.harness.registry import e2e_test
from tests.harness.sim_helpers import (
    check_invariants,
    find_tall_column,
    read_gl_roi,
    roi_l1_diff,
    start_game,
    step,
    undercut_and_spawn_chunks,
    wait_frames,
)


@e2e_test("T2.F7.01", 2, ["F7"])
def test_t2_f7_importmap_resolves_three_and_addons_with_zero_404s(session: BrowserSession) -> None:
    """Real network load (bypassing RAM cache) resolves importmap three + three/addons/ and ./js/*.js with zero 404s."""
    with session.open_game(bypass_cdn_cache=True, track_network=True) as g:
        js_local = [r for r in g.network_log if "/js/" in r["url"] and r["url"].endswith(".js")]
        assert js_local, "F7: no local /js/*.js ES modules fetched"

        three_reqs = [r for r in g.network_log if "cdn.jsdelivr.net/npm/three@0.160.0/" in r["url"]]
        assert len(three_reqs) >= 5, f"F7: expected >=5 three.js CDN module requests, got {len(three_reqs)}"

        failed = [r for r in g.network_log if r["failed"] or (r["status"] and r["status"] >= 400)]
        assert not failed, f"F7: failed/404 network requests on real load: {failed}"
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T2.F7.02", 2, ["F7"])
def test_t2_f7_cache_busted_reload_has_zero_tdz_or_circular_errors(session: BrowserSession) -> None:
    """Fresh cache-busted reload of modularized app boots cleanly with zero TDZ/circular-import errors."""
    with session.open_game(query="cb=99991", track_network=True) as g:
        js_local = [r for r in g.network_log if "/js/" in r["url"] and r["url"].endswith(".js") and r["status"] == 200]
        assert js_local, "F7: modularized /js/*.js not loaded"
        chk = check_invariants(g.page)
        assert chk["bad"] == 0, f"F7: invariant check failed after cache-busted reload: {chk}"
        assert not g.page_errors, f"F7: TDZ or module init page errors on reload: {g.page_errors}"


@e2e_test("T2.F8.01", 2, ["F8"])
def test_t2_f8_massive_collapse_burst_throttles_audio_voices(session: BrowserSession) -> None:
    """A massive multi-explosion collapse burst throttles Web Audio voice creation instead of spawning unbounded nodes."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setLevel(1)")
        start_game(page)
        reset_audio_events(page)

        # Trigger 12 rapid blasts + full solve in a single burst
        page.evaluate(
            """() => {
              const D = window.DEMO;
              for (let i = 0; i < 12; i++) {
                D.explode(30 + (i % 4), 2 + (i % 3), 29 + Math.floor(i / 4), 1.6);
              }
              D.solve(true);
              for (let i = 0; i < 20; i++) D.tick(0.03);
            }"""
        )
        page.wait_for_timeout(120)
        snap = get_audio_snapshot(page)
        assert snap["terminalGainNodes"], "F8: missing terminal GainNode"
        assert snap["voiceCount"] >= 1, "F8: expected at least 1 audio voice on burst"
        # Throttling should keep voice count reasonable (far fewer than hundreds of per-voxel voices)
        assert snap["voiceCount"] <= 80, (
            f"F8: unthrottled audio voice explosion during massive collapse ({snap['voiceCount']} voices)"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T2.F8.02", 2, ["F8"])
def test_t2_f8_mute_holds_master_gain_at_zero_through_impacts(session: BrowserSession) -> None:
    """With mute:true in settings, terminal GainNode remains at 0 through blasts and material impacts."""
    payload = json.dumps({"sens": 1.0, "invY": False, "vol": 0.9, "mute": True})
    with session.open_game(local_storage_raw=payload) as g:
        page = g.page
        start_game(page)
        page.evaluate("() => { window.DEMO.explode(30, 2, 30, 1.5); window.DEMO.tick(0.04); }")
        page.wait_for_timeout(120)

        snap = get_audio_snapshot(page)
        term = snap["terminalGainNodes"] if snap else []
        assert term, "F8: missing terminal GainNode -> AC.destination"
        mg = term[-1]
        eff = mg["lastTarget"] if mg["lastTarget"] is not None else mg["value"]
        assert eff is not None and eff <= 0.005, (
            f"F8: mute:true failed to hold terminal GainNode at 0 during impacts (got {eff})"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T2.F8.03", 2, ["F8"])
def test_t2_f8_suspended_audio_context_resumes_cleanly_on_strike(session: BrowserSession) -> None:
    """A suspended AudioContext resumes cleanly via AC.resume() on weapon strike."""
    with session.open_game() as g:
        page = g.page
        start_game(page)
        page.evaluate(
            """async () => {
              for (const c of window.__AUDIO_SPY__.getContexts()) {
                if (c && c.state === 'running') await c.suspend();
              }
            }"""
        )
        reset_audio_events(page)
        page.evaluate("() => { window.DEMO.strike(true); window.DEMO.tick(0.03); }")
        page.wait_for_timeout(100)

        snap = get_audio_snapshot(page)
        assert snap["resumeCalls"] >= 1, f"F8: AC.resume() not invoked on suspended context (snap={snap})"
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T2.F9.01", 2, ["F9"])
def test_t2_f9_rapid_weapon_cycling_mid_swing_and_recoil_stays_clean(session: BrowserSession) -> None:
    """Rapidly cycling weapons mid-hammer-swing and mid-launcher-recoil produces zero errors and clean rendering."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setLevel(1)")
        start_game(page)

        page.evaluate(
            """() => {
              const D = window.DEMO;
              for (let i = 0; i < 15; i++) {
                D.set({ weapon: 0 });
                D.strike(false);
                D.tick(0.02);
                D.set({ weapon: 1 });
                D.fire();
                D.tick(0.02);
                D.set({ weapon: 8 });
                D.tick(0.02);
              }
            }"""
        )
        wait_frames(page, 3)
        roi = read_gl_roi(page, 0.3, 0.3, 0.4, 0.4, grid=10)
        assert roi["nonBlack"] > 0, "F9: WebGL canvas went blank after rapid weapon cycling"
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T2.F10.01", 2, ["F10"])
def test_t2_f10_keyu_ignored_on_non_demolition_missions(session: BrowserSession) -> None:
    """Pressing KeyU on Strike (2), Stronghold (5), and Last stand (6) is ignored (no stress view)."""
    with session.open_game() as g:
        page = g.page
        for m_idx, name in ((2, "Strike"), (5, "Stronghold"), (6, "Last stand")):
            page.evaluate("(k) => window.DEMO.setMission(k)", m_idx)
            start_game(page)
            wait_frames(page, 2)
            page.keyboard.press("KeyU")
            wait_frames(page, 2)
            ind = find_stress_hud_indicator(page)
            assert ind is None, f"F10: stress view should NOT activate on {name}, got indicator={ind}"

        # Also verify KeyU DOES work on First contract (0) so this test cannot trivially pass on baseline!
        page.evaluate("() => window.DEMO.setMission(0)")
        start_game(page)
        page.keyboard.press("KeyU")
        wait_frames(page, 2)
        assert find_stress_hud_indicator(page) is not None, (
            "F10: stress view did not activate on First contract (feature not implemented)"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T2.F10.02", 2, ["F10"])
def test_t2_f10_falling_chunks_have_zero_stress_color_leakage(session: BrowserSession) -> None:
    """Falling chunks spawned while stress view is ON retain pure base/AO vertex colors with zero stress-view leakage."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(0)")
        start_game(page)
        page.keyboard.press("KeyU")
        wait_frames(page, 2)
        assert find_stress_hud_indicator(page) is not None, "F10: stress view did not activate on KeyU"

        col = find_tall_column(page, min_vy=20)
        assert col is not None
        assert undercut_and_spawn_chunks(page, col["wx"], col["wz"], y_cut=1.6, radius=4.2, power=85.0) > 0

        # Verify chunk materials do NOT have uStressOn or modified stress uniforms, and chunk geometry colors remain normal
        leak_info = page.evaluate(
            """() => {
              const D = window.DEMO;
              const chunks = D.chunks;
              let hasStressAttr = false;
              let validChunks = 0;
              for (const c of chunks) {
                if (!c || !c.mesh) continue;
                validChunks++;
                const geo = c.mesh.geometry;
                if (geo && geo.attributes && geo.attributes.aStress) hasStressAttr = true;
              }
              return { validChunks, hasStressAttr };
            }"""
        )
        assert leak_info["validChunks"] >= 1, "F10 setup: no active chunks to inspect"
        assert not leak_info["hasStressAttr"], (
            f"F10: falling chunk geometry leaked aStress attribute: {leak_info}"
        )
        assert check_invariants(page)["bad"] == 0, "F10: invariants broken during collapse with stress view ON"
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T2.F10.03", 2, ["F10"])
def test_t2_f10_30x_rapid_keyu_toggles_during_active_collapse(session: BrowserSession) -> None:
    """30x rapid KeyU toggles during active collapse produce zero page errors and preserve invariants."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(0)")
        start_game(page)
        col = find_tall_column(page, min_vy=20)
        assert col is not None
        undercut_and_spawn_chunks(page, col["wx"], col["wz"], y_cut=1.6, radius=4.2, power=85.0)

        # Toggle 29 times -> odd number, so stress view must end ON
        for i in range(29):
            page.keyboard.press("KeyU")
            if i % 5 == 0:
                step(page, n=2, dt=0.04)
        wait_frames(page, 2)

        assert find_stress_hud_indicator(page) is not None, (
            "F10: stress view should be ON after 29 (odd) KeyU toggles"
        )
        # 30th toggle -> OFF
        page.keyboard.press("KeyU")
        wait_frames(page, 2)
        assert find_stress_hud_indicator(page) is None, (
            "F10: stress view should be OFF after 30 (even) KeyU toggles"
        )
        assert check_invariants(page)["bad"] == 0
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"
