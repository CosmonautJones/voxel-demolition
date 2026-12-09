"""Chromium browser lifecycle with per-test browser isolation, rAF-halt teardown, and RAM CDN cache."""

from __future__ import annotations

import atexit
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Tuple

from playwright.sync_api import Browser, BrowserContext, Page, Playwright, sync_playwright

from tests.harness.audio_spy import AUDIO_SPY_SCRIPT
from tests.harness.registry import BootError

LAUNCH_ARGS = [
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-webgl",
    "--ignore-gpu-blocklist",
    "--autoplay-policy=no-user-gesture-required",
]


@dataclass
class GameHandle:
    page: Page
    context: BrowserContext
    browser: Browser
    page_errors: List[str] = field(default_factory=list)
    network_log: List[Dict[str, Any]] = field(default_factory=list)
    _session: Any = None
    _closed: bool = False

    def close(self) -> None:
        if self._closed:
            return
        self._closed = True
        try:
            self.page.evaluate("() => { window.requestAnimationFrame = () => 0; }")
        except Exception:
            pass
        try:
            self.context.unroute_all(behavior="ignoreErrors")
        except Exception:
            pass
        try:
            self.browser.close()
        except Exception:
            pass
        if self._session is not None:
            self._session._clear_active(self)

    def __enter__(self) -> "GameHandle":
        return self

    def __exit__(self, exc_type, exc, tb) -> None:
        self.close()


