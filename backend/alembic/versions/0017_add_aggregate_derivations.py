"""Add aggregates: a derivation over all active projects or products of a team.

Revision ID: 0017
Revises: 0016
Create Date: 2026-12-16

Three columns on `metrics`: what of the team an aggregate covers, the metric
type its sources are linked to, and the colour counted by the two kinds added
to the check constraint `metric_derivation_kind`, `colour_count` and
`colour_percentage`. All null for what exists; no row changes.

The downgrade refuses while an aggregate exists, rather than quietly dropping
what it covers: the older schema has no place for it.
"""

import sqlalchemy as sa

from alembic import op

revision = "0017"
down_revision = "0016"
branch_labels = None
depends_on = None

# Repeated rather than imported: a migration must keep meaning what it meant
# when it was written, whatever the application module later becomes.
KINDS_BEFORE = ("mean", "sum", "weighted_mean", "delta")
KINDS_AFTER = (*KINDS_BEFORE, "colour_count", "colour_percentage")


def _kinds_check(kinds: tuple[str, ...]) -> str:
    listed = ", ".join(f"'{kind}'" for kind in kinds)
    return f"derivation_kind IN ({listed})"


def upgrade() -> None:
    op.drop_constraint("metric_derivation_kind", "metrics", type_="check")
    op.create_check_constraint("metric_derivation_kind", "metrics", _kinds_check(KINDS_AFTER))

    op.add_column("metrics", sa.Column("aggregate_scope", sa.String(20), nullable=True))
    op.create_check_constraint(
        "metric_aggregate_scope", "metrics", "aggregate_scope IN ('projects', 'products')"
    )
    op.add_column("metrics", sa.Column("aggregate_metric_type_id", sa.UUID(), nullable=True))
    op.create_foreign_key(
        "fk_metrics_aggregate_type",
        "metrics",
        "metric_types",
        ["aggregate_metric_type_id"],
        ["id"],
        ondelete="RESTRICT",
    )
    op.create_index("ix_metrics_aggregate_metric_type_id", "metrics", ["aggregate_metric_type_id"])
    op.add_column("metrics", sa.Column("aggregate_colour", sa.String(20), nullable=True))
    op.create_check_constraint(
        "metric_aggregate_colour", "metrics", "aggregate_colour IN ('green', 'amber', 'red')"
    )

    op.create_check_constraint(
        "ck_metrics_aggregate_whole",
        "metrics",
        "num_nonnulls(aggregate_scope, aggregate_metric_type_id) <> 1",
    )
    op.create_check_constraint(
        "ck_metrics_aggregate_kind",
        "metrics",
        "CASE WHEN aggregate_scope IS NULL"
        " THEN coalesce(derivation_kind, '') NOT IN ('colour_count', 'colour_percentage')"
        " ELSE coalesce(derivation_kind, '')"
        " IN ('sum', 'mean', 'colour_count', 'colour_percentage') END",
    )
    op.create_check_constraint(
        "ck_metrics_aggregate_colour",
        "metrics",
        "(aggregate_colour IS NOT NULL)"
        " = (coalesce(derivation_kind, '') IN ('colour_count', 'colour_percentage'))",
    )


def downgrade() -> None:
    aggregates = (
        op.get_bind()
        .execute(sa.text("SELECT count(*) FROM metrics WHERE aggregate_scope IS NOT NULL"))
        .scalar_one()
    )
    if aggregates:
        raise RuntimeError(
            f"{aggregates} metric(s) are worked out over all projects or products, which the "
            "older schema cannot store. Change or remove those derivations before downgrading."
        )
    for check in ("colour", "kind", "whole"):
        op.drop_constraint(f"ck_metrics_aggregate_{check}", "metrics", type_="check")
    op.drop_column("metrics", "aggregate_colour")
    op.drop_column("metrics", "aggregate_metric_type_id")
    op.drop_column("metrics", "aggregate_scope")
    op.drop_constraint("metric_derivation_kind", "metrics", type_="check")
    op.create_check_constraint("metric_derivation_kind", "metrics", _kinds_check(KINDS_BEFORE))
