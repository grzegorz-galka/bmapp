"""Add inherited metrics: the fallbacks an aggregate's saved number read.

Revision ID: 0018
Revises: 0017
Create Date: 2026-12-21

A metric inherited onto another team's board is a second row of
`board_metrics`, which needs no column. What is new is
`metric_value_fallbacks`: for an aggregate's recorded number, each inherited
source that was read in the ISO week before, and the meeting it was read at.

The downgrade refuses while any placement is inherited, rather than quietly
handing it to the older code, which would take it for the board's own and let
it be changed and recorded there.
"""

import sqlalchemy as sa

from alembic import op

revision = "0018"
down_revision = "0017"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "metric_value_fallbacks",
        sa.Column("metric_id", sa.UUID(), nullable=False),
        sa.Column("meeting_id", sa.UUID(), nullable=False),
        sa.Column("source_metric_id", sa.UUID(), nullable=False),
        sa.Column("source_meeting_id", sa.UUID(), nullable=False),
        sa.PrimaryKeyConstraint("metric_id", "meeting_id", "source_metric_id"),
        sa.ForeignKeyConstraint(
            ["metric_id", "meeting_id"],
            ["metric_values.metric_id", "metric_values.meeting_id"],
            ondelete="CASCADE",
            name="fk_metric_value_fallbacks_value",
        ),
        sa.ForeignKeyConstraint(
            ["source_metric_id"],
            ["metrics.id"],
            ondelete="CASCADE",
            name="fk_metric_value_fallbacks_source_metric",
        ),
        sa.ForeignKeyConstraint(
            ["source_meeting_id"],
            ["meetings.id"],
            ondelete="CASCADE",
            name="fk_metric_value_fallbacks_source_meeting",
        ),
    )
    op.create_index(
        "ix_metric_value_fallbacks_source_metric_id",
        "metric_value_fallbacks",
        ["source_metric_id"],
    )
    op.create_index(
        "ix_metric_value_fallbacks_source_meeting_id",
        "metric_value_fallbacks",
        ["source_meeting_id"],
    )


def downgrade() -> None:
    inherited = (
        op.get_bind()
        .execute(
            sa.text(
                "SELECT count(*) FROM board_metrics"
                " JOIN metrics ON metrics.id = board_metrics.metric_id"
                " WHERE board_metrics.team_id <> metrics.team_id"
            )
        )
        .scalar_one()
    )
    if inherited:
        raise RuntimeError(
            f"{inherited} metric(s) are inherited onto another team's board, which the older "
            "code would take for that board's own. Stop inheriting them before downgrading."
        )
    op.drop_table("metric_value_fallbacks")