class BrowserSession:
    """Manages Playwright driver, pre-warmed Three.js CDN RAM cache, and strictly one active WebGL browser."""

    _THREE_CDN_URLS = [
        "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js",
        "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/postprocessing/EffectComposer.js",
        "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/postprocessing/RenderPass.js",
        "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/postprocessing/UnrealBloomPass.js",
        "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/postprocessing/OutputPass.js",
        "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/postprocessing/ShaderPass.js",
        "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/postprocessing/MaskPass.js",
        "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/postprocessing/Pass.js",
        "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/shaders/CopyShader.js",
        "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/shaders/LuminosityHighPassShader.js",
        "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/shaders/OutputShader.js",
    ]

    def __init__(self, base_url: str, default_timeout_ms: int = 45000):
        self.base_url = base_url.rstrip("/")
        self.default_timeout_ms = int(default_timeout_ms)
        self._pw: Optional[Playwright] = None
        self._active: Optional[GameHandle] = None
        self._cdn_cache: Dict[str, bytes] = {}
        self._cdn_warmed: bool = False
        self._closed = False

    def _prewarm_cdn_cache(self) -> None:
        if self._cdn_warmed:
            return
        self._cdn_warmed = True

        def _fetch(url: str) -> None:
            try:
                req = urllib.request.Request(url, headers={"User-Agent": "voxel-demolition-e2e/1.0"})
                with urllib.request.urlopen(req, timeout=15) as resp:
                    if resp.status == 200:
                        self._cdn_cache[url] = resp.read()
            except Exception:
                pass

        with ThreadPoolExecutor(max_workers=6) as pool:
            list(pool.map(_fetch, self._THREE_CDN_URLS))

    def start(self) -> None:
        if self._pw is not None:
            return
        self._prewarm_cdn_cache()
        self._pw = sync_playwright().start()
        atexit.register(self.close)

    def _clear_active(self, handle: GameHandle) -> None:
        if self._active is handle:
            self._active = None

    def close_active(self) -> None:
        if self._active is not None:
            self._active.close()
            self._active = None

    def close(self) -> None:
        if self._closed:
            return
        self._closed = True
        self.close_active()
        if self._pw is not None:
            try:
                self._pw.stop()
            except Exception:
                pass
            self._pw = None

    def open_game(
        self,
        *,
        viewport: Tuple[int, int] = (800, 450),
        has_touch: bool = False,
        query: str = "",
        local_storage_raw: Optional[str] = None,
        bypass_cdn_cache: bool = False,
        inject_audio_spy: bool = True,
        disable_cine: bool = True,
        track_network: bool = False,
        boot_timeout_ms: Optional[int] = None,
    ) -> GameHandle:
        """Close any prior WebGL browser, launch a fresh isolated browser/context/page, and wait for window.DEMO."""
        self.start()
        # Strict single-WebGL-page rule under SwiftShader
        self.close_active()

        assert self._pw is not None
        eff_boot_ms = int(boot_timeout_ms) if boot_timeout_ms is not None else max(60000, self.default_timeout_ms)

        browser = self._pw.chromium.launch(headless=True, args=LAUNCH_ARGS)
        context = browser.new_context(
            viewport={"width": viewport[0], "height": viewport[1]},
            has_touch=has_touch,
        )

        # Abort Google Fonts so tests never stall on external font fetches
        def _abort_fonts(route):
            try:
                route.abort()
            except Exception:
                pass

        context.route("**://fonts.googleapis.com/**", _abort_fonts)
        context.route("**://fonts.gstatic.com/**", _abort_fonts)

        # Serve pre-warmed Three.js CDN modules from RAM without blocking Playwright's event loop
        if not bypass_cdn_cache:
            def _cache_cdn(route):
                cached = self._cdn_cache.get(route.request.url)
                if cached is not None:
                    try:
                        route.fulfill(
                            status=200,
                            content_type="application/javascript; charset=utf-8",
                            headers={"Access-Control-Allow-Origin": "*"},
                            body=cached,
                        )
                    except Exception:
                        pass
                    return
                try:
                    route.continue_()
                except Exception:
                    pass

            context.route("https://cdn.jsdelivr.net/npm/three@0.160.0/**", _cache_cdn)

        if local_storage_raw is not None:
            context.add_init_script(
                f"(() => {{ try {{ localStorage.setItem('voxdemo', {local_storage_raw!r}); }} catch (_) {{}} }})();"
            )

        if inject_audio_spy:
            context.add_init_script(AUDIO_SPY_SCRIPT)

        page = context.new_page()
        page.set_default_timeout(self.default_timeout_ms)

        page_errors: List[str] = []
        network_log: List[Dict[str, Any]] = []
        page.on("pageerror", lambda err: page_errors.append(str(err)))

        if track_network:
            def _on_response(resp):
                try:
                    network_log.append(
                        {
                            "url": resp.url,
                            "status": resp.status,
                            "content_type": resp.headers.get("content-type", ""),
                            "failed": False,
                        }
                    )
                except Exception:
                    pass

            def _on_failed(req):
                if "fonts.googleapis.com" in req.url or "fonts.gstatic.com" in req.url:
                    return
                network_log.append(
                    {
                        "url": req.url,
                        "status": 0,
                        "content_type": "",
                        "failed": True,
                        "failure": req.failure,
                    }
                )

            page.on("response", _on_response)
            page.on("requestfailed", _on_failed)

        handle = GameHandle(
            page=page,
            context=context,
            browser=browser,
            page_errors=page_errors,
            network_log=network_log,
            _session=self,
        )
        self._active = handle

        url = f"{self.base_url}/index.html"
        if query:
            url = f"{url}?{query.lstrip('?')}"

        try:
            page.goto(url, wait_until="domcontentloaded", timeout=eff_boot_ms)
            page.wait_for_function(
                "() => Boolean(window.DEMO && typeof window.DEMO.stats === 'function')",
                timeout=eff_boot_ms,
            )
            if disable_cine:
                page.evaluate("() => { if (window.DEMO && window.DEMO.set) window.DEMO.set({ cine: false }); }")
        except Exception as exc:
            err_detail = f"; page_errors={page_errors}" if page_errors else ""
            handle.close()
            raise BootError(f"Failed to boot {url}: {exc}{err_detail}") from exc

        return handle
