"""Tier 2 — F1 & F2 boundary, spam, vehicle-pause, and corrupted localStorage tests."""

from __future__ import annotations

import json
import math

from tests.harness.audio_spy import get_audio_snapshot
from tests.harness.browser import BrowserSession
from tests.harness.dom_probes import find_setting_control, set_setting_control
from tests.harness.registry import e2e_test
from tests.harness.sim_helpers import (
    get_voxdemo_storage,
    is_menu_open,
    open_menu,
    start_game,
)


@e2e_test("T2.F1.01", 2, ["F1"])
def test_t2_f1_rapid_20x_pause_unpause_spam(session: BrowserSession) -> None:
    """Rapid 20x pause/unpause spam leaves simulation healthy, paused when #start is open, and zero errors."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(0)")
        start_game(page)

        for _ in range(20):
            open_menu(page)
            start_game(page)

        open_menu(page)
        assert is_menu_open(page), "F1: #start should be open after rapid toggle sequence"
        t0 = page.evaluate("() => window.DEMO.mission.t")
        page.wait_for_timeout(250)
        t1 = page.evaluate("() => window.DEMO.mission.t")
        assert abs(t1 - t0) < 1e-4, f"F1: mission.t drifted after 20x pause spam ({t0:.3f} -> {t1:.3f})"
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T2.F1.02", 2, ["F1"])
def test_t2_f1_pause_in_jet_tank_brute_freezes_motion_and_silences_engine(session: BrowserSession) -> None:
    """Opening #start while piloting jet, tank, or brute freezes vehicle motion and silences engine audio."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setLevel(6)")
        start_game(page)

        # Jet mode
        page.evaluate("() => { if (!window.DEMO.jet.on) window.DEMO.boardJet(); }")
        page.wait_for_timeout(150)
        open_menu(page)
        j0 = page.evaluate("() => ({ x: window.DEMO.jet.pos.x, z: window.DEMO.jet.pos.z })")
        page.wait_for_timeout(300)
        j1 = page.evaluate("() => ({ x: window.DEMO.jet.pos.x, z: window.DEMO.jet.pos.z })")
        jet_move = math.hypot(j1["x"] - j0["x"], j1["z"] - j0["z"])
        assert jet_move < 0.05, f"F1: jet kept flying while #start was open (moved {jet_move:.2f}m)"

        snap = get_audio_snapshot(page)
        loud = [
            (gn["id"], gn["lastTarget"])
            for gn in snap["allGainNodes"]
            if not gn["connectedToDest"] and (gn["lastTarget"] or 0) > 0.02
        ]
        assert not loud, f"F1: continuous engine gain remained active while paused in jet: {loud}"

        # Tank mode
        start_game(page)
        page.evaluate("() => { if (window.DEMO.jet.on) window.DEMO.boardJet(); window.DEMO.tankToggle(); window.DEMO.myTank.spd = 12; }")
        open_menu(page)
        tk0 = page.evaluate("() => ({ x: window.DEMO.myTank.g.position.x, z: window.DEMO.myTank.g.position.z })")
        page.wait_for_timeout(250)
        tk1 = page.evaluate("() => ({ x: window.DEMO.myTank.g.position.x, z: window.DEMO.myTank.g.position.z })")
        assert math.hypot(tk1["x"] - tk0["x"], tk1["z"] - tk0["z"]) < 0.05, "F1: tank moved while paused"

        # Brute mode
        start_game(page)
        page.evaluate("() => { window.DEMO.tankToggle(); window.DEMO.bruteToggle(); window.DEMO.pl.vy = 5; }")
        open_menu(page)
        b0 = page.evaluate("() => window.DEMO.pl.y")
        page.wait_for_timeout(250)
        b1 = page.evaluate("() => window.DEMO.pl.y")
        assert abs(b1 - b0) < 0.05, f"F1: brute moved while paused (y {b0:.2f} -> {b1:.2f})"
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T2.F2.01", 2, ["F2"])
def test_t2_f2_corrupted_localstorage_json_recovers_cleanly(session: BrowserSession) -> None:
    """Corrupted localStorage['voxdemo'] values ('{bad', 'null', '[]', '\"str\"') never crash boot and fall back to defaults."""
    for bad_raw in ("{bad json", "null", "[]", '"just-a-string"'):
        with session.open_game(local_storage_raw=bad_raw) as g:
            page = g.page
            assert find_setting_control(page, "sensitivity") is not None, (
                f"F2: settings UI missing after corrupted localStorage={bad_raw!r}"
            )
            # Trigger a save via setting control and ensure valid JSON is persisted
            res = set_setting_control(page, "sensitivity", 1.2)
            assert res.get("ok"), f"F2: failed to adjust sensitivity after corrupted storage {bad_raw!r}"
            _, parsed = get_voxdemo_storage(page)
            assert isinstance(parsed, dict) and abs(float(parsed.get("sens", 0)) - 1.2) < 0.15, (
                f"F2: failed to recover valid settings dict after {bad_raw!r}: {parsed}"
            )
            assert not g.page_errors, f"Uncaught page errors for {bad_raw!r}: {g.page_errors}"


