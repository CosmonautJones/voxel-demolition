"""Tier 1 — F7: Native ES module split happy-path tests."""

from __future__ import annotations

from tests.harness.browser import BrowserSession
from tests.harness.registry import e2e_test
from tests.harness.sim_helpers import check_invariants


@e2e_test("T1.F7.01", 1, ["F7"], smoke=True)
def test_f7_index_html_uses_importmap_and_main_module(session: BrowserSession) -> None:
    """index.html uses <script type="importmap"> and <script type="module" src="./js/main.js">."""
    with session.open_game() as g:
        page = g.page
        info = page.evaluate(
            """() => {
              const imap = document.querySelector('script[type="importmap"]');
              const mods = Array.from(document.querySelectorAll('script[type="module"]')).map(s => ({
                src: s.getAttribute('src') || '',
                inlineLen: (s.textContent || '').trim().length,
              }));
              return { hasImportMap: Boolean(imap), mods };
            }"""
        )
        assert info["hasImportMap"], "F7: index.html missing <script type='importmap'>"
        has_main = any("js/main.js" in m["src"] for m in info["mods"])
        assert has_main, (
            f"F7: index.html does not load ./js/main.js as <script type='module'> (found {info['mods']})"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F7.02", 1, ["F7"])
def test_f7_all_local_js_modules_return_200_with_zero_404s(session: BrowserSession) -> None:
    """All local ./js/*.js ES module requests return HTTP 200 with JavaScript MIME type and zero 404s."""
    with session.open_game(track_network=True) as g:
        js_reqs = [r for r in g.network_log if "/js/" in r["url"] and r["url"].endswith(".js")]
        assert js_reqs, (
            f"F7: no local /js/*.js ES module requests were made (codebase still monolithic?)"
        )
        bad = [r for r in js_reqs if r["failed"] or r["status"] != 200]
        assert not bad, f"F7: one or more /js/*.js module requests failed: {bad}"
        bad_mime = [r for r in js_reqs if "javascript" not in r["content_type"].lower()]
        assert not bad_mime, f"F7: unexpected MIME type on /js/*.js modules: {bad_mime}"
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F7.03", 1, ["F7"])
def test_f7_multi_module_architecture_loaded_without_bundler(session: BrowserSession) -> None:
    """Modularized codebase loads >= 8 distinct native ES modules under /js/ without any bundler."""
    with session.open_game(track_network=True) as g:
        js_urls = sorted({r["url"] for r in g.network_log if "/js/" in r["url"] and r["url"].endswith(".js") and r["status"] == 200})
        assert len(js_urls) >= 8, (
            f"F7: expected >= 8 distinct /js/*.js ES modules loaded, got {len(js_urls)}: {js_urls}"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F7.04", 1, ["F7"])
def test_f7_window_demo_backward_compatible_api_intact(session: BrowserSession) -> None:
    """Full backward-compatible window.DEMO contract remains intact after ES module split."""
    with session.open_game(track_network=True) as g:
        page = g.page
        js_reqs = [r for r in g.network_log if "/js/" in r["url"] and r["url"].endswith(".js") and r["status"] == 200]
        assert len(js_reqs) >= 1, "F7: modularized /js/*.js files not loaded yet"

        required_methods = [
            "tick", "reset", "setLevel", "setMission", "solve", "explode",
            "damageSphere", "strike", "plantChargeAt", "detonate", "buildDo",
            "addSoldier", "npc", "check", "set", "stats", "boardJet", "tankToggle",
            "bruteToggle", "jetRoll", "hurt", "aim",
        ]
        required_props = [
            "VS", "NX", "NZ", "mat", "pl", "chunks", "vehicles", "turrets",
            "mines", "mission", "hero", "jet", "BUILDS", "WAVES", "SCENES",
            "CAMP", "camera", "renderer",
        ]
        missing = page.evaluate(
            """([methods, props]) => {
              const D = window.DEMO || {};
              const m = methods.filter(k => typeof D[k] !== 'function');
              const p = props.filter(k => D[k] === undefined);
              return { m, p };
            }""",
            [required_methods, required_props],
        )
        assert not missing["m"] and not missing["p"], (
            f"F7: window.DEMO missing backward-compatible members: {missing}"
        )
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"


@e2e_test("T1.F7.05", 1, ["F7"])
def test_f7_all_scenes_and_campaign_missions_load_with_clean_invariants(session: BrowserSession) -> None:
    """Every SCENES entry and CAMP mission loads cleanly with DEMO.check().bad === 0."""
    with session.open_game(track_network=True) as g:
        page = g.page
        js_reqs = [r for r in g.network_log if "/js/" in r["url"] and r["url"].endswith(".js") and r["status"] == 200]
        assert len(js_reqs) >= 1, "F7: modularized /js/*.js files not loaded yet"

        n_scenes = int(page.evaluate("() => window.DEMO.SCENES.length"))
        n_camp = int(page.evaluate("() => window.DEMO.CAMP.length"))
        for i in range(n_scenes):
            page.evaluate("(idx) => { window.DEMO.setLevel(idx); window.DEMO.tick(0.02); }", i)
            chk = check_invariants(page)
            assert chk["bad"] == 0, f"F7: scene {i} failed invariant check: {chk}"
        for k in range(n_camp):
            page.evaluate("(idx) => { window.DEMO.setMission(idx); window.DEMO.tick(0.02); }", k)
            chk = check_invariants(page)
            assert chk["bad"] == 0, f"F7: campaign mission {k} failed invariant check: {chk}"
        assert not g.page_errors, f"Uncaught page errors: {g.page_errors}"
