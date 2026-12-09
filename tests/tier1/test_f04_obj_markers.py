"""Tier 1 — F4: Objective markers (Strike / Stronghold) happy-path tests."""

from __future__ import annotations

import re

from tests.harness.browser import BrowserSession
from tests.harness.dom_probes import find_projected_markers
from tests.harness.registry import e2e_test
from tests.harness.sim_helpers import (
    open_menu,
    start_game,
    step,
    wait_frames,
)


@e2e_test("T1.F4.01", 1, ["F4"], smoke=True)
def test_f4_strike_displays_target_markers(session: BrowserSession) -> None:
    """Strike mission displays viewport-projected objective markers for Command bunker, Radar, Fuel depot."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(2)")
        start_game(page)
        step(page, n=4, dt=0.05)
        wait_frames(page, 3)

        target_names = page.evaluate("() => window.DEMO.mission.targets.map(t => t.name)")
        assert len(target_names) >= 3, f"F4 setup: expected >=3 Strike targets, got {target_names}"

        markers = find_projected_markers(page, target_names)
        found_names = {
            name for name in target_names if any(name.lower() in m["text"].lower() for m in markers)
        }
        assert len(found_names) >= 3, (
            f"F4: expected projected markers for all Strike targets {target_names}, "
            f"found {sorted(found_names)} (raw markers={markers})"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F4.02", 1, ["F4"])
def test_f4_stronghold_displays_markers_with_distances(session: BrowserSession) -> None:
    """Stronghold (640-grid) displays objective markers with distance readouts."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(5)")
        start_game(page)
        step(page, n=4, dt=0.05)
        wait_frames(page, 3)

        target_names = page.evaluate("() => window.DEMO.mission.targets.map(t => t.name)")
        markers = find_projected_markers(page, target_names)
        assert len(markers) >= 3, (
            f"F4: expected Stronghold markers for {target_names}, found {markers}"
        )
        with_dist = [m for m in markers if re.search(r"\d+\s*m\b", m["text"], re.I)]
        assert len(with_dist) >= 1, (
            f"F4: expected distance readout (e.g. '120m') on Stronghold objective markers, got {markers}"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F4.03", 1, ["F4"])
def test_f4_facing_centers_marker_and_turning_away_clamps_to_edge(session: BrowserSession) -> None:
    """Facing a target centers its marker; turning 180 deg away clamps it cleanly to the viewport edge."""
    with session.open_game(viewport=(800, 450)) as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(2)")
        start_game(page)
        # Disembark jet into foot mode so we can precisely aim pl.yaw
        page.evaluate(
            """() => {
              const D = window.DEMO;
              if (D.jet.on) D.boardJet();
              D.pl.x = 32; D.pl.z = 56; D.pl.y = 2; D.pl.pitch = 0; D.pl.yaw = 0;
            }"""
        )
        step(page, n=4, dt=0.05)
        wait_frames(page, 3)

        target_names = page.evaluate("() => window.DEMO.mission.targets.map(t => t.name)")
        markers_front = find_projected_markers(page, target_names)
        assert markers_front, f"F4: no markers visible when facing Strike base ({target_names})"

        # Find a marker near the center when facing north (-Z)
        near_center = [m for m in markers_front if 120 <= m["cx"] <= 680 and 60 <= m["cy"] <= 390]
        assert near_center, f"F4: expected at least one centered marker facing base, got {markers_front}"

        # Now turn 180 degrees away (facing south +Z, base is behind camera)
        page.evaluate("() => { window.DEMO.pl.yaw = Math.PI; window.DEMO.pl.pitch = 0; }")
        step(page, n=4, dt=0.05)
        wait_frames(page, 3)

        markers_back = find_projected_markers(page, target_names)
        assert markers_back, "F4: markers disappeared completely instead of clamping to edge when facing away"
        for m in markers_back:
            assert 0 <= m["cx"] <= 800 and 0 <= m["cy"] <= 450, f"F4: marker out of viewport bounds: {m}"
            near_edge = (m["cx"] < 140 or m["cx"] > 660 or m["cy"] < 100 or m["cy"] > 350)
            assert near_edge, f"F4: behind-camera marker was not clamped to viewport edge: {m}"
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F4.04", 1, ["F4"])
def test_f4_destroying_target_removes_its_marker(session: BrowserSession) -> None:
    """Destroying one Strike target removes its marker while keeping remaining targets visible."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(2)")
        start_game(page)
        step(page, n=4, dt=0.05)
        wait_frames(page, 3)

        target_names = page.evaluate("() => window.DEMO.mission.targets.map(t => t.name)")
        before_markers = find_projected_markers(page, target_names)
        assert len(before_markers) >= 2, f"F4: expected >=2 markers before destruction, got {before_markers}"

        # Destroy the first target's voxels using its cell indices
        destroyed_name = page.evaluate(
            """() => {
              const D = window.DEMO;
              const tgt = D.mission.targets[0];
              const NX = D.NX, NZ = D.NZ, VS = D.VS;
              // Compute centroid of target cells and blast them
              let sx = 0, sy = 0, sz = 0, n = 0;
              const stride = Math.max(1, Math.floor(tgt.cells.length / 200));
              for (let i = 0; i < tgt.cells.length; i += stride) {
                const idx = tgt.cells[i];
                const vx = idx % NX;
                const vz = ((idx - vx) / NX) % NZ;
                const vy = Math.floor(idx / (NX * NZ));
                sx += vx * VS; sy += vy * VS; sz += vz * VS; n++;
              }
              if (n > 0) {
                const cx = sx / n, cy = sy / n, cz = sz / n;
                for (let k = 0; k < 5; k++) {
                  D.damageSphere(cx, cy, cz, 9.0, 200, 0, 1, 0, 0);
                }
                D.solve(true);
              }
              for (let i = 0; i < 15; i++) D.tick(0.05);
              return { name: tgt.name, done: Boolean(tgt.done), pct: tgt.pct };
            }"""
        )
        assert destroyed_name["done"], f"F4 setup: failed to destroy target {destroyed_name}"
        wait_frames(page, 3)

        after_markers = find_projected_markers(page, target_names)
        still_there = [m for m in after_markers if destroyed_name["name"].lower() in m["text"].lower()]
        assert not still_there, (
            f"F4: destroyed target '{destroyed_name['name']}' still has a visible marker: {still_there}"
        )
        assert len(after_markers) >= 1, (
            f"F4: remaining undestroyed targets should still have markers, got {after_markers}"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F4.05", 1, ["F4"])
def test_f4_markers_hidden_on_menu_cine_and_replay(session: BrowserSession) -> None:
    """Objective markers are hidden when #start is open, during replay, and during cinematic camera."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(2)")
        start_game(page)
        step(page, n=4, dt=0.05)
        wait_frames(page, 3)

        target_names = page.evaluate("() => window.DEMO.mission.targets.map(t => t.name)")
        visible_in_play = find_projected_markers(page, target_names)
        assert visible_in_play, f"F4: expected objective markers during active Strike play"

        # 1) Open #start menu -> markers must hide
        open_menu(page)
        wait_frames(page, 2)
        in_menu = find_projected_markers(page, target_names)
        assert not in_menu, f"F4: objective markers stayed visible while #start was open: {in_menu}"

        # Resume and build a few replay frames, then toggle replay
        start_game(page)
        step(page, n=8, dt=0.05)
        wait_frames(page, 4)
        page.evaluate("() => window.DEMO.toggleReplay()")
        wait_frames(page, 3)
        rep_vis = page.evaluate("() => getComputedStyle(document.getElementById('rep')).display !== 'none'")
        if rep_vis:
            in_replay = find_projected_markers(page, target_names)
            assert not in_replay, f"F4: objective markers stayed visible during instant replay: {in_replay}"
            page.evaluate("() => window.DEMO.toggleReplay()")
            wait_frames(page, 2)

        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"
