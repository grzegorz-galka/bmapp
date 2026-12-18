"""The fixed vocabularies of metrics: direction, value domain, colour, status and derivation.

Here rather than beside the models or the status rule because both use them,
and the status rule must not import SQLAlchemy - through the models package
it would.
"""

from enum import StrEnum, auto


class Direction(StrEnum):
    """Which way a metric's values get better. Fixed when the metric is added."""

    HIGHER_IS_BETTER = auto()
    LOWER_IS_BETTER = auto()
    WITHIN_BAND = auto()


class ValueDomain(StrEnum):
    """What a metric's values are. Fixed when the metric or its type is added."""

    NUMBER = auto()
    #: Red, amber or green as the value itself, with no unit, direction or threshold.
    RAG = auto()


class Colour(StrEnum):
    """Green, amber or red: set by hand over a number, or a RAG metric's value."""

    GREEN = auto()
    AMBER = auto()
    RED = auto()


class Status(StrEnum):
    """What a value says at its meeting. Computed when read, never stored."""

    GREEN = auto()
    AMBER = auto()
    RED = auto()
    NO_DATA = auto()
    NO_THRESHOLD = auto()


class DerivationKind(StrEnum):
    """How a derived metric's number is worked out from its sources."""

    #: The arithmetic mean of one or more sources.
    MEAN = auto()
    #: The sum of one or more sources.
    SUM = auto()
    #: One or more sources, each with a weight above 0: sum(weight * number) / sum(weights).
    WEIGHTED_MEAN = auto()
    #: Exactly one source: its number minus its number at the team's previous meeting.
    DELTA = auto()
    #: How many of an aggregate's RAG statuses have its colour.
    COLOUR_COUNT = auto()
    #: 100 times that, divided by how many statuses there are.
    COLOUR_PERCENTAGE = auto()


#: The kinds that read RAG statuses rather than numbers. Only an aggregate has one.
COLOUR_KINDS = frozenset({DerivationKind.COLOUR_COUNT, DerivationKind.COLOUR_PERCENTAGE})


class AggregateScope(StrEnum):
    """What of its team's an aggregate covers: every active project, or every active product."""

    PROJECTS = auto()
    PRODUCTS = auto()
