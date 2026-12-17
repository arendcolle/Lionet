"""The search methods: which researcher looks for people and which step judges who fits. LIONET_METHOD picks one."""
from types import ModuleType
from typing import NamedTuple

from lionet import check, fitcheck, scout
from lionet.config import Settings


class Method(NamedTuple):
    """researcher is what the scout lane runs; fit is the module whose run(ctx, FitIn) gives the FitOut."""

    researcher: scout.Researcher
    fit: ModuleType


METHODS = {
    "classic": Method(scout.HAIKU, fitcheck),
    "research": Method(scout.STRONG, check),
}


def of(settings: Settings) -> Method:
    """The method the settings name; raises ValueError for an unknown name."""
    if settings.method not in METHODS:
        raise ValueError(f"unknown search method {settings.method!r}, choose one of {', '.join(METHODS)}")
    return METHODS[settings.method]
