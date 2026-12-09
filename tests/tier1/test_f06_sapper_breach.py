"""Tier 1 — F6: Last stand sealed-yard sapper breach happy-path tests."""

from __future__ import annotations

from tests.harness.browser import BrowserSession
from tests.harness.registry import e2e_test
from tests.harness.sim_helpers import (
    LAST_STAND_GATES,
    start_game,
    step,
)


def _seal_all_four_gates(page) -> list[bool]:
    """Place one buildable Wall (item=1) in each of the 4 Last stand perimeter gates."""
    return page.evaluate(
        """(gates) => {
          const D = window.DEMO;
          const out = [];
          for (const [, vx, vz, ax] of gates) {
            out.push(Boolean(D.buildDo(1, vx, vz, ax)));
          }
          return out;
        }""",
        LAST_STAND_GATES,
    )


def _gate_air_gaps(page, vx: int, vz: int, ax: bool) -> int:
    """Count open (AIR) columns along a perimeter gate opening at y=2..4."""
    return int(
        page.evaluate(
            """([vx, vz, ax]) => {
              const D = window.DEMO;
              const NX = D.NX, NZ = D.NZ, mat = D.mat;
              let gaps = 0;
              for (let k = 151; k <= 169; k++) {
                let blocked = false;
                for (let d = -1; d <= 2; d++) {
                  const x = ax ? k : vx + d;
                  const z = ax ? vz + d : k;
                  if (x < 0 || x >= NX || z < 0 || z >= NZ) continue;
                  if (mat[(2 * NZ + z) * NX + x] !== 0 || mat[(3 * NZ + z) * NX + x] !== 0) {
                    blocked = true;
                    break;
                  }
                }
                if (!blocked) gaps++;
              }
              return gaps;
            }""",
            [vx, vz, ax],
        )
    )


