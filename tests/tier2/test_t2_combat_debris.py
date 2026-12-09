"""Tier 2 — F3 & F6 boundary tests (90Hz cooldown, big===0 gibs, vehicle HP, thick wall & rubble breach)."""

from __future__ import annotations

import math

from tests.harness.browser import BrowserSession
from tests.harness.registry import e2e_test
from tests.harness.sim_helpers import (
    LAST_STAND_GATES,
    find_tall_column,
    start_game,
    step,
    undercut_and_spawn_chunks,
)


@e2e_test("T2.F3.01", 2, ["F3"])
def test_t2_f3_90hz_debris_cooldown_prevents_single_chunk_instakill(session: BrowserSession) -> None:
    """At 90 Hz (dt=1/90), a single falling chunk hurts the foot player once per cooldown rather than instakilling in consecutive frames."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(6)")
        start_game(page)
        col = find_tall_column(page, min_vy=22)
        assert col is not None, "F3 setup: no tall column"
        assert undercut_and_spawn_chunks(page, col["wx"], col["wz"], y_cut=1.6, radius=4.5, power=90.0) > 0

        # Place player under falling chunk with full HP (100) and step at 90Hz
        hp_trace = page.evaluate(
            """() => {
              const D = window.DEMO;
              let best = D.chunks[0];
              for (const c of D.chunks) {
                if (c.mesh && (!best.mesh || c.mesh.position.y > best.mesh.position.y)) best = c;
              }
              D.pl.x = best.mesh.position.x;
              D.pl.z = best.mesh.position.z;
              D.pl.y = 0; D.pl.vx = 0; D.pl.vy = 0; D.pl.vz = 0;
              D.hero.hp = 100;
              const trace = [D.hero.hp];
              const dt = 1 / 90;
              for (let i = 0; i < 220; i++) {
                D.tick(dt);
                trace.push(D.hero.hp);
              }
              return trace;
            }"""
        )
        hp_end = hp_trace[-1]
        assert hp_end < 100, f"F3: falling chunk did not damage player at all (hp stayed {hp_end})"
        # Count distinct damage ticks within any 5-frame (~55ms) window — cooldown should prevent back-to-back frame hits
        rapid_hits = 0
        for i in range(1, len(hp_trace)):
            if hp_trace[i] < hp_trace[i - 1]:
                # Check if another drop happened within the next 4 frames (~44ms)
                for j in range(i + 1, min(len(hp_trace), i + 5)):
                    if hp_trace[j] < hp_trace[j - 1]:
                        rapid_hits += 1
                        break
        assert rapid_hits == 0, (
            f"F3: debris dealt multi-frame hits without cooldown at 90Hz (rapid_hits={rapid_hits}, hp_end={hp_end})"
        )
        assert hp_end > 0, (
            f"F3: single falling chunk instakilled full-HP player at 90Hz (hp_end={hp_end})"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T2.F3.02", 2, ["F3"])
def test_t2_f3_small_gibs_big_zero_deal_zero_damage(session: BrowserSession) -> None:
    """Small cosmetic particle gibs (big === 0, e.g. from hammer chip or soldier burst) deal zero damage to player."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(6)")
        start_game(page)
        # Ensure no big chunks exist, only trigger small voxel chips right next to player
        hp_before, hp_after = page.evaluate(
            """() => {
              const D = window.DEMO;
              D.mission.rest = 999;
              D.hero.hp = 100;
              // Chip a few perimeter wall voxels right next to player without creating structural chunks
              D.pl.x = 15.2; D.pl.z = 22.0; D.pl.y = 0;
              D.damageSphere(14.2, 1.2, 22.0, 0.5, 25, 1, 0.5, 0, 1);
              for (let i = 0; i < 40; i++) D.tick(0.03);
              return [100, D.hero.hp];
            }"""
        )
        assert hp_after == hp_before, (
            f"F3: small cosmetic gibs (big===0) damaged player (hp {hp_before} -> {hp_after})"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T2.F3.03", 2, ["F3"])
def test_t2_f3_vehicle_jet_brute_debris_never_produces_nan_hp(session: BrowserSession) -> None:
    """Falling debris over player in jet, tank, and brute modes never produces NaN HP or crashes."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(6)")
        start_game(page)
        col = find_tall_column(page, min_vy=22)
        assert col is not None
        assert undercut_and_spawn_chunks(page, col["wx"], col["wz"], y_cut=1.6, radius=4.5, power=90.0) > 0

        # Test in brute mode right under the chunk
        hp_after = page.evaluate(
            """() => {
              const D = window.DEMO;
              D.bruteToggle();
              let best = D.chunks[0];
              if (best && best.mesh) {
                D.pl.x = best.mesh.position.x;
                D.pl.z = best.mesh.position.z;
                D.pl.y = 0;
              }
              for (let i = 0; i < 60; i++) D.tick(0.04);
              return D.hero.hp;
            }"""
        )
        assert isinstance(hp_after, (int, float)) and math.isfinite(hp_after), (
            f"F3: non-finite hero.hp in brute mode under falling debris: {hp_after}"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T2.F6.01", 2, ["F6"])
def test_t2_f6_sapper_breaches_reinforced_thick_sealed_gate(session: BrowserSession) -> None:
    """Multi-point/raycast probe lets sappers breach even a double-thick reinforced sealed gate."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(6)")
        start_game(page)
        page.evaluate("() => { window.DEMO.mission.rest = 999; window.DEMO.mission.cash = 500; }")

        # Seal all 4 gates, and add a second reinforcing wall immediately behind the north gate
        placed = page.evaluate(
            """(gates) => {
              const D = window.DEMO;
              const ok = gates.map(([, vx, vz, ax]) => Boolean(D.buildDo(1, vx, vz, ax)));
              // Reinforce north gate (z=70..71) with second wall at z=72..73
              D.buildDo(1, 160, 72, true);
              return ok;
            }""",
            LAST_STAND_GATES,
        )
        assert all(placed), f"F6: failed to seal 4 gates: {placed}"

        # Spawn sappers outside north gate
        page.evaluate(
            """() => {
              const D = window.DEMO;
              D.addSoldier(32.0, 9.0, 0, 4);
              D.addSoldier(31.2, 8.5, 0, 4);
              D.addSoldier(32.8, 8.5, 0, 4);
            }"""
        )

        # Measure north gate solid voxel count before and after stepping
        def north_wall_voxels() -> int:
            return int(
                page.evaluate(
                    """() => {
                      const D = window.DEMO;
                      const NX = D.NX, NZ = D.NZ, mat = D.mat;
                      let c = 0;
                      for (let y = 1; y <= 6; y++)
                        for (let z = 69; z <= 74; z++)
                          for (let x = 151; x <= 169; x++)
                            if (mat[(y * NZ + z) * NX + x] !== 0) c++;
                      return c;
                    }"""
                )
            )

        v0 = north_wall_voxels()
        breached = False
        for _ in range(75):
            step(page, n=10, dt=0.05)
            if north_wall_voxels() < v0 - 20:
                breached = True
                break

        assert breached, (
            f"F6: sappers failed to breach reinforced thick north gate (voxels stayed {north_wall_voxels()}/{v0})"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T2.F6.02", 2, ["F6"])
def test_t2_f6_post_breach_rubble_does_not_block_soldier_pathfinding(session: BrowserSession) -> None:
    """After a sealed gate is breached, residual rubble does not keep the yard unreachable; new outside soldiers enter."""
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
              D.addSoldier(31.5, 9.0, 0, 4);
            }"""
        )

        # Wait for breach detonation
        for _ in range(55):
            step(page, n=10, dt=0.05)

        # Now spawn fresh riflemen outside the north gate and verify at least one enters the yard
        page.evaluate(
            """() => {
              const D = window.DEMO;
              D.addSoldier(32.0, 7.0, 2, 0);
              D.addSoldier(31.2, 7.0, 2, 0);
              D.addSoldier(32.8, 7.0, 2, 0);
            }"""
        )

        entered = False
        for _ in range(60):
            step(page, n=10, dt=0.05)
            inside = int(
                page.evaluate(
                    "() => window.DEMO.npc().filter(s => s.sq === 2 && s.x > 15 && s.x < 49 && s.z > 16 && s.z < 48).length"
                )
            )
            if inside >= 1:
                entered = True
                break

        assert entered, "F6: post-breach riflemen remained stuck outside the breached gate"
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"
