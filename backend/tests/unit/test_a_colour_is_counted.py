"""The count and percentage of a colour, as pure rules in `app/services/derivations.py`. No I/O."""

from decimal import Decimal

import pytest

from app.core.metric_enums import Colour, DerivationKind
from app.services.derivations import derive_colour

G, A, R = Colour.GREEN, Colour.AMBER, Colour.RED
COUNT, PERCENTAGE = DerivationKind.COLOUR_COUNT, DerivationKind.COLOUR_PERCENTAGE


@pytest.mark.parametrize(
    ("kind", "statuses", "colour", "expected"),
    [
        (COUNT, [R, G, R], R, "2"),
        (COUNT, [R, G, R], A, "0"),
        (PERCENTAGE, [R, G, A], R, "33.333333"),
        (PERCENTAGE, [R, R, A], R, "66.666667"),
        (PERCENTAGE, [G, A, G, G], G, "75"),
        (PERCENTAGE, [G, G], R, "0"),
        (PERCENTAGE, [A], A, "100"),
        # Half to even at the sixth place, as a mean: 0.1953125 rounds down,
        # 0.5859375 up.
        (PERCENTAGE, [R, *[G] * 511], R, "0.195312"),
        (PERCENTAGE, [R, R, R, *[G] * 509], R, "0.585938"),
    ],
)
def test_each_kind_counts_its_colour(
    kind: DerivationKind, statuses: list[Colour], colour: Colour, expected: str
) -> None:
    assert derive_colour(kind, statuses, colour) == Decimal(expected)