@e2e_test("T1.F6.01", 1, ["F6"], smoke=True)
def test_f6_single_wall_cleanly_seals_last_stand_gate(session: BrowserSession) -> None:
    """A single buildable Wall (item=1) cleanly seals a Last stand perimeter gate with zero side gaps."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(6)")
        start_game(page)

        name, vx, vz, ax = LAST_STAND_GATES[0]  # North gate
        before_gaps = _gate_air_gaps(page, vx, vz, ax)
        assert before_gaps >= 10, f"F6 setup: expected open {name} gate before building, got {before_gaps} gaps"

        placed = page.evaluate("([vx, vz, ax]) => window.DEMO.buildDo(1, vx, vz, ax)", [vx, vz, ax])
        assert placed is True, f"F6: buildDo(1, {vx}, {vz}, {ax}) returned false on open {name} gate"

        after_gaps = _gate_air_gaps(page, vx, vz, ax)
        assert after_gaps == 0, (
            f"F6: single buildable Wall left {after_gaps} unsealed voxel gap(s) in {name} gate"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F6.02", 1, ["F6"])
def test_f6_open_gate_still_admits_enemy_tank(session: BrowserSession) -> None:
    """An unsealed Last stand perimeter gate remains wide enough to admit an enemy tank."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(6)")
        start_game(page)
        # Spawn wave 3 (includes a tank) with all gates open
        page.evaluate(
            """() => {
              const D = window.DEMO;
              D.mission.wave = 2;
              D.mission.rest = 0.05;
              D.mission.foe = 0;
            }"""
        )
        # Step enough for the tank to drive from perimeter spawn toward the yard
        step(page, n=220, dt=0.05)

        tank_dist = page.evaluate(
            """() => {
              const D = window.DEMO;
              const ts = D.vehicles.filter(v => v && v.tank && v.hp > 0 && v.g);
              if (!ts.length) return null;
              let minD = 999;
              for (const t of ts) {
                const d = Math.hypot(t.g.position.x - 32, t.g.position.z - 32);
                if (d < minD) minD = d;
              }
              return minD;
            }"""
        )
        assert tank_dist is not None, "F6 setup: no live tank found in wave 3"
        # Perimeter wall is at ~18m from center (32,32): x=14..50, z=14..50
        assert tank_dist < 22.0, (
            f"F6: enemy tank failed to advance through open gate toward yard (closest dist={tank_dist:.1f}m)"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F6.03", 1, ["F6"])
def test_f6_sealing_all_four_gates_triggers_sapper_breach_plant(session: BrowserSession) -> None:
    """Sealing all 4 gates causes an outside sapper to approach a sealed gate wall and plant a breach charge."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(6)")
        start_game(page)
        page.evaluate("() => { window.DEMO.mission.rest = 999; }")

        results = _seal_all_four_gates(page)
        assert all(results), f"F6: failed to seal all 4 gates: {results}"
        for name, vx, vz, ax in LAST_STAND_GATES:
            gaps = _gate_air_gaps(page, vx, vz, ax)
            assert gaps == 0, f"F6: {name} gate still has {gaps} gap(s) after sealing"

        # Spawn 3 sappers just outside the north sealed gate (z = 14.0m is wall, spawn at z = 9.0m)
        page.evaluate(
            """() => {
              const D = window.DEMO;
              D.addSoldier(32.0, 9.0, 0, 4);
              D.addSoldier(31.2, 8.5, 0, 4);
              D.addSoldier(32.8, 8.5, 0, 4);
            }"""
        )

        # Step up to 25 seconds of sim time watching for a sapper entering planting phase (ph === 5) or breaching
        saw_plant_or_breach = False
        for _ in range(50):
            step(page, n=10, dt=0.05)
            planting = page.evaluate("() => window.DEMO.npc().some(s => s.role === 4 && s.ph === 5)")
            gaps_now = _gate_air_gaps(page, *LAST_STAND_GATES[0][1:])
            if planting or gaps_now > 0:
                saw_plant_or_breach = True
                break

        assert saw_plant_or_breach, (
            "F6: sealing all 4 gates did not cause outside sappers to plant a breach charge on the sealed wall"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F6.04", 1, ["F6"])
def test_f6_breach_charge_destroys_wall_and_opens_gap(session: BrowserSession) -> None:
    """When a sapper breaches a sealed gate, the detonation destroys wall voxels and opens a gap."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(6)")
        start_game(page)
        page.evaluate("() => { window.DEMO.mission.rest = 999; }")

        assert all(_seal_all_four_gates(page)), "F6: failed to seal all 4 gates"
        for name, vx, vz, ax in LAST_STAND_GATES:
            assert _gate_air_gaps(page, vx, vz, ax) == 0, f"F6: {name} gate not cleanly sealed"

        page.evaluate(
            """() => {
              const D = window.DEMO;
              D.addSoldier(32.0, 9.5, 0, 4);
              D.addSoldier(31.5, 9.0, 0, 4);
            }"""
        )

        breached = False
        for _ in range(70):
            step(page, n=10, dt=0.05)
            total_gaps = sum(_gate_air_gaps(page, vx, vz, ax) for _, vx, vz, ax in LAST_STAND_GATES)
            if total_gaps >= 2:
                breached = True
                break

        assert breached, (
            "F6: sapper breach charge did not destroy sealed wall voxels to open a passable gap"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F6.05", 1, ["F6"])
def test_f6_trailing_soldiers_pathfind_through_breach_into_yard(session: BrowserSession) -> None:
    """After a sealed gate is breached, trailing soldiers outside pathfind through the gap into the yard."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(6)")
        start_game(page)
        page.evaluate("() => { window.DEMO.mission.rest = 999; }")

        assert all(_seal_all_four_gates(page)), "F6: failed to seal all 4 gates"
        for name, vx, vz, ax in LAST_STAND_GATES:
            assert _gate_air_gaps(page, vx, vz, ax) == 0, f"F6: {name} gate not cleanly sealed"

        # Spawn sappers + riflemen outside the north gate (z < 14m)
        page.evaluate(
            """() => {
              const D = window.DEMO;
              D.addSoldier(32.0, 9.5, 0, 4);
              D.addSoldier(31.4, 9.0, 0, 4);
              D.addSoldier(32.0, 6.0, 1, 0);
              D.addSoldier(31.0, 6.0, 1, 0);
              D.addSoldier(33.0, 6.0, 1, 0);
            }"""
        )

        entered_yard = False
        for _ in range(90):
            step(page, n=10, dt=0.05)
            # Inside the perimeter wall is x in (14.4, 49.6), z in (14.4, 49.6)
            inside = page.evaluate(
                """() => window.DEMO.npc().filter(s => s.x > 15 && s.x < 49 && s.z > 15.5 && s.z < 48.5).length"""
            )
            if inside >= 1:
                entered_yard = True
                break

        assert entered_yard, (
            "F6: no soldier pathfound through the breached gate into the yard (z > 15.5m)"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"
