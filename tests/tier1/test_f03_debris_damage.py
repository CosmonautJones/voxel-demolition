"""Tier 1 — F3: Falling debris combat damage happy-path tests."""

from __future__ import annotations

from tests.harness.browser import BrowserSession
from tests.harness.registry import e2e_test
from tests.harness.sim_helpers import (
    check_invariants,
    find_tall_column,
    start_game,
    step,
    undercut_and_spawn_chunks,
)


def _drop_chunk_onto_soldiers(page, mission_idx: int = 6):
    """Spawn soldiers beneath a freshly detached falling chunk and step until impact."""
    page.evaluate(f"() => window.DEMO.setMission({mission_idx})")
    start_game(page)
    # Find tall HQ/building column and undercut its base
    col = find_tall_column(page, min_vy=22)
    assert col is not None, "F3 setup: no tall voxel column found"
    n_chunks = undercut_and_spawn_chunks(page, col["wx"], col["wz"], y_cut=1.6, radius=4.5, power=90.0)
    assert n_chunks > 0, f"F3 setup: undercut failed to spawn falling chunks at {col}"

    # Read primary falling chunk's current XZ position and spawn soldiers directly underneath it
    info = page.evaluate(
        """() => {
          const D = window.DEMO;
          let best = D.chunks[0];
          for (const c of D.chunks) {
            if (c.mesh && (!best.mesh || c.mesh.position.y > best.mesh.position.y)) best = c;
          }
          const cx = best.mesh.position.x;
          const cz = best.mesh.position.z;
          const beforeCash = D.mission.cash || 0;
          const beforeScore = D.mission.score || 0;
          const beforeKills = D.mission.kills || 0;
          let spawned = 0;
          for (const [dx, dz] of [[0,0],[0.6,0],[-0.6,0],[0,0.6],[0,-0.6]]) {
            if (D.addSoldier(cx + dx, cz + dz, 0, 0)) spawned++;
          }
          const beforeNpc = D.npc().length;
          return { cx, cz, cy: best.mesh.position.y, spawned, beforeNpc, beforeCash, beforeScore, beforeKills };
        }"""
    )
    assert info["spawned"] >= 3, f"F3 setup: failed to spawn soldiers under chunk: {info}"

    # Step simulation so chunk falls through the soldiers
    step(page, n=70, dt=0.04)

    after = page.evaluate(
        """() => ({
          npc: window.DEMO.npc().length,
          kills: window.DEMO.mission.kills || 0,
          cash: window.DEMO.mission.cash || 0,
          score: window.DEMO.mission.score || 0,
          fragments: window.DEMO.stats().fragments,
        })"""
    )
    return info, after


