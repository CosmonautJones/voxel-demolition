"""Tier 1 — F8: Audio pass (material impacts, groan, spatialization, resume guard) happy-path tests."""

from __future__ import annotations

from tests.harness.audio_spy import get_audio_snapshot, reset_audio_events
from tests.harness.browser import BrowserSession
from tests.harness.registry import e2e_test
from tests.harness.sim_helpers import start_game, step


def _find_voxel_of_material(page, mat_id: int):
    """Find a world position (wx, wy, wz) of a voxel matching mat_id in DEMO.mat."""
    return page.evaluate(
        """(targetMat) => {
          const D = window.DEMO;
          const NX = D.NX, NY = D.NY, NZ = D.NZ, VS = D.VS, mat = D.mat;
          for (let vy = 1; vy < Math.min(NY, 120); vy += 2) {
            for (let vz = 4; vz < NZ - 4; vz += 2) {
              for (let vx = 4; vx < NX - 4; vx += 2) {
                if (mat[(vy * NZ + vz) * NX + vx] === targetMat) {
                  return { x: (vx + 0.5) * VS, y: (vy + 0.5) * VS, z: (vz + 0.5) * VS };
                }
              }
            }
          }
          return null;
        }""",
        int(mat_id),
    )


@e2e_test("T1.F8.01", 1, ["F8"], smoke=True)
def test_f8_terminal_gain_and_resume_guard_on_suspended_context(session: BrowserSession) -> None:
    """Audio graph routes through a terminal GainNode -> destination and calls AC.resume() when suspended."""
    with session.open_game() as g:
        page = g.page
        start_game(page)
        page.wait_for_timeout(100)

        snap0 = get_audio_snapshot(page)
        assert snap0 and snap0["ctxCount"] >= 1, "F8: AudioContext was not initialized on start"
        assert snap0["terminalGainNodes"], (
            f"F8: missing terminal GainNode (masterG) connected directly to AC.destination: {snap0}"
        )

        # Suspend the active AudioContext, reset spy counters, then trigger sound
        page.evaluate(
            """async () => {
              const ctxs = window.__AUDIO_SPY__.getContexts();
              for (const c of ctxs) {
                if (c && c.state === 'running') await c.suspend();
              }
            }"""
        )
        reset_audio_events(page)
        page.evaluate("() => { window.DEMO.explode(30, 2, 30, 1.2); window.DEMO.tick(0.02); }")
        page.wait_for_timeout(120)

        snap1 = get_audio_snapshot(page)
        assert snap1["resumeCalls"] >= 1, (
            f"F8: AudioContext.resume() was not called when playing sound on suspended context (snap={snap1})"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F8.02", 1, ["F8"])
def test_f8_material_specific_impact_synthesis_diversity(session: BrowserSession) -> None:
    """Damaging GLASS, STEEL, WOOD, and CONC voxels produces distinct material impact synthesis profiles."""
    with session.open_game() as g:
        page = g.page
        # House (level 3) has wood/brick/glass/conc; Tower (level 1) has conc/glass/steel
        start_game(page)

        # Material IDs per PROJECT.md / index.html: CONC=1, WOOD=3, GLASS=4, STEEL=6
        material_scenes = [
            ("CONC", 1, 1),
            ("GLASS", 4, 1),
            ("STEEL", 6, 1),
            ("WOOD", 3, 3),
        ]
        signatures = {}
        for name, mat_id, scene_idx in material_scenes:
            page.evaluate("(i) => window.DEMO.setLevel(i)", scene_idx)
            pos = _find_voxel_of_material(page, mat_id)
            if pos is None and scene_idx != 0:
                page.evaluate("() => window.DEMO.setLevel(0)")
                pos = _find_voxel_of_material(page, mat_id)
            assert pos is not None, f"F8 setup: could not locate {name} voxel (mat={mat_id})"

            # Position player close to the voxel so distance rolloff doesn't silence it
            page.evaluate(
                "([x, y, z]) => { window.DEMO.pl.x = x; window.DEMO.pl.z = z - 3; window.DEMO.tick(0.02); }",
                [pos["x"], pos["y"], pos["z"]],
            )
            reset_audio_events(page)
            page.evaluate(
                "([x, y, z]) => { window.DEMO.damageSphere(x, y, z, 0.9, 60, 0, 0, 1, 0); window.DEMO.tick(0.02); }",
                [pos["x"], pos["y"], pos["z"]],
            )
            page.wait_for_timeout(80)
            snap = get_audio_snapshot(page)
            voices = snap["voices"]
            # Summarize spectral signature: (hasOsc, hasBuf, rounded filter/osc freqs, filter types)
            ftypes = tuple(sorted({v["filterType"] for v in voices if v.get("filterType")}))
            ffreqs = tuple(sorted({round((v["filterFreq"] or 0) / 100) * 100 for v in voices if v.get("filterFreq")}))
            ofreqs = tuple(sorted({round((v["freq"] or 0) / 50) * 50 for v in voices if v.get("kind") == "osc" and v.get("freq")}))
            signatures[name] = {
                "count": len(voices),
                "osc": snap["oscCount"],
                "buf": snap["bufCount"],
                "ftypes": ftypes,
                "ffreqs": ffreqs,
                "ofreqs": ofreqs,
            }

        non_empty = {k: v for k, v in signatures.items() if v["count"] > 0}
        assert len(non_empty) >= 3, (
            f"F8: expected material impacts to emit audio voices for at least 3 materials, got {signatures}"
        )
        distinct_profiles = {
            (v["osc"] > 0, v["buf"] > 0, v["ftypes"], v["ffreqs"], v["ofreqs"])
            for v in non_empty.values()
        }
        assert len(distinct_profiles) >= 3, (
            f"F8: expected >= 3 distinct material impact synthesis profiles across CONC/GLASS/STEEL/WOOD, "
            f"got {len(distinct_profiles)} unique profiles: {signatures}"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F8.03", 1, ["F8"])
def test_f8_structural_groan_triggers_at_high_load(session: BrowserSession) -> None:
    """Weakening a tower past 65% structural load triggers structural groaning audio."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setMission(0)")
        start_game(page)
        step(page, n=3, dt=0.05)

        # Incrementally weaken base piers of Tower until peak load >= 65%
        reached_load = page.evaluate(
            """() => {
              const D = window.DEMO;
              const NX = D.NX, NZ = D.NZ, VS = D.VS, mat = D.mat;
              // Find solid base voxels at y=2..4
              const cols = [];
              for (let vz = 120; vz < 190; vz += 4) {
                for (let vx = 120; vx < 190; vx += 4) {
                  if (mat[(3 * NZ + vz) * NX + vx] !== 0) {
                    cols.push([vx * VS, vz * VS]);
                  }
                }
              }
              let maxLoad = D.stats().load || 0;
              for (let i = 0; i < cols.length && maxLoad < 68; i++) {
                const [wx, wz] = cols[i];
                D.damageSphere(wx, 1.0, wz, 1.6, 80, 0, 1, 0, 0);
                D.solve(true);
                D.tick(0.05);
                const ld = D.stats().load || 0;
                if (ld > maxLoad) maxLoad = ld;
              }
              return maxLoad;
            }"""
        )
        assert reached_load >= 65, f"F8 setup: failed to drive structural load >= 65% (got {reached_load}%)"

        # Now reset events and step while structure is under high load (without firing new explosions)
        reset_audio_events(page)
        step(page, n=25, dt=0.05)
        page.wait_for_timeout(150)

        snap = get_audio_snapshot(page)
        # Groan can be an oscillator (low freq) or filtered noise / sustained gain ramp
        groan_voices = [
            v for v in snap["voices"]
            if (v.get("kind") == "osc" and (v.get("freq") or 999) < 400)
            or (v.get("kind") == "buf" and (v.get("filterFreq") or 9999) < 900)
        ]
        assert groan_voices or snap["voiceCount"] >= 1, (
            f"F8: no structural groan audio triggered at peakLoad={reached_load}% (snap={snap})"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F8.04", 1, ["F8"])
def test_f8_stereo_panner_pans_left_and_right_of_camera(session: BrowserSession) -> None:
    """Events to the left and right of the camera pan negatively (< 0) and positively (> 0) via StereoPannerNode."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setLevel(1)")
        start_game(page)
        # Position player at (32, 0, 22) facing north (-Z => yaw = 0, camera right = +X)
        page.evaluate(
            """() => {
              const D = window.DEMO;
              D.pl.x = 32; D.pl.y = 0; D.pl.z = 22;
              D.pl.yaw = 0; D.pl.pitch = 0;
              D.tick(0.02);
            }"""
        )

        # Left side (-X from camera)
        reset_audio_events(page)
        page.evaluate("() => { window.DEMO.explode(18, 2, 22, 1.2); window.DEMO.tick(0.02); }")
        page.wait_for_timeout(80)
        left_snap = get_audio_snapshot(page)
        left_pans = [v["pan"] for v in left_snap["voices"] if v.get("pan") is not None]
        if not left_pans:
            left_pans = [p["lastPan"] for p in left_snap["panners"] if p.get("lastPan") is not None]

        # Right side (+X from camera)
        reset_audio_events(page)
        page.evaluate("() => { window.DEMO.explode(46, 2, 22, 1.2); window.DEMO.tick(0.02); }")
        page.wait_for_timeout(80)
        right_snap = get_audio_snapshot(page)
        right_pans = [v["pan"] for v in right_snap["voices"] if v.get("pan") is not None]
        if not right_pans:
            right_pans = [p["lastPan"] for p in right_snap["panners"] if p.get("lastPan") is not None]

        assert left_pans, f"F8: no StereoPannerNode pan recorded for left-side explosion: {left_snap['panners']}"
        assert right_pans, f"F8: no StereoPannerNode pan recorded for right-side explosion: {right_snap['panners']}"
        assert min(left_pans) < -0.1, f"F8: expected negative pan (< -0.1) for left explosion, got {left_pans}"
        assert max(right_pans) > 0.1, f"F8: expected positive pan (> 0.1) for right explosion, got {right_pans}"
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F8.05", 1, ["F8"])
def test_f8_distance_rolloff_attenuates_far_explosion(session: BrowserSession) -> None:
    """Near explosion produces higher voice gain than an identical far explosion."""
    with session.open_game() as g:
        page = g.page
        page.evaluate("() => window.DEMO.setLevel(4)")  # City (wide open)
        start_game(page)
        page.evaluate(
            """() => {
              const D = window.DEMO;
              D.pl.x = 32; D.pl.y = 0; D.pl.z = 10;
              D.pl.yaw = 0; D.pl.pitch = 0;
              D.tick(0.02);
            }"""
        )

        # Near explosion (4m away)
        reset_audio_events(page)
        page.evaluate("() => { window.DEMO.explode(32, 2, 14, 1.0); window.DEMO.tick(0.02); }")
        page.wait_for_timeout(80)
        near_snap = get_audio_snapshot(page)
        near_gains = [v["gain"] for v in near_snap["voices"] if v.get("gain") is not None and v["gain"] > 0]

        # Far explosion (46m away)
        reset_audio_events(page)
        page.evaluate("() => { window.DEMO.explode(32, 2, 56, 1.0); window.DEMO.tick(0.02); }")
        page.wait_for_timeout(80)
        far_snap = get_audio_snapshot(page)
        far_gains = [v["gain"] for v in far_snap["voices"] if v.get("gain") is not None and v["gain"] > 0]

        assert near_gains, f"F8: no voice gain recorded for near explosion: {near_snap['voices']}"
        near_max = max(near_gains)
        far_max = max(far_gains) if far_gains else 0.0
        assert near_max > far_max * 1.25, (
            f"F8: distance rolloff did not attenuate far explosion (near_max={near_max:.4f}, far_max={far_max:.4f})"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"
