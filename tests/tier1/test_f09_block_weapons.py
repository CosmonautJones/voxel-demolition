"""Tier 1 — F9: Block-built hammer & rocket launcher viewmodels happy-path tests."""

from __future__ import annotations

from tests.harness.browser import BrowserSession
from tests.harness.registry import e2e_test
from tests.harness.sim_helpers import (
    get_renderer_info,
    read_gl_roi,
    roi_l1_diff,
    start_game,
    step,
    wait_frames,
)


def _aim_at_clear_sky(page, weapon_idx: int) -> None:
    """Select weapon and pitch camera straight up at clear sky so only the viewmodel occupies lower-right ROI."""
    page.evaluate(
        """(w) => {
          const D = window.DEMO;
          D.set({ weapon: w, firing: false, cine: false });
          D.pl.pitch = 1.35;
          D.pl.yaw = 0;
          D.tick(0.02);
        }""",
        int(weapon_idx),
    )
    wait_frames(page, 3)


@e2e_test("T1.F9.01", 1, ["F9"], smoke=True)
def test_f9_hammer_renders_visibly_and_breaks_voxels(session: BrowserSession) -> None:
    """Hammer viewmodel renders visibly in lower-right pass and breaks voxels on strike."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setLevel(1)")
        start_game(page)

        # Verify visible viewmodel against clear sky
        _aim_at_clear_sky(page, 0)
        sky_roi = read_gl_roi(page, 0.05, 0.05, 0.25, 0.25, grid=10)
        vm_roi = read_gl_roi(page, 0.55, 0.45, 0.40, 0.50, grid=14)
        diff_vs_sky = roi_l1_diff(sky_roi, vm_roi)
        assert diff_vs_sky > 5.0, (
            f"F9: hammer viewmodel not visibly rendered against sky (diff={diff_vs_sky:.2f})"
        )

        # Move close to Tower wall and strike -> voxel count must decrease
        voxels_before = int(page.evaluate("() => window.DEMO.stats().voxels"))
        page.evaluate(
            """() => {
              const D = window.DEMO;
              D.set({ weapon: 0 });
              // Find a solid voxel and stand 1.6m in front of it facing it
              const NX = D.NX, NZ = D.NZ, VS = D.VS, mat = D.mat;
              for (let vz = 110; vz < 190; vz++) {
                if (mat[(6 * NZ + vz) * NX + 154] !== 0) {
                  D.pl.x = 154.5 * VS;
                  D.pl.z = (vz - 8) * VS;
                  D.pl.yaw = Math.PI; // looking +Z
                  D.pl.pitch = 0;
                  break;
                }
              }
              D.tick(0.02);
              D.strike(true);
              D.tick(0.02);
            }"""
        )
        voxels_after = int(page.evaluate("() => window.DEMO.stats().voxels"))
        assert voxels_after < voxels_before, (
            f"F9: hammer strike did not break voxels ({voxels_before} -> {voxels_after})"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F9.02", 1, ["F9"])
def test_f9_hammer_swing_animates_and_returns_to_rest(session: BrowserSession) -> None:
    """Hammer swing visibly animates from handle pivot and cleanly returns to rest pose."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setLevel(1)")
        start_game(page)
        _aim_at_clear_sky(page, 0)

        rest_roi = read_gl_roi(page, 0.45, 0.35, 0.50, 0.60, grid=14)

        # Trigger hammer swing and sample mid-swing
        page.evaluate("() => { window.DEMO.strike(false); window.DEMO.tick(0.07); }")
        wait_frames(page, 2)
        mid_roi = read_gl_roi(page, 0.45, 0.35, 0.50, 0.60, grid=14)

        # Step until swing recovers to rest
        step(page, n=25, dt=0.05)
        wait_frames(page, 3)
        after_roi = read_gl_roi(page, 0.45, 0.35, 0.50, 0.60, grid=14)

        mid_diff = roi_l1_diff(rest_roi, mid_roi)
        recover_diff = roi_l1_diff(rest_roi, after_roi)
        assert mid_diff > 3.0, f"F9: hammer swing did not visibly animate viewmodel (mid_diff={mid_diff:.2f})"
        assert recover_diff < mid_diff * 0.7 + 4.0, (
            f"F9: hammer did not return cleanly toward rest pose (mid={mid_diff:.2f}, after={recover_diff:.2f})"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F9.03", 1, ["F9"])
def test_f9_rocket_launcher_renders_distinct_viewmodel_and_fires_rocket(session: BrowserSession) -> None:
    """Rocket launcher (weapon 1) renders a distinct viewmodel from hammer and fires a rocket projectile."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setLevel(1)")
        start_game(page)

        _aim_at_clear_sky(page, 0)
        hammer_roi = read_gl_roi(page, 0.45, 0.35, 0.50, 0.60, grid=14)

        _aim_at_clear_sky(page, 1)
        launcher_roi = read_gl_roi(page, 0.45, 0.35, 0.50, 0.60, grid=14)

        diff = roi_l1_diff(hammer_roi, launcher_roi)
        assert diff > 4.0, (
            f"F9: rocket launcher viewmodel is not visually distinct from hammer (diff={diff:.2f})"
        )

        # Fire launcher and confirm projectile spawned
        shots_after = int(
            page.evaluate(
                """() => {
                  const D = window.DEMO;
                  D.pl.pitch = 0;
                  D.tick(0.02);
                  D.fire();
                  return D.shots.length;
                }"""
            )
        )
        assert shots_after >= 1, f"F9: firing rocket launcher spawned {shots_after} projectiles"
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F9.04", 1, ["F9"])
def test_f9_launcher_recoil_kicks_and_recovers(session: BrowserSession) -> None:
    """Firing the rocket launcher visibly kicks the viewmodel back and recovers smoothly."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setLevel(1)")
        start_game(page)
        _aim_at_clear_sky(page, 1)

        rest_roi = read_gl_roi(page, 0.45, 0.35, 0.50, 0.60, grid=14)

        page.evaluate("() => { window.DEMO.fire(); window.DEMO.tick(0.03); }")
        wait_frames(page, 2)
        recoil_roi = read_gl_roi(page, 0.45, 0.35, 0.50, 0.60, grid=14)

        step(page, n=25, dt=0.05)
        wait_frames(page, 3)
        recover_roi = read_gl_roi(page, 0.45, 0.35, 0.50, 0.60, grid=14)

        recoil_diff = roi_l1_diff(rest_roi, recoil_roi)
        recover_diff = roi_l1_diff(rest_roi, recover_roi)
        assert recoil_diff > 1.5, (
            f"F9: rocket launcher did not show visible recoil kick (recoil_diff={recoil_diff:.2f})"
        )
        assert recover_diff < recoil_diff + 3.0, (
            f"F9: launcher recoil did not recover (recoil={recoil_diff:.2f}, recover={recover_diff:.2f})"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F9.05", 1, ["F9"])
def test_f9_hammer_and_launcher_match_shotgun_merged_draw_call_efficiency(session: BrowserSession) -> None:
    """Block-built hammer & launcher use merged voxGeo meshes matching shotgun's low draw-call count."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setLevel(1)")
        start_game(page)

        # Measure draw calls looking straight up at clear sky for Shotgun (8), Hammer (0), Launcher (1)
        _aim_at_clear_sky(page, 8)
        shotgun_info = get_renderer_info(page)

        _aim_at_clear_sky(page, 0)
        hammer_info = get_renderer_info(page)

        _aim_at_clear_sky(page, 1)
        launcher_info = get_renderer_info(page)

        assert shotgun_info and hammer_info and launcher_info, "F9: renderer.info.render unavailable"
        s_calls = shotgun_info["calls"]
        h_calls = hammer_info["calls"]
        l_calls = launcher_info["calls"]

        # Shotgun is a single merged voxGeo mesh; block-built hammer & launcher should match within +2 draw calls
        assert h_calls <= s_calls + 2, (
            f"F9: hammer draw calls ({h_calls}) exceed merged shotgun efficiency ({s_calls} + 2); "
            f"hammer still built from unmerged primitives?"
        )
        assert l_calls <= s_calls + 2, (
            f"F9: rocket launcher draw calls ({l_calls}) exceed merged shotgun efficiency ({s_calls} + 2); "
            f"launcher still built from unmerged primitives?"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"
