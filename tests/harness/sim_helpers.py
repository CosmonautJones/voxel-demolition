"""Opaque-box simulation helpers built strictly on window.DEMO, WebGL readPixels, and DOM contracts."""

from __future__ import annotations

import math
from typing import Any, Dict, List, Optional, Tuple


# Last stand perimeter gate centers: (vx, vz, ax)
# ax=True => east-west wall; ax=False => north-south wall
LAST_STAND_GATES: List[Tuple[str, int, int, bool]] = [
    ("north", 160, 70, True),
    ("south", 160, 249, True),
    ("west", 70, 160, False),
    ("east", 249, 160, False),
]


def is_menu_open(page) -> bool:
    """Return True if #start overlay is currently visible."""
    return bool(
        page.evaluate(
            """() => {
              const s = document.getElementById('start');
              if (!s) return false;
              return s.style.display !== 'none' && getComputedStyle(s).display !== 'none';
            }"""
        )
    )


def start_game(page) -> None:
    """Click #go to dismiss #start and enter gameplay."""
    if is_menu_open(page):
        page.evaluate("() => { const b = document.getElementById('go'); if (b) b.click(); }")
        page.wait_for_function(
            "() => { const s = document.getElementById('start'); return !s || s.style.display === 'none'; }",
            timeout=10000,
        )


def open_menu(page) -> None:
    """Press Escape to open #start menu overlay."""
    if not is_menu_open(page):
        page.keyboard.press("Escape")
        page.wait_for_function(
            "() => { const s = document.getElementById('start'); return s && s.style.display !== 'none'; }",
            timeout=5000,
        )


def step(page, n: int = 10, dt: float = 0.05) -> None:
    """Step the simulation deterministically via window.DEMO.tick(dt)."""
    page.evaluate(
        "([count, stepDt]) => { for (let i = 0; i < count; i++) window.DEMO.tick(stepDt); }",
        [int(n), float(dt)],
    )


def wait_frames(page, n: int = 2) -> None:
    """Await n requestAnimationFrame callbacks."""
    page.evaluate(
        """(count) => new Promise((resolve) => {
          let left = count;
          function next() {
            if (--left <= 0) resolve();
            else requestAnimationFrame(next);
          }
          requestAnimationFrame(next);
        })""",
        int(max(1, n)),
    )


def get_voxdemo_storage(page) -> Tuple[Optional[str], Optional[Dict[str, Any]]]:
    """Read raw and parsed JSON from localStorage['voxdemo']."""
    res = page.evaluate(
        """() => {
          const raw = localStorage.getItem('voxdemo');
          let parsed = null;
          if (raw !== null) {
            try { parsed = JSON.parse(raw); } catch (_) {}
          }
          return { raw, parsed };
        }"""
    )
    return res["raw"], res["parsed"]


def get_renderer_info(page) -> Dict[str, int]:
    """Read standard Three.js WebGLRenderer.info.render metrics."""
    return page.evaluate(
        """() => {
          const r = window.DEMO && window.DEMO.renderer && window.DEMO.renderer.info
            ? window.DEMO.renderer.info.render : null;
          return r ? { calls: r.calls, triangles: r.triangles, lines: r.lines, points: r.points } : null;
        }"""
    )


