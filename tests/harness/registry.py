"""Test registry, decorator, result model, and BootError/SkipTest exceptions."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Callable, List, Optional, Sequence


class BootError(RuntimeError):
    """Raised when the game fails to boot or initialize window.DEMO."""


class SkipTest(Exception):
    """Raised to explicitly skip a test (never used for unimplemented features)."""


@dataclass
class TestSpec:
    id: str
    tier: int
    features: List[str]
    smoke: bool
    name: str
    doc: str
    fn: Callable
    module: str


@dataclass
class TestResult:
    id: str
    tier: int
    features: List[str]
    name: str
    status: str  # PASS | FAIL | ERROR | SKIP
    duration_s: float
    message: str = ""
    traceback: str = ""
    page_errors: List[str] = field(default_factory=list)


_REGISTRY: List[TestSpec] = []
_SEEN_IDS: set[str] = set()


def e2e_test(
    test_id: str,
    tier: int,
    features: Sequence[str],
    *,
    smoke: bool = False,
) -> Callable:
    """Register an opaque-box E2E test function."""

    def decorator(fn: Callable) -> Callable:
        if test_id in _SEEN_IDS:
            raise ValueError(f"Duplicate E2E test id: {test_id}")
        _SEEN_IDS.add(test_id)
        spec = TestSpec(
            id=test_id,
            tier=int(tier),
            features=[f.upper() for f in features],
            smoke=bool(smoke),
            name=fn.__name__,
            doc=(fn.__doc__ or "").strip().splitlines()[0] if fn.__doc__ else fn.__name__,
            fn=fn,
            module=fn.__module__,
        )
        _REGISTRY.append(spec)
        fn.__e2e_spec__ = spec
        return fn

    return decorator


def get_registry() -> List[TestSpec]:
    return list(_REGISTRY)


def filter_tests(
    *,
    tier: Optional[str] = None,
    features: Optional[Sequence[str]] = None,
    smoke: bool = False,
    substring: Optional[str] = None,
) -> List[TestSpec]:
    specs = get_registry()
    if smoke:
        specs = [s for s in specs if s.smoke]
    if tier and tier != "all":
        t_int = int(tier)
        specs = [s for s in specs if s.tier == t_int]
    if features:
        want = {f.strip().upper() for f in features if f.strip()}
        specs = [s for s in specs if want.intersection(s.features)]
    if substring:
        needle = substring.lower()
        specs = [
            s
            for s in specs
            if needle in s.id.lower()
            or needle in s.name.lower()
            or needle in s.doc.lower()
        ]
    return specs
