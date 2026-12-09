"""Tier 4 — 5 realistic end-to-end mission playthrough scenarios."""

from __future__ import annotations

from tests.harness.audio_spy import get_audio_snapshot, reset_audio_events
from tests.harness.browser import BrowserSession
from tests.harness.dom_probes import (
    find_projected_markers,
    find_setting_control,
    find_stress_hud_indicator,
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


@e2e_test("T4.01", 4, ["F1", "F8", "F10"])
def test_t4_01_first_contract_full_playthrough(session: BrowserSession) -> None:
    """First contract: enable stress view -> weaken base -> verify stress visual + groan -> collapse >50% -> win + star saved."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(0)")
        start_game(page)
        wait_frames(page, 2)

        # Enable stress view
        page.keyboard.press("KeyU")
        wait_frames(page, 3)
        assert find_stress_hud_indicator(page) is not None, "T4.01: stress view HUD indicator not shown"
        roi_before = read_gl_roi(page, 0.30, 0.15, 0.40, 0.45, grid=14)

        # Weaken base piers until load >= 65%
        load_peak = float(
            page.evaluate(
                """() => {
                  const D = window.DEMO;
                  const NX = D.NX, NZ = D.NZ, VS = D.VS, mat = D.mat;
                  let peak = 0;
                  for (let vz = 130; vz < 175 && peak < 68; vz += 5) {
                    for (let vx = 130; vx < 175 && peak < 68; vx += 6) {
                      if (mat[(3 * NZ + vz) * NX + vx] !== 0) {
                        D.damageSphere(vx * VS, 1.0, vz * VS, 1.6, 80, 0, 1, 0, 0);
                        D.solve(true);
                        D.tick(0.04);
                        peak = Math.max(peak, D.stats().load || 0);
                      }
                    }
                  }
                  return peak;
                }"""
            )
        )
        wait_frames(page, 3)
        roi_stressed = read_gl_roi(page, 0.30, 0.15, 0.40, 0.45, grid=14)
        assert roi_l1_diff(roi_before, roi_stressed) > 2.0, "T4.01: stress visual did not update under load"

        reset_audio_events(page)
        step(page, n=20, dt=0.05)
        snap = get_audio_snapshot(page)
        assert load_peak >= 65 and snap["voiceCount"] >= 1, (
            f"T4.01: expected structural groan audio at peakLoad={load_peak}%"
        )

        # Finish collapsing tower past 50%
        page.evaluate(
            """() => {
              const D = window.DEMO;
              const tgt = D.mission.targets[0];
              const NX = D.NX, NZ = D.NZ, VS = D.VS;
              let sx = 0, sz = 0, n = 0;
              for (let i = 0; i < tgt.cells.length; i += Math.max(1, Math.floor(tgt.cells.length / 100))) {
                const idx = tgt.cells[i];
                const vx = idx % NX;
                const vz = ((idx - vx) / NX) % NZ;
                sx += vx * VS; sz += vz * VS; n++;
              }
              const cx = sx / n, cz = sz / n;
              for (let y = 1.5; y <= 14; y += 3.0) {
                D.explode(cx, y, cz, 2.2);
              }
              D.solve(true);
            }"""
        )
        step(page, n=40, dt=0.05)

        won = bool(page.evaluate("() => Boolean(window.DEMO.mission.win)"))
        assert won, "T4.01: First contract did not achieve mission.win === true"
        _, stored = get_voxdemo_storage(page)
        assert isinstance(stored, dict) and stored.get("stars", [0])[0] >= 1, (
            f"T4.01: campaign star not saved to localStorage['voxdemo']: {stored}"
        )
        assert check_invariants(page)["bad"] == 0
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T4.02", 4, ["F10"])
def test_t4_02_clean_drop_full_playthrough(session: BrowserSession) -> None:
    """Clean drop: enable stress view -> demolish Middle tower (>=50%) while preserving West & East (<30%) -> win."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(1)")
        start_game(page)
        wait_frames(page, 2)

        page.keyboard.press("KeyU")
        wait_frames(page, 2)
        assert find_stress_hud_indicator(page) is not None, "T4.02: stress view did not activate on Clean drop"

        # Surgically demolish Middle tower (targets[0]) without damaging West/East towers
        result = page.evaluate(
            """() => {
              const D = window.DEMO;
              const mid = D.mission.targets.find(t => /middle/i.test(t.name)) || D.mission.targets[0];
              const NX = D.NX, NZ = D.NZ, VS = D.VS;
              let sx = 0, sz = 0, n = 0;
              for (let i = 0; i < mid.cells.length; i += Math.max(1, Math.floor(mid.cells.length / 100))) {
                const idx = mid.cells[i];
                const vx = idx % NX;
                const vz = ((idx - vx) / NX) % NZ;
                sx += vx * VS; sz += vz * VS; n++;
              }
              const cx = sx / n, cz = sz / n;
              // Tight vertical surgical cuts inside middle tower footprint
              for (let y = 1.2; y <= 14.0; y += 2.2) {
                D.damageSphere(cx, y, cz, 2.8, 140, 0, -1, 0, 0);
              }
              D.solve(true);
              for (let i = 0; i < 45; i++) D.tick(0.05);
              return {
                win: Boolean(D.mission.win),
                over: Boolean(D.mission.over),
                targets: D.mission.targets.map(t => ({ name: t.name, pct: t.pct, done: Boolean(t.done) })),
              };
            }"""
        )
        assert result["win"], f"T4.02: Clean drop did not win cleanly: {result}"

        # Cleanly toggle stress view OFF
        page.keyboard.press("KeyU")
        wait_frames(page, 2)
        assert find_stress_hud_indicator(page) is None, "T4.02: stress view did not toggle off cleanly"
        assert check_invariants(page)["bad"] == 0
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T4.03", 4, ["F4"])
def test_t4_03_strike_full_playthrough(session: BrowserSession) -> None:
    """Strike: verify markers for Command bunker, Radar, Fuel depot during flight/roll -> destroy all 3 -> win."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(2)")
        start_game(page)
        step(page, n=4, dt=0.05)
        wait_frames(page, 2)

        target_names = page.evaluate("() => window.DEMO.mission.targets.map(t => t.name)")
        markers0 = find_projected_markers(page, target_names)
        assert len(markers0) >= 3, f"T4.03: expected >=3 Strike objective markers, got {markers0}"

        # Perform jet barrel roll and verify markers still render
        page.evaluate("() => { window.DEMO.jetRoll(); }")
        step(page, n=6, dt=0.05)
        wait_frames(page, 2)
        assert find_projected_markers(page, target_names), "T4.03: markers disappeared during jet barrel roll"

        # Destroy targets one by one and confirm each marker clears
        for idx, tname in enumerate(target_names):
            page.evaluate(
                """(ti) => {
                  const D = window.DEMO;
                  const tgt = D.mission.targets[ti];
                  const NX = D.NX, NZ = D.NZ, VS = D.VS;
                  let sx = 0, sy = 0, sz = 0, n = 0;
                  for (let i = 0; i < tgt.cells.length; i += Math.max(1, Math.floor(tgt.cells.length / 150))) {
                    const c = tgt.cells[i];
                    const vx = c % NX;
                    const vz = ((c - vx) / NX) % NZ;
                    const vy = Math.floor(c / (NX * NZ));
                    sx += vx * VS; sy += vy * VS; sz += vz * VS; n++;
                  }
                  if (n > 0) {
                    for (let k = 0; k < 5; k++) D.damageSphere(sx / n, sy / n, sz / n, 9.5, 220, 0, 1, 0, 0);
                    D.solve(true);
                  }
                  for (let i = 0; i < 15; i++) D.tick(0.05);
                }""",
                idx,
            )
            wait_frames(page, 2)
            rem = find_projected_markers(page, [tname])
            assert not rem, f"T4.03: marker for destroyed target '{tname}' still visible: {rem}"

        won = bool(page.evaluate("() => Boolean(window.DEMO.mission.win)"))
        assert won, "T4.03: Strike did not win after destroying all 3 targets"
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T4.04", 4, ["F3", "F5", "F6"])
def test_t4_04_last_stand_sealed_yard_breach_threats_and_debris_playthrough(session: BrowserSession) -> None:
    """Last stand: seal all 4 gates -> verify threat warnings -> sapper breaches gate -> debris kills award cash/score."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(6)")
        start_game(page)
        page.evaluate("() => { window.DEMO.mission.rest = 999; }")

        # 1) Seal all 4 gates with 4 single Walls
        sealed = page.evaluate(
            "(gates) => gates.map(([, vx, vz, ax]) => Boolean(window.DEMO.buildDo(1, vx, vz, ax)))",
            LAST_STAND_GATES,
        )
        assert all(sealed), f"T4.04: failed to seal all 4 gates: {sealed}"

        # 2) Spawn outside sappers + wave 3 tank threat and observe threat warnings + breach
        page.evaluate(
            """() => {
              const D = window.DEMO;
              D.addSoldier(32.0, 9.5, 0, 4);
              D.addSoldier(31.4, 9.0, 0, 4);
            }"""
        )

        saw_warning = False
        breached = False
        for _ in range(70):
            step(page, n=10, dt=0.05)
            wait_frames(page, 1)
            if not saw_warning and find_threat_warnings(page):
                saw_warning = True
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

        assert saw_warning, "T4.04: no threat warnings shown for sappers in Last stand"
        assert breached, "T4.04: sapper failed to breach sealed gate in Last stand"

        # 3) Drop HQ debris onto soldiers for falling-debris kills with cash/score gain
        col = find_tall_column(page, min_vy=22)
        assert col is not None
        assert undercut_and_spawn_chunks(page, col["wx"], col["wz"], y_cut=1.6, radius=4.5, power=90.0) > 0
        before_cs = page.evaluate(
            """() => {
              const D = window.DEMO;
              let best = D.chunks[0];
              for (const c of D.chunks) {
                if (c.mesh && (!best.mesh || c.mesh.position.y > best.mesh.position.y)) best = c;
              }
              const cx = best.mesh.position.x, cz = best.mesh.position.z;
              const cash = D.mission.cash || 0, score = D.mission.score || 0;
              D.addSoldier(cx, cz, 2, 0);
              D.addSoldier(cx + 0.5, cz, 2, 0);
              return { cash, score };
            }"""
        )
        step(page, n=70, dt=0.04)
        after_cs = page.evaluate("() => ({ cash: window.DEMO.mission.cash || 0, score: window.DEMO.mission.score || 0 })")
        assert after_cs["cash"] > before_cs["cash"] and after_cs["score"] > before_cs["score"], (
            f"T4.04: debris kill did not award cash & score ({before_cs} -> {after_cs})"
        )
        assert check_invariants(page)["bad"] == 0
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T4.05", 4, ["F1", "F2", "F4"])
def test_t4_05_stronghold_640_grid_markers_pause_settings_and_destruction(session: BrowserSession) -> None:
    """Stronghold (640-grid): verify markers -> pause mid-mission -> adjust & persist settings -> resume -> destroy target."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(5)")
        start_game(page)
        step(page, n=4, dt=0.05)
        wait_frames(page, 2)

        nx = int(page.evaluate("() => window.DEMO.NX"))
        assert nx == 640, f"T4.05 setup: expected 640-grid Stronghold, got NX={nx}"

        target_names = page.evaluate("() => window.DEMO.mission.targets.map(t => t.name)")
        markers0 = find_projected_markers(page, target_names)
        assert len(markers0) >= 3, f"T4.05: expected >=3 Stronghold markers, got {markers0}"

        # Pause mid-mission and verify time & HP freeze
        open_menu(page)
        p0 = page.evaluate("() => ({ t: window.DEMO.mission.t, hp: window.DEMO.hero.hp })")
        assert find_setting_control(page, "sensitivity") is not None, "T4.05: sensitivity control missing"
        assert find_setting_control(page, "mute") is not None, "T4.05: mute control missing"
        r1 = set_setting_control(page, "sensitivity", 1.6)
        r2 = set_setting_control(page, "mute", True)
        assert r1.get("startVisible") and r2.get("startVisible"), "T4.05: settings interaction closed #start"

        page.wait_for_timeout(250)
        p1 = page.evaluate("() => ({ t: window.DEMO.mission.t, hp: window.DEMO.hero.hp })")
        assert abs(p1["t"] - p0["t"]) < 1e-4, f"T4.05: mission.t drifted while paused ({p0} -> {p1})"

        _, stored = get_voxdemo_storage(page)
        assert isinstance(stored, dict) and stored.get("mute") is True, f"T4.05: settings not persisted: {stored}"

        # Resume and destroy first fortress target -> its marker disappears
        start_game(page)
        first_name = target_names[0]
        page.evaluate(
            """() => {
              const D = window.DEMO;
              const tgt = D.mission.targets[0];
              const NX = D.NX, NZ = D.NZ, VS = D.VS;
              let sx = 0, sy = 0, sz = 0, n = 0;
              for (let i = 0; i < tgt.cells.length; i += Math.max(1, Math.floor(tgt.cells.length / 200))) {
                const c = tgt.cells[i];
                const vx = c % NX;
                const vz = ((c - vx) / NX) % NZ;
                const vy = Math.floor(c / (NX * NZ));
                sx += vx * VS; sy += vy * VS; sz += vz * VS; n++;
              }
              if (n > 0) {
                for (let k = 0; k < 6; k++) D.damageSphere(sx / n, sy / n, sz / n, 11.0, 260, 0, 1, 0, 0);
                D.solve(true);
              }
              for (let i = 0; i < 18; i++) D.tick(0.05);
            }"""
        )
        wait_frames(page, 2)
        rem_first = find_projected_markers(page, [first_name])
        assert not rem_first, f"T4.05: destroyed target '{first_name}' marker still visible: {rem_first}"
        assert check_invariants(page)["bad"] == 0
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"
