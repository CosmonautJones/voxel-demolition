"""Tier 1 — F1: Pause on menu (#start) happy-path tests."""

from __future__ import annotations

import math

from tests.harness.audio_spy import get_audio_snapshot
from tests.harness.browser import BrowserSession
from tests.harness.registry import e2e_test
from tests.harness.sim_helpers import (
    is_menu_open,
    open_menu,
    read_gl_roi,
    roi_l1_diff,
    start_game,
    step,
    wait_frames,
)


@e2e_test("T1.F1.01", 1, ["F1"], smoke=True)
def test_f1_pause_freezes_mission_time_and_player(session: BrowserSession) -> None:
    """Opening #start mid-mission freezes real-time mission.t and player motion."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(0)")
        start_game(page)
        page.wait_for_timeout(150)

        # Give the player an upward impulse so any unpaused tick would move pl.y
        page.evaluate("() => { window.DEMO.pl.vy = 6; }")
        open_menu(page)
        assert is_menu_open(page), "F1: #start menu should be open after Escape"

        before = page.evaluate(
            "() => ({ t: window.DEMO.mission.t, y: window.DEMO.pl.y, vy: window.DEMO.pl.vy })"
        )
        page.wait_for_timeout(400)
        after = page.evaluate(
            "() => ({ t: window.DEMO.mission.t, y: window.DEMO.pl.y, vy: window.DEMO.pl.vy })"
        )

        assert abs(after["t"] - before["t"]) < 1e-4, (
            f"F1: mission.t advanced while #start was open ({before['t']:.3f} -> {after['t']:.3f})"
        )
        assert abs(after["y"] - before["y"]) < 1e-4, (
            f"F1: player moved while #start was open (y: {before['y']:.3f} -> {after['y']:.3f})"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F1.02", 1, ["F1"])
def test_f1_clicking_go_resumes_realtime_simulation(session: BrowserSession) -> None:
    """Clicking #go after pausing resumes real-time mission.t progression."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(0)")
        start_game(page)
        page.wait_for_timeout(120)
        open_menu(page)

        t_paused = page.evaluate("() => window.DEMO.mission.t")
        page.wait_for_timeout(250)
        t_still_paused = page.evaluate("() => window.DEMO.mission.t")
        assert abs(t_still_paused - t_paused) < 1e-4, (
            f"F1: mission.t should stay frozen while paused ({t_paused:.3f} -> {t_still_paused:.3f})"
        )

        start_game(page)
        page.wait_for_timeout(350)
        t_resumed = page.evaluate("() => window.DEMO.mission.t")
        assert t_resumed > t_still_paused + 0.10, (
            f"F1: mission.t failed to resume after clicking #go ({t_still_paused:.3f} -> {t_resumed:.3f})"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F1.03", 1, ["F1"])
def test_f1_demo_tick_still_advances_while_menu_open(session: BrowserSession) -> None:
    """window.DEMO.tick(dt) continues stepping directly even while #start is open."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(0)")
        start_game(page)
        open_menu(page)
        assert is_menu_open(page), "F1: #start must be open"

        t0 = page.evaluate("() => window.DEMO.mission.t")
        step(page, n=10, dt=0.05)
        t1 = page.evaluate("() => window.DEMO.mission.t")
        assert t1 >= t0 + 0.40, (
            f"F1: window.DEMO.tick(dt) must still advance simulation while paused ({t0:.3f} -> {t1:.3f})"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F1.04", 1, ["F1"])
def test_f1_held_keys_cleared_on_menu_open(session: BrowserSession) -> None:
    """Held movement keys (KeyW) are cleared when #start opens so player doesn't keep running on resume."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setLevel(1)")
        start_game(page)
        try:
            page.keyboard.down("KeyW")
            page.wait_for_timeout(150)
            open_menu(page)
            # Release on host keyboard only AFTER pause; simulate lost keyup by NOT releasing before resume
            # First verify player doesn't drift while paused
            p_paused = page.evaluate("() => ({ x: window.DEMO.pl.x, z: window.DEMO.pl.z })")
            page.wait_for_timeout(200)
            p_paused2 = page.evaluate("() => ({ x: window.DEMO.pl.x, z: window.DEMO.pl.z })")
            dist_paused = math.hypot(p_paused2["x"] - p_paused["x"], p_paused2["z"] - p_paused["z"])
            assert dist_paused < 0.05, f"F1: player moved {dist_paused:.3f}m while paused"

            # Resume WITHOUT sending keyup — held input must have been cleared on pause
            start_game(page)
            page.evaluate("() => { window.DEMO.pl.vx = 0; window.DEMO.pl.vz = 0; }")
            p0 = page.evaluate("() => ({ x: window.DEMO.pl.x, z: window.DEMO.pl.z })")
            step(page, n=12, dt=0.05)
            p1 = page.evaluate("() => ({ x: window.DEMO.pl.x, z: window.DEMO.pl.z })")
            drift = math.hypot(p1["x"] - p0["x"], p1["z"] - p0["z"])
            assert drift < 0.25, (
                f"F1: held KeyW was not cleared on pause; player drifted {drift:.2f}m after resume"
            )
        finally:
            try:
                page.keyboard.up("KeyW")
            except Exception:
                pass
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F1.05", 1, ["F1"])
def test_f1_continuous_engine_gain_silenced_on_pause(session: BrowserSession) -> None:
    """Continuous engine/hum GainNodes are driven to 0 when #start opens."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setLevel(6)")
        start_game(page)
        # Ensure jet is active and engine audio is running
        page.evaluate(
            """() => {
              if (!window.DEMO.jet.on) window.DEMO.boardJet();
              for (let i = 0; i < 6; i++) window.DEMO.tick(0.05);
            }"""
        )
        page.wait_for_timeout(150)
        before = get_audio_snapshot(page)
        assert before and before["ctxCount"] >= 1, "F1: AudioContext should be initialized after starting game"

        active_non_term = [
            gn["id"]
            for gn in before["allGainNodes"]
            if not gn["connectedToDest"] and (gn["lastTarget"] or 0) > 0.015
        ]

        open_menu(page)
        page.wait_for_timeout(250)
        after = get_audio_snapshot(page)
        after_by_id = {gn["id"]: gn for gn in after["allGainNodes"]}

        assert active_non_term, "F1: expected at least one active continuous engine/hum GainNode in jet mode"
        still_loud = []
        for gid in active_non_term:
            gn = after_by_id.get(gid)
            if gn is not None:
                val = gn["lastTarget"] if gn["lastTarget"] is not None else gn["value"]
                if val is not None and val > 0.02:
                    still_loud.append((gid, val))
        assert not still_loud, (
            f"F1: continuous engine/hum GainNodes were not silenced on pause: {still_loud}"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F1.06", 1, ["F1"])
def test_f1_site_switch_from_menu_updates_camera_and_canvas(session: BrowserSession) -> None:
    """Switching site/mission while #start is open updates rendered scene & camera before closing menu."""
    with session.open_game() as g:
        page = g.page
        assert is_menu_open(page), "F1: #start should be open on initial load"
        wait_frames(page, 3)

        cam0 = page.evaluate(
            "() => ({ x: window.DEMO.camera.position.x, y: window.DEMO.camera.position.y, z: window.DEMO.camera.position.z, scene: window.DEMO.stats().scene })"
        )
        roi0 = read_gl_roi(page, 0.25, 0.25, 0.5, 0.5, grid=12)

        # Switch to a visibly different scene (City, level 4) while #start stays open
        page.evaluate("() => window.DEMO.setLevel(4)")
        wait_frames(page, 4)

        assert is_menu_open(page), "F1: #start should remain open after switching site"
        cam1 = page.evaluate(
            "() => ({ x: window.DEMO.camera.position.x, y: window.DEMO.camera.position.y, z: window.DEMO.camera.position.z, scene: window.DEMO.stats().scene })"
        )
        roi1 = read_gl_roi(page, 0.25, 0.25, 0.5, 0.5, grid=12)

        assert cam1["scene"] != cam0["scene"], "F1: scene name should change after setLevel(4)"
        cam_dist = math.hypot(cam1["x"] - cam0["x"], cam1["z"] - cam0["z"])
        assert cam_dist > 2.0, (
            f"F1: camera did not sync to new spawn while paused (moved only {cam_dist:.2f}m)"
        )
        diff = roi_l1_diff(roi0, roi1)
        assert diff > 2.0, (
            f"F1: WebGL canvas did not re-upload/render new site while #start was open (ROI diff={diff:.2f})"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"
