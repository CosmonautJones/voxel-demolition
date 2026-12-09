"""In-process static HTTP server for serving voxel-demolition with strict JS MIME types."""

from __future__ import annotations

import atexit
import functools
import http.server
import os
import threading
from pathlib import Path
from typing import Optional


class QuietESModuleHandler(http.server.SimpleHTTPRequestHandler):
    """Static file handler that enforces ES module JS MIME types and suppresses noisy logs."""

    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "application/javascript; charset=utf-8",
        ".mjs": "application/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".html": "text/html; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".wasm": "application/wasm",
    }

    def log_message(self, format: str, *args) -> None:  # noqa: A002
        return

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


class LocalStaticServer:
    """In-process ThreadingHTTPServer bound to 127.0.0.1:0 with guaranteed cleanup."""

    def __init__(self, root_dir: str | Path):
        self.root_dir = str(Path(root_dir).resolve())
        self._httpd: Optional[http.server.ThreadingHTTPServer] = None
        self._thread: Optional[threading.Thread] = None
        self.port: int = 0
        self.base_url: str = ""
        self._closed = False

    def start(self) -> str:
        if self._httpd is not None:
            return self.base_url
        handler = functools.partial(QuietESModuleHandler, directory=self.root_dir)
        self._httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
        self._httpd.daemon_threads = True
        self.port = int(self._httpd.server_address[1])
        self.base_url = f"http://127.0.0.1:{self.port}"
        self._thread = threading.Thread(
            target=self._httpd.serve_forever,
            kwargs={"poll_interval": 0.1},
            name="e2e-static-http",
            daemon=True,
        )
        self._thread.start()
        atexit.register(self.stop)
        return self.base_url

    def stop(self) -> None:
        if self._closed:
            return
        self._closed = True
        httpd = self._httpd
        self._httpd = None
        if httpd is not None:
            try:
                httpd.shutdown()
            except Exception:
                pass
            try:
                httpd.server_close()
            except Exception:
                pass
        if self._thread is not None and self._thread.is_alive():
            self._thread.join(timeout=2.0)
        self._thread = None

    def __enter__(self) -> "LocalStaticServer":
        self.start()
        return self

    def __exit__(self, exc_type, exc, tb) -> None:
        self.stop()
