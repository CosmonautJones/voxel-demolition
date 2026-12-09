"""Tier 1 — F10: Stress view happy-path tests."""

from __future__ import annotations

import time

from tests.harness.browser import BrowserSession
from tests.harness.dom_probes import find_stress_hud_indicator, find_stress_tact_button
from tests.harness.registry import e2e_test
from tests.harness.sim_helpers import (
    check_invariants,
    read_gl_roi,
    roi_l1_diff,
    start_game,
    step,
    wait_frames,
)


def _weaken_tower_base(page) -> float:
    """Weaken a few base piers of Tower on First contract so peak load > 35% without total collapse."""
    return float(
        page.evaluate(
            """() => {
              const D = window.DEMO;
              const NX = D.NX, NZ = D.NZ, VS = D.VS, mat = D.mat;
              let cuts = 0;
              for (let vz = 134; vz < 168 && cuts < 6; vz += 6) {
                for (let vx = 138; vx < 170 && cuts < 6; vx += 8) {
                  if (mat[(3 * NZ + vz) * NX + vx] !== 0) {
                    D.damageSphere(vx * VS, 1.0, vz * VS, 1.5, 70, 0, 1, 0, 0);
                    cuts++;
                  }
                }
              }
              D.solve(true);
              D.tick(0.05);
              return D.stats().load || 0;
            }"""
        )
    )


@e2e_test("T1.F10.01", 1, ["F10"], smoke=True)
def test_f10_keyu_toggles_stress_view_and_hud_indicator(session: BrowserSession) -> None:
    """Pressing KeyU on First contract toggles stress view ON with a visible HUD indicator, and OFF again."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(0)")
        start_game(page)
        wait_frames(page, 2)

        ind_before = find_stress_hud_indicator(page)
        assert ind_before is None, f"F10: stress indicator should be hidden initially, got {ind_before}"

        page.keyboard.press("KeyU")
        wait_frames(page, 3)
        ind_on = find_stress_hud_indicator(page)
        assert ind_on is not None, "F10: pressing KeyU on First contract did not show stress view HUD indicator"

        page.keyboard.press("KeyU")
        wait_frames(page, 3)
        ind_off = find_stress_hud_indicator(page)
        assert ind_off is None, f"F10: pressing KeyU again did not hide stress view HUD indicator: {ind_off}"
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F10.02", 1, ["F10"])
def test_f10_stress_view_shifts_building_colors_and_restores_baseline(session: BrowserSession) -> None:
    """Stress view visibly shifts building voxel colors under load and restores exact baseline when toggled OFF."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(0)")
        start_game(page)
        _weaken_tower_base(page)
        wait_frames(page, 3)

        roi_off = read_gl_roi(page, 0.30, 0.20, 0.40, 0.55, grid=16)

        page.keyboard.press("KeyU")
        wait_frames(page, 3)
        roi_on = read_gl_roi(page, 0.30, 0.20, 0.40, 0.55, grid=16)

        page.keyboard.press("KeyU")
        wait_frames(page, 3)
        roi_restored = read_gl_roi(page, 0.30, 0.20, 0.40, 0.55, grid=16)

        diff_on = roi_l1_diff(roi_off, roi_on)
        diff_restored = roi_l1_diff(roi_off, roi_restored)
        assert diff_on > 5.0, (
            f"F10: toggling stress view ON did not visibly shift building colors (L1 diff={diff_on:.2f})"
        )
        assert diff_restored < 3.5, (
            f"F10: toggling stress view OFF did not restore baseline building colors (L1 diff={diff_restored:.2f})"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F10.03", 1, ["F10"])
def test_f10_touch_mode_renders_stress_button_in_tact(session: BrowserSession) -> None:
    """Touch mode renders a visible Stress toggle button inside #tact on First contract and Clean drop."""
    with session.open_game(viewport=(844, 390), has_touch=True, query="touch") as g:
        page = g.page
        for camp_idx, label in ((0, "First contract"), (1, "Clean drop")):
            page.evaluate("(k) => window.DEMO.setMission(k)", camp_idx)
            start_game(page)
            wait_frames(page, 2)

            btn = find_stress_tact_button(page)
            assert btn is not None and btn["visible"], (
                f"F10: missing visible Stress button inside #tact on {label} (got {btn})"
            )

            # Tap/click the button and verify HUD indicator appears
            page.evaluate(
                """() => {
                  const tact = document.getElementById('tact');
                  for (const b of tact.querySelectorAll('button')) {
                    const txt = (b.textContent || '') + ' ' + (b.getAttribute('data-k') || '');
                    if (b.getAttribute('data-k') === 'KeyU' || /stress/i.test(txt)) {
                      b.click();
                      break;
                    }
                  }
                }"""
            )
            wait_frames(page, 2)
            assert find_stress_hud_indicator(page) is not None, (
                f"F10: tapping #tact Stress button on {label} did not activate stress view"
            )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F10.04", 1, ["F10"])
def test_f10_weakening_piers_updates_stress_coloring_after_solve(session: BrowserSession) -> None:
    """With stress view ON, weakening base piers and calling solve() visibly updates building stress colors."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(0)")
        start_game(page)
        page.keyboard.press("KeyU")
        wait_frames(page, 3)
        assert find_stress_hud_indicator(page) is not None, "F10: stress view did not activate on KeyU"

        roi_intact = read_gl_roi(page, 0.30, 0.15, 0.40, 0.45, grid=16)

        _weaken_tower_base(page)
        wait_frames(page, 3)
        roi_loaded = read_gl_roi(page, 0.30, 0.15, 0.40, 0.45, grid=16)

        diff = roi_l1_diff(roi_intact, roi_loaded)
        assert diff > 2.5, (
            f"F10: weakening base piers under stress view did not update visible stress coloring (diff={diff:.2f})"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F10.05", 1, ["F10"])
def test_f10_toggle_is_fast_o1_and_preserves_invariants(session: BrowserSession) -> None:
    """Toggling stress view via KeyU completes in O(1) (<50ms JS dispatch) and preserves DEMO.check().bad === 0."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(0)")
        start_game(page)
        wait_frames(page, 2)

        elapsed_ms = float(
            page.evaluate(
                """() => {
                  const t0 = performance.now();
                  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyU', bubbles: true }));
                  const t1 = performance.now();
                  return t1 - t0;
                }"""
            )
        )
        wait_frames(page, 2)
        assert find_stress_hud_indicator(page) is not None, "F10: stress view did not activate on KeyU"
        assert elapsed_ms < 50.0, f"F10: stress view toggle took {elapsed_ms:.1f}ms (expected O(1) < 50ms)"

        chk = check_invariants(page)
        assert chk["bad"] == 0, f"F10: structural invariants broken with stress view ON: {chk}"
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"
