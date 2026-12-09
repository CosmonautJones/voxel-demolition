"""Tier 1 — F5: Threat warnings (Last stand) happy-path tests."""

from __future__ import annotations

from tests.harness.browser import BrowserSession
from tests.harness.dom_probes import find_threat_warnings
from tests.harness.registry import e2e_test
from tests.harness.sim_helpers import (
    open_menu,
    start_game,
    step,
    wait_frames,
)


@e2e_test("T1.F5.01", 1, ["F5"], smoke=True)
def test_f5_last_stand_shows_tank_threat_marker(session: BrowserSession) -> None:
    """Last stand displays a threat warning marker when an enemy tank spawns in wave 3."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(6)")
        start_game(page)
        # Advance directly to wave 3 (index 2 in WAVES = [16, 1] which includes 1 tank)
        page.evaluate(
            """() => {
              const D = window.DEMO;
              D.mission.wave = 2;
              D.mission.rest = 0.05;
              D.mission.foe = 0;
            }"""
        )
        step(page, n=60, dt=0.05)
        wait_frames(page, 3)

        tanks = page.evaluate("() => window.DEMO.vehicles.filter(v => v && v.tank && v.hp > 0).length")
        assert tanks >= 1, "F5 setup: expected wave 3 to spawn at least one enemy tank"

        warnings = find_threat_warnings(page)
        tank_warns = [w for w in warnings if "tank" in w["text"].lower()]
        assert tank_warns, f"F5: expected tank threat warning marker, got warnings={warnings}"
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F5.02", 1, ["F5"])
def test_f5_approaching_sapper_behind_tower_shows_warning(session: BrowserSession) -> None:
    """An approaching sapper behind the HQ tower / behind the camera triggers a threat warning."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(6)")
        start_game(page)
        # Player starts south of HQ looking south; place sapper north of HQ (behind tower)
        page.evaluate(
            """() => {
              const D = window.DEMO;
              D.mission.rest = 999; // keep wave spawns quiet
              D.pl.x = 32; D.pl.z = 42; D.pl.yaw = Math.PI; D.pl.pitch = 0; // looking south, away from HQ
              D.addSoldier(32, 22, 0, 4); // sapper (role=4) north of HQ
            }"""
        )
        step(page, n=12, dt=0.05)
        wait_frames(page, 3)

        warnings = find_threat_warnings(page)
        assert warnings, (
            "F5: expected threat warning for approaching sapper behind HQ tower / off-screen, found none"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F5.03", 1, ["F5"])
def test_f5_planting_or_planted_sapper_charge_shows_alert(session: BrowserSession) -> None:
    """A sapper planting or having planted a charge on HQ shows a high-priority warning alert."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(6)")
        start_game(page)
        # Spawn a sapper right next to the north face of HQ (HQ spans 29.6..34.4)
        page.evaluate(
            """() => {
              const D = window.DEMO;
              D.mission.rest = 999;
              D.addSoldier(32.0, 28.8, 0, 4);
            }"""
        )
        # Step until sapper enters planting (ph === 5) or plants charge
        found_alert = None
        for _ in range(18):
            step(page, n=10, dt=0.05)
            wait_frames(page, 2)
            warns = find_threat_warnings(page)
            if any(
                k in w["text"].lower()
                for w in warns
                for k in ("charge", "bomb", "c4", "plant", "sapper", "fuse")
            ):
                found_alert = warns
                break
        assert found_alert, (
            "F5: expected high-priority warning for planting/planted sapper charge, found none"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F5.04", 1, ["F5"])
def test_f5_killing_threat_clears_warning(session: BrowserSession) -> None:
    """Killing the sole sapper threat clears its warning marker."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(6)")
        start_game(page)
        page.evaluate(
            """() => {
              const D = window.DEMO;
              D.mission.rest = 999;
              D.addSoldier(32, 22, 0, 4);
            }"""
        )
        step(page, n=10, dt=0.05)
        wait_frames(page, 3)

        before = find_threat_warnings(page)
        assert before, "F5: expected sapper threat warning before killing sapper"

        # Eliminate all live soldiers via npcBlast at their positions
        page.evaluate(
            """() => {
              const D = window.DEMO;
              for (const s of D.npc()) {
                D.npcBlast(s.x, s.y + 0.5, s.z, 10);
              }
            }"""
        )
        step(page, n=10, dt=0.05)
        wait_frames(page, 3)

        remaining_npcs = page.evaluate("() => window.DEMO.npc().length")
        assert remaining_npcs == 0, f"F5 setup: expected 0 soldiers remaining, got {remaining_npcs}"
        after = find_threat_warnings(page)
        assert not after, f"F5: threat warning remained visible after killing all threats: {after}"
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F5.05", 1, ["F5"])
def test_f5_threat_warnings_hidden_on_menu_and_mission_over(session: BrowserSession) -> None:
    """Threat warnings are hidden when #start is open and after mission.over becomes true."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(6)")
        start_game(page)
        page.evaluate(
            """() => {
              const D = window.DEMO;
              D.mission.rest = 999;
              D.addSoldier(32, 22, 0, 4);
            }"""
        )
        step(page, n=10, dt=0.05)
        wait_frames(page, 3)

        before = find_threat_warnings(page)
        assert before, "F5: expected active threat warning before opening menu"

        open_menu(page)
        wait_frames(page, 2)
        in_menu = find_threat_warnings(page)
        assert not in_menu, f"F5: threat warnings stayed visible while #start was open: {in_menu}"

        # Resume and trigger mission.over via lethal damage to hero
        start_game(page)
        page.evaluate("() => window.DEMO.hurt(9999)")
        step(page, n=6, dt=0.05)
        wait_frames(page, 3)

        is_over = page.evaluate("() => Boolean(window.DEMO.mission.over)")
        assert is_over, "F5 setup: expected mission.over === true after lethal hurt"
        after_over = find_threat_warnings(page)
        assert not after_over, f"F5: threat warnings stayed visible after mission.over: {after_over}"
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"
