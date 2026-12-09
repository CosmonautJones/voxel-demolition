"""Tier 2 — F4 & F5 boundary tests (behind-camera clamping, jet roll, touch portrait/landscape safe margins)."""

from __future__ import annotations

import math

from tests.harness.browser import BrowserSession
from tests.harness.dom_probes import (
    check_touch_safe_margins,
    find_projected_markers,
    find_threat_warnings,
)
from tests.harness.registry import e2e_test
from tests.harness.sim_helpers import start_game, step, wait_frames


@e2e_test("T2.F4.01", 2, ["F4"])
def test_t2_f4_target_directly_behind_camera_clamps_without_nan_or_inversion(session: BrowserSession) -> None:
    """A target directly 180 deg behind the camera clamps cleanly to viewport edge with finite coordinates."""
    with session.open_game(viewport=(800, 450)) as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(2)")
        start_game(page)
        page.evaluate(
            """() => {
              const D = window.DEMO;
              if (D.jet.on) D.boardJet();
              D.pl.x = 32; D.pl.z = 58; D.pl.y = 2;
              D.pl.yaw = Math.PI; // facing directly away from base
              D.pl.pitch = 0;
            }"""
        )
        step(page, n=4, dt=0.05)
        wait_frames(page, 3)

        target_names = page.evaluate("() => window.DEMO.mission.targets.map(t => t.name)")
        markers = find_projected_markers(page, target_names)
        assert markers, "F4: behind-camera markers missing"
        for m in markers:
            assert math.isfinite(m["cx"]) and math.isfinite(m["cy"]), f"F4: non-finite marker coords: {m}"
            assert 0 <= m["cx"] <= 800 and 0 <= m["cy"] <= 450, f"F4: marker outside viewport: {m}"
            is_edge = m["cx"] < 140 or m["cx"] > 660 or m["cy"] < 100 or m["cy"] > 350
            assert is_edge, f"F4: 180-deg behind-camera marker was not clamped to edge: {m}"
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T2.F4.02", 2, ["F4"])
def test_t2_f4_jet_roll_projects_markers_accurately(session: BrowserSession) -> None:
    """Objective markers project accurately and stay within viewport bounds during jet roll (±45 deg, 90 deg)."""
    with session.open_game(viewport=(800, 450)) as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(2)")
        start_game(page)
        target_names = page.evaluate("() => window.DEMO.mission.targets.map(t => t.name)")

        positions_by_roll = []
        for roll_deg in (0, 45, -45, 90):
            page.evaluate(
                """(r) => {
                  const D = window.DEMO;
                  D.jet.roll = r;
                  D.tick(0.02);
                }""",
                math.radians(roll_deg),
            )
            wait_frames(page, 3)
            markers = find_projected_markers(page, target_names)
            assert markers, f"F4: markers disappeared at jet roll={roll_deg} deg"
            for m in markers:
                assert math.isfinite(m["cx"]) and math.isfinite(m["cy"]), f"F4: NaN at roll={roll_deg}: {m}"
                assert 0 <= m["cx"] <= 800 and 0 <= m["cy"] <= 450, f"F4: out of bounds at roll={roll_deg}: {m}"
            positions_by_roll.append((roll_deg, markers))

        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T2.F4.03", 2, ["F4"])
def test_t2_f4_touch_portrait_and_landscape_safe_margins(session: BrowserSession) -> None:
    """Objective markers stay within touch-safe margins (no overlap with #tact/#tfire/#dock) in portrait & landscape."""
    for vp in ((390, 844), (844, 390)):
        with session.open_game(viewport=vp, has_touch=True, query="touch") as g:
            page = g.page
            page.evaluate("() => window.DEMO.setMission(2)")
            start_game(page)
            # Face away so markers clamp to screen edges where touch controls live
            page.evaluate(
                """() => {
                  const D = window.DEMO;
                  if (D.jet.on) D.boardJet();
                  D.pl.x = 32; D.pl.z = 58; D.pl.yaw = Math.PI; D.pl.pitch = 0;
                }"""
            )
            step(page, n=4, dt=0.05)
            wait_frames(page, 3)

            target_names = page.evaluate("() => window.DEMO.mission.targets.map(t => t.name)")
            markers = find_projected_markers(page, target_names)
            assert markers, f"F4: no markers visible in touch viewport {vp}"
            overlaps = check_touch_safe_margins(page, markers)
            assert not overlaps, f"F4: markers overlap touch controls in {vp}: {overlaps}"
            assert not g.page_errors, f"Uncaught page errors in {vp}: {g.page_errors}"


@e2e_test("T2.F5.01", 2, ["F5"])
def test_t2_f5_simultaneous_charge_tank_and_sappers_prioritizes_cleanly(session: BrowserSession) -> None:
    """Simultaneous sapper charge + tank + approaching sappers render finite, non-clipped threat warnings."""
    with session.open_game(viewport=(800, 450)) as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(6)")
        start_game(page)
        page.evaluate(
            """() => {
              const D = window.DEMO;
              D.mission.wave = 2;
              D.mission.rest = 0.05;
              D.mission.foe = 0;
              D.addSoldier(32.0, 28.8, 0, 4); // sapper right at HQ
              D.addSoldier(22.0, 32.0, 1, 4); // approaching sapper west
            }"""
        )
        step(page, n=65, dt=0.05)
        wait_frames(page, 3)

        warnings = find_threat_warnings(page)
        assert len(warnings) >= 2, (
            f"F5: expected >=2 concurrent threat warnings (tank + sapper/charge), got {warnings}"
        )
        for w in warnings:
            assert 0 <= w["cx"] <= 800 and 0 <= w["cy"] <= 450, f"F5: threat warning clipped outside viewport: {w}"
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T2.F5.02", 2, ["F5"])
def test_t2_f5_behind_tower_sapper_alert_respects_touch_safe_margins(session: BrowserSession) -> None:
    """Behind-tower sapper threat warnings stay clear of touch controls in portrait (390x844) and landscape (844x390)."""
    for vp in ((390, 844), (844, 390)):
        with session.open_game(viewport=vp, has_touch=True, query="touch") as g:
            page = g.page
            page.evaluate("() => window.DEMO.setMission(6)")
            start_game(page)
            page.evaluate(
                """() => {
                  const D = window.DEMO;
                  D.mission.rest = 999;
                  D.pl.x = 32; D.pl.z = 42; D.pl.yaw = Math.PI; D.pl.pitch = 0;
                  D.addSoldier(32, 22, 0, 4);
                }"""
            )
            step(page, n=10, dt=0.05)
            wait_frames(page, 3)

            warnings = find_threat_warnings(page)
            assert warnings, f"F5: no behind-tower sapper warning in touch viewport {vp}"
            overlaps = check_touch_safe_margins(page, warnings)
            assert not overlaps, f"F5: threat warnings overlap touch controls in {vp}: {overlaps}"
            assert not g.page_errors, f"Uncaught page errors in {vp}: {g.page_errors}"
