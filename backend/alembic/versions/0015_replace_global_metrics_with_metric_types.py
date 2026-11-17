"""Replace global metrics with metric types.

Revision ID: 0015
Revises: 0014
Create Date: 2026-11-15

Creates `metric_types`, lets a threshold version belong to a metric or to a
type, and links a metric to a type through `metrics.metric_type_id`, whose
composite foreign key keeps the metric's unit, decimals and direction equal to
the type's.

Each global metric (a `metrics` row with no team) becomes a metric type under
the same identifier, taking its threshold versions with it. Each board that
included it gets a metric of its own linked to that type, and that board's
placement, values, corrections, derivation-source use and problem and task
links move onto it, matched by team. An item linked to a global metric its
board no longer includes loses the link, as it would had the metric been
deleted. A global metric retired in the catalogue
leaves the new metrics retired on their boards. Guards then refuse - and so
roll everything back - when anything still points at a global metric, when
the number of values changed, or when a new metric's name is taken on its
board. Only then are the global rows deleted, `metrics.retired` dropped and
`metrics.team_id` made NOT NULL.

SQL only, never the application's models, so the migration stays correct
when they change. The downgrade refuses while any metric type exists: a
metric linked after the upgrade has no global metric to go back to, and
inventing one would merge teams' values. Back up before upgrading.
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "0015"
down_revision = "0014"
branch_labels = None
depends_on = None

DIRECTIONS = ("higher_is_better", "lower_is_better", "within_band")

#: Every table that names a metric, with how the row's team is found, so a
#: global metric's rows can be moved onto each team's own metric and then
#: checked for any left behind.
_POINTERS = (
    ("metric_values", "metric_id"),
    ("metric_value_corrections", "metric_id"),
    ("metric_derivation_sources", "source_metric_id"),
    ("problems", "metric_id"),
    ("tasks", "metric_id"),
)


def _uuid() -> postgresql.UUID:  # type: ignore[type-arg]
    return postgresql.UUID(as_uuid=True)


def upgrade() -> None:
    _create_schema()
    connection = op.get_bind()
    values_before = connection.scalar(sa.text("SELECT count(*) FROM metric_values"))
    _move_global_metrics()
    _guard(connection, values_before)
    op.execute("DELETE FROM metrics WHERE team_id IS NULL")
    _finish_schema()


def _create_schema() -> None:
    op.create_table(
        "metric_types",
        sa.Column("id", _uuid(), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("unit", sa.String(length=20), nullable=False),
        sa.Column("decimals", sa.SmallInteger(), nullable=False),
        sa.Column(
            "direction",
            sa.Enum(
                *DIRECTIONS,
                name="metric_type_direction",
                native_enum=False,
                create_constraint=True,
                length=20,
            ),
            nullable=False,
        ),
        sa.Column("retired", sa.Boolean(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("btrim(name) <> ''", name="ck_metric_types_name_not_blank"),
        sa.CheckConstraint("decimals BETWEEN 0 AND 6", name="ck_metric_types_decimals"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "id", "unit", "decimals", "direction", name="uq_metric_types_definition"
        ),
    )
    op.create_index(
        "uq_metric_types_name_lower", "metric_types", [sa.text("lower(name)")], unique=True
    )

    op.add_column("metric_thresholds", sa.Column("metric_type_id", _uuid(), nullable=True))
    op.create_foreign_key(
        "metric_thresholds_metric_type_id_fkey",
        "metric_thresholds",
        "metric_types",
        ["metric_type_id"],
        ["id"],
        ondelete="CASCADE",
    )
    op.alter_column("metric_thresholds", "metric_id", existing_type=_uuid(), nullable=True)
    op.create_index(
        "ix_metric_thresholds_type_effective",
        "metric_thresholds",
        ["metric_type_id", "effective_from"],
    )

    op.add_column("metrics", sa.Column("metric_type_id", _uuid(), nullable=True))
    op.create_index("ix_metrics_metric_type_id", "metrics", ["metric_type_id"])


def _move_global_metrics() -> None:
    # Each type keeps its global metric's identifier, so logs and the
    # threshold conversion mapping still name it.
    op.execute(
        "INSERT INTO metric_types (id, name, unit, decimals, direction, retired, created_at)"
        " SELECT id, name, unit, decimals, direction, retired, created_at"
        " FROM metrics WHERE team_id IS NULL"
    )
    op.execute(
        "UPDATE metric_thresholds SET metric_type_id = metric_id, metric_id = NULL"
        " WHERE metric_id IN (SELECT id FROM metric_types)"
    )
    # One new metric per board that includes a global metric.
    op.execute(
        "CREATE TEMPORARY TABLE type_map ON COMMIT DROP AS"
        " SELECT b.team_id, b.metric_id AS global_id, gen_random_uuid() AS new_id"
        " FROM board_metrics b JOIN metric_types t ON t.id = b.metric_id"
    )
    clashes = (
        op.get_bind()
        .execute(
            sa.text(
                "SELECT tm.team_id, g.name FROM type_map tm"
                " JOIN metrics g ON g.id = tm.global_id"
                " JOIN metrics m ON m.team_id = tm.team_id AND lower(m.name) = lower(g.name)"
                " AND m.project_id IS NULL AND m.product_id IS NULL"
            )
        )
        .all()
    )
    if clashes:
        raise RuntimeError(
            "Cannot convert global metrics: a board already has a metric of the same name: "
            + ", ".join(f"{name!r} on team {team}" for team, name in clashes)
        )
    op.execute(
        "INSERT INTO metrics"
        " (id, team_id, name, unit, decimals, direction, retired, created_at, metric_type_id)"
        " SELECT tm.new_id, tm.team_id, g.name, g.unit, g.decimals, g.direction, false,"
        " g.created_at, g.id"
        " FROM type_map tm JOIN metrics g ON g.id = tm.global_id"
    )
    op.execute(
        "UPDATE board_metrics b SET metric_id = tm.new_id, retired = b.retired OR g.retired"
        " FROM type_map tm JOIN metrics g ON g.id = tm.global_id"
        " WHERE b.team_id = tm.team_id AND b.metric_id = tm.global_id"
    )
    for table in ("metric_values", "metric_value_corrections"):
        op.execute(
            f"UPDATE {table} r SET metric_id = tm.new_id"
            " FROM meetings mt, type_map tm"
            " WHERE mt.id = r.meeting_id AND tm.team_id = mt.team_id"
            " AND tm.global_id = r.metric_id"
        )
    op.execute(
        "UPDATE metric_derivation_sources s SET source_metric_id = tm.new_id FROM type_map tm"
        " WHERE tm.team_id = s.source_team_id AND tm.global_id = s.source_metric_id"
    )
    for table in ("problems", "tasks"):
        op.execute(
            f"UPDATE {table} i SET metric_id = tm.new_id FROM type_map tm"
            " WHERE tm.team_id = i.team_id AND tm.global_id = i.metric_id"
        )
        # An item may stay linked to a global metric its board has since
        # removed, as to a deleted metric; it loses the link as it would then.
        op.execute(
            f"UPDATE {table} SET metric_id = NULL WHERE metric_id IN (SELECT id FROM metric_types)"
        )


def _guard(connection: sa.Connection, values_before: int | None) -> None:
    """Raise, and so roll the whole upgrade back, on anything the move left behind."""
    left = []
    for table, column in _POINTERS:
        rows = connection.execute(
            sa.text(f"SELECT {column} FROM {table} WHERE {column} IN (SELECT id FROM metric_types)")
        ).all()
        left += [f"{table}.{column} = {row[0]}" for row in rows]
    if left:
        raise RuntimeError(
            "Cannot convert global metrics: rows still point at a global metric,"
            " probably at a team that does not include it: " + "; ".join(left)
        )
    values_after = connection.scalar(sa.text("SELECT count(*) FROM metric_values"))
    if values_after != values_before:
        raise RuntimeError(
            f"Cannot convert global metrics: {values_before} values before, {values_after} after."
        )


def _finish_schema() -> None:
    op.drop_constraint("ck_metrics_global_only_retired", "metrics", type_="check")
    op.drop_index("uq_metrics_global_name_lower", table_name="metrics")
    op.drop_column("metrics", "retired")
    op.alter_column("metrics", "team_id", existing_type=_uuid(), nullable=False)
    op.drop_constraint("ck_metrics_derivation_own", "metrics", type_="check")
    op.create_check_constraint(
        "ck_metrics_derivation_own",
        "metrics",
        "derivation_kind IS NULL OR (project_id IS NULL AND product_id IS NULL)",
    )
    op.create_check_constraint(
        "ck_metric_thresholds_one_owner",
        "metric_thresholds",
        "num_nonnulls(metric_id, metric_type_id) = 1",
    )
    op.create_foreign_key(
        "fk_metrics_type_definition",
        "metrics",
        "metric_types",
        ["metric_type_id", "unit", "decimals", "direction"],
        ["id", "unit", "decimals", "direction"],
        onupdate="CASCADE",
        ondelete="RESTRICT",
    )


def downgrade() -> None:
    if op.get_bind().scalar(sa.text("SELECT EXISTS (SELECT 1 FROM metric_types)")):
        raise RuntimeError(
            "Cannot downgrade below 0015 while a metric type exists: a metric linked to one"
            " has no global metric to go back to. Restore the backup taken before the upgrade."
        )
    op.drop_constraint("fk_metrics_type_definition", "metrics", type_="foreignkey")
    op.drop_constraint("ck_metric_thresholds_one_owner", "metric_thresholds", type_="check")
    op.drop_constraint("ck_metrics_derivation_own", "metrics", type_="check")
    op.create_check_constraint(
        "ck_metrics_derivation_own",
        "metrics",
        "derivation_kind IS NULL"
        " OR (team_id IS NOT NULL AND project_id IS NULL AND product_id IS NULL)",
    )
    op.alter_column("metrics", "team_id", existing_type=_uuid(), nullable=True)
    op.add_column(
        "metrics",
        sa.Column("retired", sa.Boolean(), server_default=sa.false(), nullable=False),
    )
    op.alter_column("metrics", "retired", existing_type=sa.Boolean(), server_default=None)
    op.create_index(
        "uq_metrics_global_name_lower",
        "metrics",
        [sa.text("lower(name)")],
        unique=True,
        postgresql_where=sa.text("team_id IS NULL"),
    )
    op.create_check_constraint(
        "ck_metrics_global_only_retired", "metrics", "team_id IS NULL OR NOT retired"
    )
    op.drop_index("ix_metrics_metric_type_id", table_name="metrics")
    op.drop_column("metrics", "metric_type_id")

    op.drop_index("ix_metric_thresholds_type_effective", table_name="metric_thresholds")
    op.alter_column("metric_thresholds", "metric_id", existing_type=_uuid(), nullable=False)
    op.drop_constraint(
        "metric_thresholds_metric_type_id_fkey", "metric_thresholds", type_="foreignkey"
    )
    op.drop_column("metric_thresholds", "metric_type_id")

    op.drop_index("uq_metric_types_name_lower", table_name="metric_types")
    op.drop_table("metric_types")