@e2e_test("T2.F2.02", 2, ["F2"])
def test_t2_f2_out_of_range_and_wrong_type_fields_sanitized(session: BrowserSession) -> None:
    """Out-of-range and wrong-type settings fields in localStorage['voxdemo'] are clamped/defaulted safely."""
    bad_payload = json.dumps({
        "sens": 999,
        "vol": -5,
        "invY": 1,
        "mute": "yes",
    })
    with session.open_game(local_storage_raw=bad_payload) as g:
        page = g.page
        sens_ctrl = find_setting_control(page, "sensitivity")
        vol_ctrl = find_setting_control(page, "volume")
        inv_ctrl = find_setting_control(page, "invert_y")
        mute_ctrl = find_setting_control(page, "mute")
        assert sens_ctrl and vol_ctrl and inv_ctrl and mute_ctrl, "F2: missing settings controls"

        sens_val = float(sens_ctrl["value"])
        assert 0.2 <= sens_val <= 3.0, f"F2: out-of-range sens=999 was not clamped/defaulted (UI={sens_val})"

        vol_val = float(vol_ctrl["value"])
        max_v = float(vol_ctrl["max"]) if vol_ctrl["max"] else 1.0
        norm_vol = vol_val / max_v if max_v > 2 else vol_val
        assert 0.0 <= norm_vol <= 1.0, f"F2: out-of-range vol=-5 was not clamped/defaulted (UI={vol_val})"

        # Wrong-type non-boolean invY=1 and mute="yes" should default to false
        assert inv_ctrl["checked"] is not True and inv_ctrl["pressed"] is not True, (
            f"F2: wrong-type invY=1 should default to false, got {inv_ctrl}"
        )
        assert mute_ctrl["checked"] is not True and mute_ctrl["pressed"] is not True, (
            f"F2: wrong-type mute='yes' should default to false, got {mute_ctrl}"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T2.F2.03", 2, ["F2"])
def test_t2_f2_exact_boundary_values_accepted(session: BrowserSession) -> None:
    """Exact boundary values (sens=0.2, sens=3.0, vol=0.0, vol=1.0) are accepted and persisted without NaN."""
    for sens_b, vol_b in ((0.2, 0.0), (3.0, 1.0)):
        payload = json.dumps({"sens": sens_b, "vol": vol_b, "invY": False, "mute": False})
        with session.open_game(local_storage_raw=payload) as g:
            page = g.page
            assert find_setting_control(page, "sensitivity") is not None, "F2: sensitivity control missing"
            start_game(page)
            # Mouse move with boundary sensitivity must produce finite yaw
            page.evaluate(
                """() => {
                  window.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, movementX: 40, movementY: 20 }));
                }"""
            )
            pl = page.evaluate("() => ({ yaw: window.DEMO.pl.yaw, pitch: window.DEMO.pl.pitch })")
            assert math.isfinite(pl["yaw"]) and math.isfinite(pl["pitch"]), (
                f"F2: non-finite look angles at boundary sens={sens_b}: {pl}"
            )
            snap = get_audio_snapshot(page)
            term = snap["terminalGainNodes"] if snap else []
            assert term, "F2: missing terminal GainNode"
            eff = term[-1]["lastTarget"] if term[-1]["lastTarget"] is not None else term[-1]["value"]
            assert eff is not None and abs(eff - vol_b) < 0.08, (
                f"F2: terminal GainNode did not match boundary vol={vol_b} (got {eff})"
            )
            assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"
