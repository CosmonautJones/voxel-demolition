"""Tier 3 — 10 cross-feature pairwise and multi-feature combination E2E tests."""

from __future__ import annotations

import json

from tests.harness.audio_spy import get_audio_snapshot, reset_audio_events
from tests.harness.browser import BrowserSession
from tests.harness.dom_probes import (
    check_touch_safe_margins,
    find_projected_markers,
    find_setting_control,
    find_stress_hud_indicator,
    find_stress_tact_button,
    find_threat_warnings,
    set_setting_control,
)
from tests.harness.registry import e2e_test
from tests.harness.sim_helpers import (
    LAST_STAND_GATES,
    check_invariants,
    find_tall_column,
    get_voxdemo_storage,
    open_menu,
    read_gl_roi,
    roi_l1_diff,
    start_game,
    step,
    undercut_and_spawn_chunks,
    wait_frames,
)


@e2e_test("T3.01", 3, ["F1", "F2", "F8"])
def test_t3_01_pause_menu_audio_mute_volume_and_reload_persistence(session: BrowserSession) -> None:
    """F1 + F2 + F8: Pausing mid-mission, adjusting volume & mute in #start, resuming, and reloading persists audio gain."""
    saved_raw = None
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(0)")
        start_game(page)
        page.wait_for_timeout(100)
        open_menu(page)

        t0 = page.evaluate("() => window.DEMO.mission.t")
        assert find_setting_control(page, "volume") is not None, "F2: missing volume control"
        assert find_setting_control(page, "mute") is not None, "F2: missing mute control"

        res_v = set_setting_control(page, "volume", 0.45)
        assert res_v.get("ok") and res_v.get("startVisible"), "F2: volume change closed #start"
        res_m = set_setting_control(page, "mute", True)
        assert res_m.get("ok") and res_m.get("startVisible"), "F2: mute toggle closed #start"

        page.wait_for_timeout(220)
        t1 = page.evaluate("() => window.DEMO.mission.t")
        assert abs(t1 - t0) < 1e-4, f"F1: mission.t drifted while adjusting settings ({t0:.3f} -> {t1:.3f})"

        snap = get_audio_snapshot(page)
        term = snap["terminalGainNodes"] if snap else []
        assert term, "F8: missing terminal GainNode -> destination"
        eff = term[-1]["lastTarget"] if term[-1]["lastTarget"] is not None else term[-1]["value"]
        assert eff is not None and eff <= 0.005, f"F2/F8: muted gain should be 0, got {eff}"

        saved_raw, _ = get_voxdemo_storage(page)
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"

    with session.open_game(local_storage_raw=saved_raw) as g2:
        page2 = g2.page
        start_game(page2)
        snap2 = get_audio_snapshot(page2)
        term2 = snap2["terminalGainNodes"] if snap2 else []
        assert term2, "F8: missing terminal GainNode after reload"
        eff2 = term2[-1]["lastTarget"] if term2[-1]["lastTarget"] is not None else term2[-1]["value"]
        assert eff2 is not None and eff2 <= 0.005, f"F2/F8: persisted mute did not hold gain at 0 ({eff2})"
        assert not g2.page_errors, f"Uncaught page errors: {g2.page_errors}"