@e2e_test("T1.F3.01", 1, ["F3"], smoke=True)
def test_f3_falling_debris_kills_soldiers(session: BrowserSession) -> None:
    """Falling structural chunks crush soldiers underneath (npc() drops, mission.kills rises)."""
    with session.open_game() as g:
        page = g.page
        before, after = _drop_chunk_onto_soldiers(page, mission_idx=6)
        assert after["npc"] < before["beforeNpc"], (
            f"F3: falling debris did not kill soldiers (npc {before['beforeNpc']} -> {after['npc']})"
        )
        assert after["kills"] > before["beforeKills"], (
            f"F3: mission.kills did not increment on debris kill ({before['beforeKills']} -> {after['kills']})"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F3.02", 1, ["F3"])
def test_f3_debris_kill_in_last_stand_awards_cash_and_score(session: BrowserSession) -> None:
    """Crushing soldiers with falling debris in Last stand awards cash and score."""
    with session.open_game() as g:
        page = g.page
        before, after = _drop_chunk_onto_soldiers(page, mission_idx=6)
        assert after["kills"] > before["beforeKills"], (
            f"F3: expected debris kills ({before['beforeKills']} -> {after['kills']})"
        )
        assert after["cash"] > before["beforeCash"], (
            f"F3: debris kill in Last stand did not award cash ({before['beforeCash']} -> {after['cash']})"
        )
        assert after["score"] > before["beforeScore"], (
            f"F3: debris kill in Last stand did not award score ({before['beforeScore']} -> {after['score']})"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F3.03", 1, ["F3"])
def test_f3_falling_debris_damages_enemy_vehicle(session: BrowserSession) -> None:
    """Falling structural chunks damage or destroy enemy vehicles underneath."""
    with session.open_game() as g:
        page = g.page
        # Strike (mission 2) has enemy vehicles; disembark jet or leave as is while undercutting a building
        page.evaluate("() => window.DEMO.setMission(2)")
        start_game(page)
        col = find_tall_column(page, min_vy=18)
        assert col is not None, "F3 setup: no tall building found on Strike"
        n_chunks = undercut_and_spawn_chunks(page, col["wx"], col["wz"], y_cut=1.4, radius=4.5, power=95.0)
        assert n_chunks > 0, "F3 setup: no chunks spawned on Strike"

        setup = page.evaluate(
            """() => {
              const D = window.DEMO;
              const liveVehs = D.vehicles.filter(v => v && v.hp > 0 && v.g);
              if (!liveVehs.length) return { ok: false };
              let best = D.chunks[0];
              for (const c of D.chunks) {
                if (c.mesh && (!best.mesh || c.mesh.position.y > best.mesh.position.y)) best = c;
              }
              const v = liveVehs[0];
              const hp0 = v.hp;
              v.g.position.set(best.mesh.position.x, 0, best.mesh.position.z);
              return { ok: true, hp0, idx: D.vehicles.indexOf(v) };
            }"""
        )
        assert setup.get("ok"), "F3 setup: no live vehicle available on Strike"

        step(page, n=70, dt=0.04)
        hp1 = page.evaluate("(i) => window.DEMO.vehicles[i] ? window.DEMO.vehicles[i].hp : 0", setup["idx"])
        assert hp1 < setup["hp0"], (
            f"F3: falling debris did not damage enemy vehicle (hp {setup['hp0']} -> {hp1})"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F3.04", 1, ["F3"])
def test_f3_falling_debris_hurts_foot_mode_player(session: BrowserSession) -> None:
    """Falling structural chunks reduce hero.hp when landing on the foot-mode player."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(6)")
        start_game(page)
        col = find_tall_column(page, min_vy=22)
        assert col is not None, "F3 setup: no tall column found"
        n_chunks = undercut_and_spawn_chunks(page, col["wx"], col["wz"], y_cut=1.6, radius=4.5, power=90.0)
        assert n_chunks > 0, "F3 setup: no chunks spawned"

        hp0 = page.evaluate(
            """() => {
              const D = window.DEMO;
              let best = D.chunks[0];
              for (const c of D.chunks) {
                if (c.mesh && (!best.mesh || c.mesh.position.y > best.mesh.position.y)) best = c;
              }
              D.pl.x = best.mesh.position.x;
              D.pl.z = best.mesh.position.z;
              D.pl.y = 0;
              D.pl.vx = 0; D.pl.vy = 0; D.pl.vz = 0;
              return D.hero.hp;
            }"""
        )
        step(page, n=70, dt=0.04)
        hp1 = page.evaluate("() => window.DEMO.hero.hp")
        assert hp1 < hp0, f"F3: falling debris did not hurt foot-mode player (hero.hp {hp0} -> {hp1})"
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F3.05", 1, ["F3"])
def test_f3_debris_kill_spawns_fragments_and_preserves_invariants(session: BrowserSession) -> None:
    """Debris kill spawns gib fragments and keeps window.DEMO.check().bad === 0."""
    with session.open_game() as g:
        page = g.page
        before, after = _drop_chunk_onto_soldiers(page, mission_idx=6)
        assert after["kills"] > before["beforeKills"], "F3: expected debris kill"
        assert after["fragments"] > 0, (
            f"F3: expected debris kill / collapse to spawn gib fragments, got {after['fragments']}"
        )
        chk = check_invariants(page)
        assert chk["bad"] == 0, f"F3: structural invariant violated after debris kill: {chk}"
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"
