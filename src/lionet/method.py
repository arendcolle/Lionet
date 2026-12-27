"""The search methods: which researcher looks for people and which step judges who fits. LIONET_METHOD picks one."""
from types import ModuleType
from typing import NamedTuple

from lionet import check, fitcheck, scout
from lionet.config import Settings


class Method(NamedTuple):
    """researcher is what the scout lane runs; fit is the module whose run(ctx, FitIn) gives the FitOut; lanes names the
    lanes that run, None for all; lookups says whether the deepen passes run."""

    researcher: scout.Researcher
    fit: ModuleType
    lanes: frozenset[str] | None = None
    lookups: bool = True


METHODS = {
    "classic": Method(scout.HAIKU, fitcheck),
    # The check looks up what each person does today, so no lookup pass follows it.
    "research": Method(scout.STRONG, check, frozenset({"seeds", "scout"}), lookups=False),
}


def of(settings: Settings) -> Method:
    """The method the settings name; raises ValueError for an unknown name."""
    if settings.method not in METHODS:
        raise ValueError(f"unknown search method {settings.method!r}, choose one of {', '.join(METHODS)}")
    return METHODS[settings.method]
