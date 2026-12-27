"""The search methods: which researcher looks for people and which step judges who fits. LIONET_METHOD picks one."""
from types import ModuleType
from typing import NamedTuple

from lionet import check, fitcheck, scout
from lionet.config import Settings
from lionet.contracts import LaneName


class Method(NamedTuple):
    """researcher is what the scout lane runs; fit is the module whose run(ctx, FitIn) gives the FitOut; lanes names the
    lanes that run; lookups says whether the deepen passes run; early names the lanes that need only the question, so
    they start before it is parsed and their people are checked while another lane still runs; again names the lane that
    runs once more when the picking lanes found few people."""

    researcher: scout.Researcher
    fit: ModuleType
    lanes: frozenset[str]
    lookups: bool = True
    early: frozenset[str] = frozenset()
    again: LaneName | None = None

    @property
    def whole(self) -> bool:
        """Whether the fit step judges the whole question, which outranks the word matches."""
        return self.fit is check


METHODS = {
    "classic": Method(scout.HAIKU, fitcheck, frozenset({"seeds", "openalex", "web", "web_topic", "scout", "linkedin"})),
    # The check looks up what each person does today, so no lookup pass follows it.
    "research": Method(scout.STRONG, check, frozenset({"seeds", "scout"}), lookups=False),
    "swift": Method(scout.STRONG, check, frozenset({"seeds", "scout", "profiles"}), lookups=False, early=frozenset({"scout", "profiles"}),
                    again="scout"),
}


def of(settings: Settings) -> Method:
    """The method the settings name; raises ValueError for an unknown name."""
    if settings.method not in METHODS:
        raise ValueError(f"unknown search method {settings.method!r}, choose one of {', '.join(METHODS)}")
    return METHODS[settings.method]