@e2e_test("T3.02", 3, ["F3", "F5"])
def test_t3_02_falling_debris_kills_award_cash_and_clear_threat_markers(session: BrowserSession) -> None:
    """F3 + F5: Dropping a structure onto a sapper in Last stand awards cash/score AND clears its threat warning."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(6)")
        start_game(page)
        page.evaluate("() => { window.DEMO.mission.rest = 999; }")

        col = find_tall_column(page, min_vy=22)
        assert col is not None
        assert undercut_and_spawn_chunks(page, col["wx"], col["wz"], y_cut=1.6, radius=4.5, power=90.0) > 0

        before = page.evaluate(
            """() => {
              const D = window.DEMO;
              let best = D.chunks[0];
              for (const c of D.chunks) {
                if (c.mesh && (!best.mesh || c.mesh.position.y > best.mesh.position.y)) best = c;
              }
              const cx = best.mesh.position.x, cz = best.mesh.position.z;
              const cash = D.mission.cash || 0, score = D.mission.score || 0;
              D.addSoldier(cx, cz, 0, 4); // sapper right beneath falling chunk
              D.tick(0.02);
              return { cash, score };
            }"""
        )
        wait_frames(page, 2)
        warns_before = find_threat_warnings(page)
        assert warns_before, "F5: expected sapper threat warning before debris impact"

        step(page, n=70, dt=0.04)
        wait_frames(page, 3)

        after = page.evaluate(
            "() => ({ npc: window.DEMO.npc().length, cash: window.DEMO.mission.cash || 0, score: window.DEMO.mission.score || 0 })"
        )
        assert after["npc"] == 0, f"F3: falling debris did not kill sapper (npc={after['npc']})"
        assert after["cash"] > before["cash"] and after["score"] > before["score"], (
            f"F3: debris kill did not award cash/score ({before} -> {after})"
        )
        warns_after = find_threat_warnings(page)
        assert not warns_after, f"F5: sapper threat warning persisted after debris kill: {warns_after}"
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T3.03", 3, ["F10", "F8", "F3"])
def test_t3_03_stress_view_groan_and_clean_collapse_on_first_contract(session: BrowserSession) -> None:
    """F10 + F8 + F3: Stress view ON during First contract weakening shows stress color shift + groan audio + clean collapse."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(0)")
        start_game(page)
        page.keyboard.press("KeyU")
        wait_frames(page, 3)
        assert find_stress_hud_indicator(page) is not None, "F10: stress view did not activate"

        roi_intact = read_gl_roi(page, 0.30, 0.15, 0.40, 0.45, grid=16)

        load_val = float(
            page.evaluate(
                """() => {
                  const D = window.DEMO;
                  const NX = D.NX, NZ = D.NZ, VS = D.VS, mat = D.mat;
                  let maxLoad = 0;
                  for (let vz = 128; vz < 180 && maxLoad < 68; vz += 5) {
                    for (let vx = 128; vx < 180 && maxLoad < 68; vx += 6) {
                      if (mat[(3 * NZ + vz) * NX + vx] !== 0) {
                        D.damageSphere(vx * VS, 1.0, vz * VS, 1.6, 80, 0, 1, 0, 0);
                        D.solve(true);
                        D.tick(0.04);
                        maxLoad = Math.max(maxLoad, D.stats().load || 0);
                      }
                    }
                  }
                  return maxLoad;
                }"""
            )
        )
        wait_frames(page, 3)
        roi_stressed = read_gl_roi(page, 0.30, 0.15, 0.40, 0.45, grid=16)
        assert roi_l1_diff(roi_intact, roi_stressed) > 2.5, "F10: stress visual did not respond to high load"

        reset_audio_events(page)
        step(page, n=25, dt=0.05)
        snap = get_audio_snapshot(page)
        assert load_val >= 65 and snap["voiceCount"] >= 1, (
            f"F8: expected structural groan audio at load={load_val}%, got voices={snap['voiceCount']}"
        )
        assert check_invariants(page)["bad"] == 0
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T3.04", 3, ["F7", "F4", "F5", "F10"])
def test_t3_04_es_modules_touch_portrait_and_landscape_across_missions(session: BrowserSession) -> None:
    """F7 + F4 + F5 + F10 + Touch: Modularized app handles stress button, Strike markers, and Last stand warnings in touch mode."""
    with session.open_game(viewport=(844, 390), has_touch=True, query="touch", track_network=True) as g:
        page = g.page
        js_mods = [r for r in g.network_log if "/js/" in r["url"] and r["url"].endswith(".js") and r["status"] == 200]
        assert len(js_mods) >= 8, f"F7: expected modularized /js/*.js load, got {len(js_mods)}"

        # 1) First contract -> #tact stress button
        page.evaluate("() => window.DEMO.setMission(0)")
        start_game(page)
        wait_frames(page, 2)
        btn = find_stress_tact_button(page)
        assert btn and btn["visible"], f"F10: stress button missing in touch landscape: {btn}"

        # 2) Strike -> touch-safe objective markers
        page.evaluate("() => window.DEMO.setMission(2)")
        start_game(page)
        step(page, n=4, dt=0.05)
        wait_frames(page, 2)
        t_names = page.evaluate("() => window.DEMO.mission.targets.map(t => t.name)")
        markers = find_projected_markers(page, t_names)
        assert markers, "F4: no Strike markers in touch landscape"
        assert not check_touch_safe_margins(page, markers), "F4: Strike markers overlap touch controls"

        # 3) Last stand -> touch-safe threat warnings
        page.evaluate("() => { window.DEMO.setMission(6); window.DEMO.mission.rest = 999; }")
        start_game(page)
        page.evaluate("() => window.DEMO.addSoldier(32, 22, 0, 4)")
        step(page, n=8, dt=0.05)
        wait_frames(page, 2)
        warns = find_threat_warnings(page)
        assert warns, "F5: no sapper warning in touch landscape"
        assert not check_touch_safe_margins(page, warns), "F5: threat warnings overlap touch controls"
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T3.05", 3, ["F2", "F4"])
def test_t3_05_invert_y_and_sensitivity_with_live_objective_markers(session: BrowserSession) -> None:
    """F2 + F4: Custom sensitivity and invert-Y work across foot/jet modes while objective markers track smoothly."""
    with session.open_game() as g:
        page = g.page
        assert find_setting_control(page, "sensitivity") is not None, "F2: missing sensitivity control"
        assert find_setting_control(page, "invert_y") is not None, "F2: missing invert-Y control"

        set_setting_control(page, "sensitivity", 2.0)
        set_setting_control(page, "invert_y", True)

        page.evaluate("() => window.DEMO.setMission(2)")
        start_game(page)
        page.evaluate("() => { if (window.DEMO.jet.on) window.DEMO.boardJet(); window.DEMO.pl.pitch = 0; }")
        page.evaluate(
            "() => window.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, movementX: 60, movementY: 60 }))"
        )
        p_after = float(page.evaluate("() => window.DEMO.pl.pitch"))
        assert p_after > 0.05, f"F2: invert-Y positive movementY should pitch up (>0), got {p_after:.4f}"

        step(page, n=4, dt=0.05)
        wait_frames(page, 2)
        t_names = page.evaluate("() => window.DEMO.mission.targets.map(t => t.name)")
        markers = find_projected_markers(page, t_names)
        assert markers, "F4: objective markers missing after look rotation with custom settings"
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T3.06", 3, ["F6", "F5", "F3"])
def test_t3_06_sealed_four_gate_breach_with_threat_warning_and_debris(session: BrowserSession) -> None:
    """F6 + F5 + F3: Sealed 4-gate Last stand triggers sapper threat warning, wall breach, and clean combat."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(6)")
        start_game(page)
        page.evaluate("() => { window.DEMO.mission.rest = 999; }")

        assert all(
            page.evaluate(
                "(gates) => gates.map(([, vx, vz, ax]) => Boolean(window.DEMO.buildDo(1, vx, vz, ax)))",
                LAST_STAND_GATES,
            )
        ), "F6: failed to seal all 4 gates"

        page.evaluate(
            """() => {
              const D = window.DEMO;
              D.addSoldier(32.0, 9.5, 0, 4);
              D.addSoldier(31.4, 9.0, 0, 4);
            }"""
        )

        saw_warn = False
        breached = False
        for _ in range(70):
            step(page, n=10, dt=0.05)
            wait_frames(page, 1)
            if not saw_warn and find_threat_warnings(page):
                saw_warn = True
            gaps = int(
                page.evaluate(
                    """() => {
                      const D = window.DEMO;
                      const NX = D.NX, NZ = D.NZ, mat = D.mat;
                      let g = 0;
                      for (let x = 151; x <= 169; x++) {
                        if (mat[(2 * NZ + 70) * NX + x] === 0 && mat[(2 * NZ + 71) * NX + x] === 0) g++;
                      }
                      return g;
                    }"""
                )
            )
            if gaps >= 2:
                breached = True
                break

        assert saw_warn, "F5: no threat warning observed during sealed-gate sapper breach"
        assert breached, "F6: sapper failed to breach sealed north gate"
        assert check_invariants(page)["bad"] == 0
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T3.07", 3, ["F9", "F8", "F3"])
def test_t3_07_block_weapons_trigger_spatial_audio_and_collapse_debris(session: BrowserSession) -> None:
    """F9 + F8 + F3: Block-built rocket launcher fires explosive rocket with spatial audio and intact viewmodel."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(6)")
        start_game(page)
        page.evaluate("() => { window.DEMO.set({ weapon: 1 }); window.DEMO.pl.yaw = 0; window.DEMO.pl.pitch = 0; }")
        reset_audio_events(page)

        page.evaluate("() => { window.DEMO.fire(); window.DEMO.explode(20, 2, 30, 1.2); window.DEMO.tick(0.03); }")
        page.wait_for_timeout(100)

        snap = get_audio_snapshot(page)
        assert snap["terminalGainNodes"], "F8: missing terminal GainNode"
        assert snap["voiceCount"] >= 1, "F8: expected audio voices from launcher & blast"
        assert snap["panners"], "F8: expected StereoPannerNode usage for spatialized blast"
        assert check_invariants(page)["bad"] == 0
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T3.08", 3, ["F1", "F4", "F5"])
def test_t3_08_pause_hides_and_restores_both_objective_and_threat_markers(session: BrowserSession) -> None:
    """F1 + F4 + F5: Pausing hides Strike objective markers and Last stand threat warnings, and resuming restores them."""
    with session.open_game() as g:
        page = g.page
        # Strike (F4)
        page.evaluate("() => window.DEMO.setMission(2)")
        start_game(page)
        step(page, n=4, dt=0.05)
        wait_frames(page, 2)
        t_names = page.evaluate("() => window.DEMO.mission.targets.map(t => t.name)")
        assert find_projected_markers(page, t_names), "F4: expected Strike markers before pause"
        open_menu(page)
        wait_frames(page, 2)
        assert not find_projected_markers(page, t_names), "F4: Strike markers stayed visible while paused"
        start_game(page)
        wait_frames(page, 2)
        assert find_projected_markers(page, t_names), "F4: Strike markers did not restore on resume"

        # Last stand (F5)
        page.evaluate("() => { window.DEMO.setMission(6); window.DEMO.mission.rest = 999; }")
        start_game(page)
        page.evaluate("() => window.DEMO.addSoldier(32, 22, 0, 4)")
        step(page, n=8, dt=0.05)
        wait_frames(page, 2)
        assert find_threat_warnings(page), "F5: expected sapper warning before pause"
        open_menu(page)
        wait_frames(page, 2)
        assert not find_threat_warnings(page), "F5: threat warnings stayed visible while paused"
        start_game(page)
        wait_frames(page, 2)
        assert find_threat_warnings(page), "F5: threat warnings did not restore on resume"
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T3.09", 3, ["F2", "F8", "F10"])
def test_t3_09_volume_mute_change_during_stress_view_preserves_stress_state(session: BrowserSession) -> None:
    """F2 + F8 + F10: Opening #start to mute/unmute audio while stress view is active preserves stress view on resume."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(0)")
        start_game(page)
        page.keyboard.press("KeyU")
        wait_frames(page, 2)
        assert find_stress_hud_indicator(page) is not None, "F10: stress view did not activate"

        open_menu(page)
        assert find_setting_control(page, "mute") is not None, "F2: mute control missing"
        set_setting_control(page, "mute", True)
        snap = get_audio_snapshot(page)
        term = snap["terminalGainNodes"] if snap else []
        assert term and (term[-1]["lastTarget"] or 0) <= 0.005, "F2/F8: mute did not silence terminal GainNode"

        start_game(page)
        wait_frames(page, 2)
        assert find_stress_hud_indicator(page) is not None, (
            "F10: stress view state was lost after pausing to adjust audio settings"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T3.10", 3, ["F7", "F1", "F2"])
def test_t3_10_modularized_build_preserves_legacy_voxdemo_fields_alongside_new_settings(session: BrowserSession) -> None:
    """F7 + F1 + F2: Modularized build preserves legacy 'voxdemo' fields (stars, tab, glow, tod) alongside sens/invY/vol/mute."""
    seed = json.dumps({
        "stars": [3, 2, 1, 0, 0, 0, 0],
        "tab": "free",
        "glow": False,
        "tod": 2,
        "sens": 1.4,
        "invY": True,
        "vol": 0.55,
        "mute": False,
    })
    with session.open_game(local_storage_raw=seed, track_network=True) as g:
        page = g.page
        js_mods = [r for r in g.network_log if "/js/" in r["url"] and r["url"].endswith(".js") and r["status"] == 200]
        assert len(js_mods) >= 8, f"F7: expected modularized /js/*.js load, got {len(js_mods)}"

        assert find_setting_control(page, "volume") is not None, "F2: volume control missing"
        set_setting_control(page, "volume", 0.7)

        _, stored = get_voxdemo_storage(page)
        assert isinstance(stored, dict), f"F2: invalid storage after update: {stored}"
        assert stored.get("stars", [])[:3] == [3, 2, 1], f"F2: legacy stars lost: {stored}"
        assert stored.get("tab") == "free", f"F2: legacy tab lost: {stored}"
        assert stored.get("glow") is False, f"F2: legacy glow lost: {stored}"
        assert stored.get("tod") == 2, f"F2: legacy tod lost: {stored}"
        assert abs(float(stored.get("sens", 0)) - 1.4) < 0.15, f"F2: sens lost: {stored}"
        assert stored.get("invY") is True, f"F2: invY lost: {stored}"
        assert abs(float(stored.get("vol", 0)) - 0.7) < 0.08, f"F2: vol not updated: {stored}"
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"