def read_gl_roi(
    page,
    x_frac: float = 0.35,
    y_frac: float = 0.35,
    w_frac: float = 0.30,
    h_frac: float = 0.30,
    grid: int = 16,
) -> Dict[str, Any]:
    """Sample a grid x grid ROI from the Three.js WebGL canvas (canvas:not(#rep)) inside rAF."""
    return page.evaluate(
        """({ xf, yf, wf, hf, grid }) => new Promise((resolve, reject) => {
          requestAnimationFrame(() => {
            try {
              const cv = document.querySelector('canvas:not(#rep)');
              if (!cv) { reject(new Error('No WebGL canvas found')); return; }
              const gl = cv.getContext('webgl2') || cv.getContext('webgl');
              if (!gl) { reject(new Error('No WebGL context on canvas')); return; }
              const W = gl.drawingBufferWidth || cv.width;
              const H = gl.drawingBufferHeight || cv.height;
              const x0 = Math.max(0, Math.min(W - 1, Math.floor(xf * W)));
              const y0Top = Math.max(0, Math.min(H - 1, Math.floor(yf * H)));
              const rw = Math.max(1, Math.min(W - x0, Math.floor(wf * W)));
              const rh = Math.max(1, Math.min(H - y0Top, Math.floor(hf * H)));
              const glY0 = Math.max(0, H - y0Top - rh);
              const buf = new Uint8Array(rw * rh * 4);
              gl.readPixels(x0, glY0, rw, rh, gl.RGBA, gl.UNSIGNED_BYTE, buf);

              const pixels = [];
              let nonBlack = 0;
              let sumR = 0, sumG = 0, sumB = 0;
              let warmCount = 0;
              let satSum = 0;
              const g = Math.max(1, grid);
              for (let gy = 0; gy < g; gy++) {
                const py = Math.min(rh - 1, Math.floor(((gy + 0.5) / g) * rh));
                for (let gx = 0; gx < g; gx++) {
                  const px = Math.min(rw - 1, Math.floor(((gx + 0.5) / g) * rw));
                  const idx = (py * rw + px) * 4;
                  const r = buf[idx], gr = buf[idx + 1], b = buf[idx + 2];
                  pixels.push(r, gr, b);
                  if (r > 6 || gr > 6 || b > 6) nonBlack++;
                  sumR += r; sumG += gr; sumB += b;
                  const mx = Math.max(r, gr, b), mn = Math.min(r, gr, b);
                  satSum += (mx - mn);
                  if (r > b + 20 && (r > 100 || gr > 100)) warmCount++;
                }
              }
              const total = g * g;
              resolve({
                width: W,
                height: H,
                sampled: total,
                nonBlack,
                meanRGB: [sumR / total, sumG / total, sumB / total],
                meanSat: satSum / total,
                warmCount,
                pixels,
              });
            } catch (e) {
              reject(e);
            }
          });
        })""",
        {"xf": x_frac, "yf": y_frac, "wf": w_frac, "hf": h_frac, "grid": grid},
    )


def roi_l1_diff(roi_a: Dict[str, Any], roi_b: Dict[str, Any]) -> float:
    """Compute mean per-channel L1 difference (0..255) between two read_gl_roi outputs."""
    pa = roi_a["pixels"]
    pb = roi_b["pixels"]
    n = min(len(pa), len(pb))
    if n == 0:
        return 0.0
    total = 0.0
    for i in range(n):
        total += abs(pa[i] - pb[i])
    return total / n


def check_invariants(page) -> Dict[str, Any]:
    """Run window.DEMO.check() structural invariant verification."""
    return page.evaluate("() => window.DEMO.check()")


def find_tall_column(page, min_vy: int = 20) -> Optional[Dict[str, Any]]:
    """Scan DEMO.mat to find a tall solid voxel column (vx, vz, topVy, wx, wz)."""
    return page.evaluate(
        """(minVy) => {
          const D = window.DEMO;
          const NX = D.NX, NY = D.NY, NZ = D.NZ, VS = D.VS, mat = D.mat;
          let best = null;
          for (let vz = 4; vz < NZ - 4; vz += 2) {
            for (let vx = 4; vx < NX - 4; vx += 2) {
              let top = -1;
              for (let vy = Math.min(NY - 1, 160); vy >= minVy; vy -= 2) {
                if (mat[(vy * NZ + vz) * NX + vx] !== 0) {
                  top = vy;
                  break;
                }
              }
              if (top >= minVy && (!best || top > best.topVy)) {
                best = { vx, vz, topVy: top, wx: (vx + 0.5) * VS, wz: (vz + 0.5) * VS };
              }
            }
          }
          return best;
        }""",
        int(min_vy),
    )


def undercut_and_spawn_chunks(
    page,
    wx: float,
    wz: float,
    y_cut: float = 1.6,
    radius: float = 4.2,
    power: float = 80.0,
) -> int:
    """Undercut a structure at (wx, y_cut, wz) and run DEMO.solve(true), returning chunk count."""
    return int(
        page.evaluate(
            """([wx, wz, yCut, rad, pw]) => {
              const D = window.DEMO;
              D.damageSphere(wx, yCut, wz, rad, pw, 0, 1, 0, 0);
              D.damageSphere(wx + rad * 0.6, yCut, wz, rad, pw, 0, 1, 0, 0);
              D.damageSphere(wx - rad * 0.6, yCut, wz, rad, pw, 0, 1, 0, 0);
              D.damageSphere(wx, yCut, wz + rad * 0.6, rad, pw, 0, 1, 0, 0);
              D.damageSphere(wx, yCut, wz - rad * 0.6, rad, pw, 0, 1, 0, 0);
              D.solve(true);
              D.tick(0.02);
              return D.chunks.length;
            }""",
            [float(wx), float(wz), float(y_cut), float(radius), float(power)],
        )
    )


def angle_diff(a: float, b: float) -> float:
    """Shortest signed angular difference in radians."""
    d = (a - b + math.pi) % (2 * math.pi) - math.pi
    return d
