"""Tier 1 — F2: Settings & localStorage persistence happy-path tests."""

from __future__ import annotations

import json

from tests.harness.audio_spy import get_audio_snapshot
from tests.harness.browser import BrowserSession
from tests.harness.dom_probes import find_setting_control, set_setting_control
from tests.harness.registry import e2e_test
from tests.harness.sim_helpers import (
    get_voxdemo_storage,
    is_menu_open,
    open_menu,
    start_game,
)


@e2e_test("T1.F2.01", 1, ["F2"], smoke=True)
def test_f2_start_menu_exposes_settings_controls_without_closing(session: BrowserSession) -> None:
    """#start exposes sensitivity, invert-Y, volume, and mute controls and interacting does not close #start."""
    with session.open_game() as g:
        page = g.page
        assert is_menu_open(page), "F2: #start should be open on load"

        for kind in ("sensitivity", "invert_y", "volume", "mute"):
            ctrl = find_setting_control(page, kind)
            assert ctrl is not None, f"F2: missing '{kind}' setting control inside #start"

        # Interacting with each control must keep #start open (stopPropagation)
        for kind, val in (("sensitivity", 1.5), ("invert_y", True), ("volume", 0.5), ("mute", True)):
            res = set_setting_control(page, kind, val)
            assert res.get("ok"), f"F2: failed to interact with '{kind}' control: {res}"
            assert res.get("startVisible"), f"F2: interacting with '{kind}' closed #start menu"

        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F2.02", 1, ["F2"])
