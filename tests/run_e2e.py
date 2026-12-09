#!/usr/bin/env python3
"""CLI runner for the opaque-box voxel-demolition E2E test suite (Tiers 1-4, F1-F10)."""

from __future__ import annotations

import argparse
import importlib
import json
import signal
import sys
import time
import traceback
from dataclasses import asdict
from pathlib import Path
from typing import List

REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from tests.harness.browser import BrowserSession
from tests.harness.registry import BootError, SkipTest, TestResult, TestSpec, filter_tests
from tests.harness.server import LocalStaticServer

TEST_MODULES = [
    # Tier 1 (52 tests)
    "tests.tier1.test_f01_pause",
    "tests.tier1.test_f02_settings",
    "tests.tier1.test_f03_debris_damage",
    "tests.tier1.test_f04_obj_markers",
    "tests.tier1.test_f05_threat_warnings",
    "tests.tier1.test_f06_sapper_breach",
    "tests.tier1.test_f07_es_modules",
    "tests.tier1.test_f08_audio_pass",
    "tests.tier1.test_f09_block_weapons",
    "tests.tier1.test_f10_stress_view",
    # Tier 2 (24 tests)
    "tests.tier2.test_t2_pause_settings",
    "tests.tier2.test_t2_combat_debris",
    "tests.tier2.test_t2_markers_touch",
    "tests.tier2.test_t2_modules_audio_fx",
    # Tier 3 (10 tests)
    "tests.tier3.test_t3_combinations",
    # Tier 4 (5 tests)
    "tests.tier4.test_t4_scenarios",
]


def load_all_test_modules() -> None:
    for mod in TEST_MODULES:
        importlib.import_module(mod)


def parse_args(argv: List[str]) -> argparse.Namespace:
    p = argparse.ArgumentParser(description="voxel-demolition opaque-box E2E test runner")
    p.add_argument("--tier", choices=["1", "2", "3", "4", "all"], default="all", help="Select test tier (default: all)")
    p.add_argument("--feature", default="", help="Comma-separated feature IDs, e.g. F1,F2")
    p.add_argument("--smoke", action="store_true", help="Run fast smoke subset (1 representative test per F1-F10)")
    p.add_argument("--test", dest="substring", default="", help="Substring match on test id, name, or docstring")
    p.add_argument("--list", action="store_true", help="List selected tests and exit without launching Chromium")
    p.add_argument("--json", dest="json_path", default="", help="Write structured JSON report to this path")
    p.add_argument("--timeout", type=int, default=60, help="Per-test timeout in seconds (default: 60)")
    p.add_argument("--fail-fast", action="store_true", help="Stop on first FAIL or ERROR")
    return p.parse_args(argv)


def _run_one(spec: TestSpec, session: BrowserSession) -> TestResult:
    t0 = time.monotonic()
    try:
        spec.fn(session)
        status = "PASS"
        msg = ""
        tb = ""
    except SkipTest as exc:
        status = "SKIP"
        msg = str(exc)
        tb = ""
    except AssertionError as exc:
        status = "FAIL"
        msg = str(exc) or "Assertion failed"
        tb = traceback.format_exc()
    except (BootError, Exception) as exc:
        status = "ERROR"
        msg = f"{type(exc).__name__}: {exc}"
        tb = traceback.format_exc()
    finally:
        session.close_active()

    dur = round(time.monotonic() - t0, 3)
    return TestResult(
        id=spec.id,
        tier=spec.tier,
        features=spec.features,
        name=spec.name,
        status=status,
        duration_s=dur,
        message=msg,
        traceback=tb,
    )


def main(argv: List[str] | None = None) -> int:
    args = parse_args(sys.argv[1:] if argv is None else argv)
    load_all_test_modules()

    features = [f.strip() for f in args.feature.split(",") if f.strip()] if args.feature else None
    specs = filter_tests(
        tier=args.tier,
        features=features,
        smoke=args.smoke,
        substring=args.substring or None,
    )

    if args.list:
        by_tier = {}
        for s in specs:
            by_tier[s.tier] = by_tier.get(s.tier, 0) + 1
            smoke_tag = " [SMOKE]" if s.smoke else ""
            print(f"{s.id:10s}  T{s.tier}  {','.join(s.features):14s}{smoke_tag}  {s.name}")
        print("-" * 72)
        summary = ", ".join(f"T{t}={by_tier[t]}" for t in sorted(by_tier))
        print(f"Total: {len(specs)} tests ({summary})")
        return 0

    if not specs:
        print("No tests matched the given filters.")
        return 0

    server = LocalStaticServer(REPO_ROOT)
    session: BrowserSession | None = None

    def _handle_sig(signum, frame):
        raise SystemExit(2)

    signal.signal(signal.SIGINT, _handle_sig)
    signal.signal(signal.SIGTERM, _handle_sig)

    results: List[TestResult] = []
    t_suite = time.monotonic()

    try:
        base_url = server.start()
        session = BrowserSession(base_url, default_timeout_ms=max(15000, int(args.timeout) * 1000))
        session.start()

        print(f"Running {len(specs)} E2E tests against {base_url} ...", flush=True)
        for idx, spec in enumerate(specs, 1):
            res = _run_one(spec, session)
            results.append(res)
            tag = res.status.ljust(5)
            extra = f" — {res.message}" if res.message else ""
            print(f"[{idx:2d}/{len(specs)}] {tag} {res.id:10s} ({res.duration_s:5.2f}s) {res.name}{extra}", flush=True)
            if args.fail_fast and res.status in ("FAIL", "ERROR"):
                break
    finally:
        if session is not None:
            session.close()
        server.stop()

    total_s = round(time.monotonic() - t_suite, 2)
    n_pass = sum(1 for r in results if r.status == "PASS")
    n_fail = sum(1 for r in results if r.status == "FAIL")
    n_err = sum(1 for r in results if r.status == "ERROR")
    n_skip = sum(1 for r in results if r.status == "SKIP")

    print("=" * 72)
    print(f"Summary: PASS={n_pass} FAIL={n_fail} ERROR={n_err} SKIP={n_skip} TOTAL={len(results)} ({total_s}s)")

    if args.json_path:
        payload = {
            "summary": {
                "pass": n_pass,
                "fail": n_fail,
                "error": n_err,
                "skip": n_skip,
                "total": len(results),
                "duration_s": total_s,
            },
            "results": [asdict(r) for r in results],
        }
        Path(args.json_path).write_text(json.dumps(payload, indent=2), encoding="utf-8")

    if n_err > 0:
        return 2
    if n_fail > 0:
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
