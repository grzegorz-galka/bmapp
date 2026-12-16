"""Add RAG metrics: a value domain on metrics and metric types, and RAG values.

Revision ID: 0016
Revises: 0015
Create Date: 2026-12-16

Adds `value_domain` to `metrics` and `metric_types`, `number` for everything
that exists, and lets `direction` be null for `rag` alone. A second composite
foreign key keeps a linked metric's domain equal to its type's: the existing
one checks nothing once the direction is null, so a RAG type in use could
otherwise be deleted. Adds what each colour means to `metric_types`, the RAG
value to `metric_values`, and its old and new value to
`metric_value_corrections`. No recorded value changes.

Adds the metric type "RAG Status" unless a type has that name in any letter
case, in which case the catalogue is left alone.

The downgrade refuses while a RAG metric exists, whose values have no place in
the older schema. Otherwise the RAG types go with the columns.
"""

import sqlalchemy as sa

from alembic import op

revision = "0016"
down_revision = "0015"
branch_labels = None
depends_on = None

TABLES = {"metrics": "metric", "metric_types": "metric_type"}
MEANINGS = ("green_meaning", "amber_meaning", "red_meaning")
COLOURS = "('green', 'amber', 'red')"

SHAPE = (
    "(value_domain = 'number' AND direction IS NOT NULL)"
    " OR (value_domain = 'rag' AND direction IS NULL AND unit = '' AND decimals = 0)"
)


def _direction_nullable(nullable: bool) -> None:
    for table in TABLES:
        op.alter_column(table, "direction", existing_type=sa.String(20), nullable=nullable)


def _add_colour(table: str, column: str, check: str) -> None:
    op.add_column(table, sa.Column(column, sa.String(20), nullable=True))
    op.create_check_constraint(check, table, f"{column} IN {COLOURS}")


def upgrade() -> None:
    for table, prefix in TABLES.items():
        op.add_column(
            table,
            sa.Column("value_domain", sa.String(20), server_default="number", nullable=False),
        )
        op.create_check_constraint(
            f"{prefix}_value_domain", table, "value_domain IN ('number', 'rag')"
        )
    _direction_nullable(True)
    for table in TABLES:
        op.create_check_constraint(f"ck_{table}_domain_shape", table, SHAPE)
    op.create_unique_constraint("uq_metric_types_domain", "metric_types", ["id", "value_domain"])
    op.create_foreign_key(
        "fk_metrics_type_domain",
        "metrics",
        "metric_types",
        ["metric_type_id", "value_domain"],
        ["id", "value_domain"],
        ondelete="RESTRICT",
    )
    op.create_check_constraint(
        "ck_metrics_rag_has_type",
        "metrics",
        "value_domain = 'number' OR metric_type_id IS NOT NULL",
    )

    for column in MEANINGS:
        op.add_column("metric_types", sa.Column(column, sa.String(200), nullable=True))
    op.create_check_constraint(
        "ck_metric_types_meanings_rag",
        "metric_types",
        f"value_domain = 'rag' OR num_nonnulls({', '.join(MEANINGS)}) = 0",
    )

    _add_colour("metric_values", "rag", "metric_value_rag")
    op.create_check_constraint(
        "ck_metric_values_one_value", "metric_values", "num_nonnulls(value, rag) <= 1"
    )
    op.create_check_constraint(
        "ck_metric_values_rag_not_by_hand", "metric_values", "rag IS NULL OR manual_status IS NULL"
    )
    op.create_check_constraint(
        "ck_metric_values_rag_has_comment",
        "metric_values",
        "rag IS NULL OR rag = 'green' OR btrim(coalesce(comment, '')) <> ''",
    )
    _add_colour("metric_value_corrections", "old_rag", "metric_value_correction_old_rag")
    _add_colour("metric_value_corrections", "new_rag", "metric_value_correction_new_rag")

    op.execute(
        "INSERT INTO metric_types (id, name, unit, decimals, value_domain, direction, retired)"
        " SELECT gen_random_uuid(), 'RAG Status', '', 0, 'rag', NULL, false"
        " WHERE NOT EXISTS (SELECT 1 FROM metric_types WHERE lower(name) = 'rag status')"
    )


def downgrade() -> None:
    rag = (
        op.get_bind()
        .execute(sa.text("SELECT count(*) FROM metrics WHERE value_domain = 'rag'"))
        .scalar_one()
    )
    if rag:
        raise RuntimeError(
            f"{rag} metric(s) hold a RAG status, which the older schema cannot store. "
            "Delete them, with their values, before downgrading."
        )
    op.execute("DELETE FROM metric_types WHERE value_domain = 'rag'")

    op.drop_column("metric_value_corrections", "new_rag")
    op.drop_column("metric_value_corrections", "old_rag")
    op.drop_constraint("ck_metric_values_rag_has_comment", "metric_values", type_="check")
    op.drop_constraint("ck_metric_values_rag_not_by_hand", "metric_values", type_="check")
    op.drop_constraint("ck_metric_values_one_value", "metric_values", type_="check")
    op.drop_column("metric_values", "rag")
    op.drop_constraint("ck_metric_types_meanings_rag", "metric_types", type_="check")
    for column in MEANINGS:
        op.drop_column("metric_types", column)

    op.drop_constraint("ck_metrics_rag_has_type", "metrics", type_="check")
    op.drop_constraint("fk_metrics_type_domain", "metrics", type_="foreignkey")
    op.drop_constraint("uq_metric_types_domain", "metric_types", type_="unique")
    for table in TABLES:
        op.drop_constraint(f"ck_{table}_domain_shape", table, type_="check")
    _direction_nullable(False)
    for table in TABLES:
        op.drop_column(table, "value_domain")