def test_f2_sensitivity_updates_storage_and_scales_look(session: BrowserSession) -> None:
    """Adjusting sensitivity updates localStorage['voxdemo'].sens and scales mouse look yaw delta."""
    with session.open_game() as g:
        page = g.page
        assert find_setting_control(page, "sensitivity") is not None, "F2: sensitivity control missing"

        def measure_yaw_delta(sens_val: float) -> float:
            open_menu(page)
            res = set_setting_control(page, "sensitivity", sens_val)
            assert res.get("ok"), f"F2: could not set sensitivity={sens_val}"
            start_game(page)
            y0 = page.evaluate("() => window.DEMO.pl.yaw")
            page.evaluate(
                """() => {
                  const e = new MouseEvent('mousemove', { bubbles: true, movementX: 100, movementY: 0 });
                  window.dispatchEvent(e);
                }"""
            )
            y1 = page.evaluate("() => window.DEMO.pl.yaw")
            return abs(y1 - y0)

        d_low = measure_yaw_delta(0.5)
        d_high = measure_yaw_delta(2.0)

        _, stored = get_voxdemo_storage(page)
        assert isinstance(stored, dict) and "sens" in stored, (
            f"F2: localStorage['voxdemo'] missing 'sens' field: {stored}"
        )
        assert abs(float(stored["sens"]) - 2.0) < 0.15, f"F2: expected sens~2.0, got {stored['sens']}"
        assert d_low > 1e-4 and d_high > d_low * 2.5, (
            f"F2: sensitivity did not scale look delta proportionally (low={d_low:.4f}, high={d_high:.4f})"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F2.03", 1, ["F2"])
def test_f2_invert_y_updates_storage_and_flips_pitch(session: BrowserSession) -> None:
    """Toggling invert-Y updates localStorage['voxdemo'].invY and flips vertical mouse look direction."""
    with session.open_game() as g:
        page = g.page
        assert find_setting_control(page, "invert_y") is not None, "F2: invert-Y control missing"

        def measure_pitch_delta(inv: bool) -> float:
            open_menu(page)
            res = set_setting_control(page, "invert_y", inv)
            assert res.get("ok"), f"F2: could not set invert_y={inv}"
            start_game(page)
            page.evaluate("() => { window.DEMO.pl.pitch = 0; }")
            page.evaluate(
                """() => {
                  const e = new MouseEvent('mousemove', { bubbles: true, movementX: 0, movementY: 80 });
                  window.dispatchEvent(e);
                }"""
            )
            return float(page.evaluate("() => window.DEMO.pl.pitch"))

        p_norm = measure_pitch_delta(False)
        p_inv = measure_pitch_delta(True)

        _, stored = get_voxdemo_storage(page)
        assert isinstance(stored, dict) and stored.get("invY") is True, (
            f"F2: expected localStorage['voxdemo'].invY === true, got {stored}"
        )
        assert p_norm != 0 and p_inv != 0 and (p_norm * p_inv < 0), (
            f"F2: invert-Y did not flip pitch sign (normal={p_norm:.4f}, inverted={p_inv:.4f})"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F2.04", 1, ["F2"])
def test_f2_volume_updates_storage_and_master_gain(session: BrowserSession) -> None:
    """Adjusting volume updates localStorage['voxdemo'].vol and terminal GainNode gain."""
    with session.open_game() as g:
        page = g.page
        assert find_setting_control(page, "volume") is not None, "F2: volume control missing"

        # Start once so audioInit() builds the audio graph, then open menu
        start_game(page)
        open_menu(page)

        res = set_setting_control(page, "volume", 0.3)
        assert res.get("ok"), f"F2: could not set volume=0.3: {res}"
        page.wait_for_timeout(120)

        _, stored = get_voxdemo_storage(page)
        assert isinstance(stored, dict) and "vol" in stored, f"F2: missing 'vol' in storage: {stored}"
        assert abs(float(stored["vol"]) - 0.3) < 0.08, f"F2: expected vol~0.3, got {stored['vol']}"

        snap = get_audio_snapshot(page)
        term = snap["terminalGainNodes"] if snap else []
        assert term, f"F2: no terminal GainNode connected to AC.destination found in audio graph: {snap}"
        mg = term[-1]
        eff = mg["lastTarget"] if mg["lastTarget"] is not None else mg["value"]
        assert eff is not None and abs(eff - 0.3) < 0.1, (
            f"F2: terminal GainNode gain did not track volume=0.3 (got {eff})"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F2.05", 1, ["F2"])
def test_f2_mute_zeroes_master_gain_and_preserves_volume(session: BrowserSession) -> None:
    """Toggling mute sets 'voxdemo'.mute=true, zeroes terminal GainNode, and preserves vol."""
    with session.open_game() as g:
        page = g.page
        assert find_setting_control(page, "volume") is not None, "F2: volume control missing"
        assert find_setting_control(page, "mute") is not None, "F2: mute control missing"

        start_game(page)
        open_menu(page)

        set_setting_control(page, "volume", 0.65)
        set_setting_control(page, "mute", True)
        page.wait_for_timeout(120)

        _, stored = get_voxdemo_storage(page)
        assert isinstance(stored, dict), f"F2: invalid storage: {stored}"
        assert stored.get("mute") is True, f"F2: expected mute=true, got {stored}"
        assert abs(float(stored.get("vol", -1)) - 0.65) < 0.08, (
            f"F2: mute should preserve vol~0.65, got {stored.get('vol')}"
        )

        snap = get_audio_snapshot(page)
        term = snap["terminalGainNodes"] if snap else []
        assert term, "F2: missing terminal GainNode -> AC.destination"
        mg = term[-1]
        eff = mg["lastTarget"] if mg["lastTarget"] is not None else mg["value"]
        assert eff is not None and eff <= 0.005, f"F2: muted terminal GainNode should be 0, got {eff}"
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F2.06", 1, ["F2"])
def test_f2_settings_persist_across_reload(session: BrowserSession) -> None:
    """All four settings (sens, invY, vol, mute) persist in localStorage across a full page reload."""
    saved_raw = None
    with session.open_game() as g:
        page = g.page
        for kind in ("sensitivity", "invert_y", "volume", "mute"):
            assert find_setting_control(page, kind) is not None, f"F2: missing {kind} control"

        set_setting_control(page, "sensitivity", 1.8)
        set_setting_control(page, "invert_y", True)
        set_setting_control(page, "volume", 0.4)
        set_setting_control(page, "mute", True)
        saved_raw, stored = get_voxdemo_storage(page)
        assert isinstance(stored, dict), f"F2: storage not written: {saved_raw}"
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"

    # Reopen in a fresh page seeded with the exact saved localStorage payload
    with session.open_game(local_storage_raw=saved_raw) as g2:
        page2 = g2.page
        _, stored2 = get_voxdemo_storage(page2)
        assert isinstance(stored2, dict), "F2: storage lost after reload"
        assert abs(float(stored2.get("sens", 0)) - 1.8) < 0.15, f"F2: sens not persisted: {stored2}"
        assert stored2.get("invY") is True, f"F2: invY not persisted: {stored2}"
        assert abs(float(stored2.get("vol", -1)) - 0.4) < 0.08, f"F2: vol not persisted: {stored2}"
        assert stored2.get("mute") is True, f"F2: mute not persisted: {stored2}"

        # Also verify UI controls reflect the persisted state
        inv_ctrl = find_setting_control(page2, "invert_y")
        mute_ctrl = find_setting_control(page2, "mute")
        assert inv_ctrl is not None and (inv_ctrl["checked"] is True or inv_ctrl["pressed"] is True), (
            f"F2: invert-Y control did not restore checked/on state: {inv_ctrl}"
        )
        assert mute_ctrl is not None and (mute_ctrl["checked"] is True or mute_ctrl["pressed"] is True), (
            f"F2: mute control did not restore checked/on state: {mute_ctrl}"
        )
        assert not g2.page_errors, f"Uncaught page errors: {g2.page_errors}"
