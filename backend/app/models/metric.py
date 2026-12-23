"""Persistence models for a board's metrics, their thresholds and their values."""

import datetime
import uuid
from dataclasses import dataclass
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Enum,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Integer,
    Numeric,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base
from app.core.metric_enums import AggregateScope, Colour, DerivationKind, Direction, ValueDomain
from app.models.employee import EMAIL_MAX_LENGTH, Employee, person_display_name
from app.models.project import Product, Project
from app.models.team import Team

METRIC_NAME_MAX_LENGTH = 200
METRIC_UNIT_MAX_LENGTH = 20
METRIC_GROUP_MAX_LENGTH = 200
METRIC_DECIMALS_MAX = 6
#: How long a RAG type's text on what one colour means may be.
COLOUR_MEANING_MAX_LENGTH = 200

#: Exact decimals, 15 integer digits and 6 places: enough for 174122665 and
#: for 0.71, and never a binary float near a boundary.
NUMBER_PRECISION = 21
NUMBER_SCALE = 6


def _person_by_email(column: str) -> Mapped[Employee | None]:
    """The employee a plain email column names, joined into the same statement.

    The column is not a foreign key - an administrator with no employee
    record records and corrects too - so this is a view-only LEFT OUTER JOIN
    on the email, which costs no statement of its own and is None for such
    a person.
    """
    return relationship(
        Employee,
        primaryjoin=f"foreign({column}) == Employee.email",
        viewonly=True,
        lazy="joined",
    )


def _number() -> Numeric[Decimal]:
    return Numeric(NUMBER_PRECISION, NUMBER_SCALE)


#: What each value domain asks of a definition: a number has a direction, and
#: a RAG status has none, nor a unit or decimals.
DOMAIN_SHAPE = (
    "(value_domain = 'number' AND direction IS NOT NULL)"
    " OR (value_domain = 'rag' AND direction IS NULL AND unit = '' AND decimals = 0)"
)


def _enum(
    enum: type[Direction]
    | type[Colour]
    | type[DerivationKind]
    | type[ValueDomain]
    | type[AggregateScope],
    name: str,
) -> Enum:
    """A VARCHAR with a check constraint, storing the enum's lower-case value.

    Not a native PostgreSQL enum: adding a value to one is a migration that
    cannot run inside a transaction.
    """
    return Enum(
        enum,
        name=name,
        native_enum=False,
        create_constraint=True,
        length=20,
        values_callable=lambda members: [member.value for member in members],
    )


class MetricType(Base):
    """A standard definition the organization keeps once, with its threshold history.

    A board's own metric may be linked to one when it is created: it then
    carries the type's unit, decimals and direction, kept equal by
    `fk_metrics_type_definition`, and is judged by the type's threshold
    versions. A type has no team, owner, group, placement or values.
    """

    __tablename__ = "metric_types"
    __table_args__ = (
        Index("uq_metric_types_name_lower", text("lower(name)"), unique=True),
        # The target of the composite foreign key that keeps a linked
        # metric's definition equal to its type's.
        UniqueConstraint("id", "unit", "decimals", "direction", name="uq_metric_types_definition"),
        # And of the one that keeps its value domain equal.
        UniqueConstraint("id", "value_domain", name="uq_metric_types_domain"),
        CheckConstraint(DOMAIN_SHAPE, name="ck_metric_types_domain_shape"),
        # A number's colours are explained by its threshold instead.
        CheckConstraint(
            "value_domain = 'rag' OR num_nonnulls(green_meaning, amber_meaning, red_meaning) = 0",
            name="ck_metric_types_meanings_rag",
        ),
        CheckConstraint("btrim(name) <> ''", name="ck_metric_types_name_not_blank"),
        CheckConstraint(
            f"decimals BETWEEN 0 AND {METRIC_DECIMALS_MAX}", name="ck_metric_types_decimals"
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(METRIC_NAME_MAX_LENGTH), nullable=False)
    unit: Mapped[str] = mapped_column(String(METRIC_UNIT_MAX_LENGTH), nullable=False, default="")
    decimals: Mapped[int] = mapped_column(SmallInteger, nullable=False, default=0)
    value_domain: Mapped[ValueDomain] = mapped_column(
        _enum(ValueDomain, "metric_type_value_domain"),
        nullable=False,
        default=ValueDomain.NUMBER,
        server_default=ValueDomain.NUMBER.value,
    )
    #: None exactly for a RAG type.
    direction: Mapped[Direction | None] = mapped_column(
        _enum(Direction, "metric_type_direction"), nullable=True
    )
    #: What each colour of a RAG type means, as an administrator wrote it, or none.
    green_meaning: Mapped[str | None] = mapped_column(
        String(COLOUR_MEANING_MAX_LENGTH), nullable=True
    )
    amber_meaning: Mapped[str | None] = mapped_column(
        String(COLOUR_MEANING_MAX_LENGTH), nullable=True
    )
    red_meaning: Mapped[str | None] = mapped_column(
        String(COLOUR_MEANING_MAX_LENGTH), nullable=True
    )
    #: A retired type is offered for no new metric; its linked metrics carry on.
    retired: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class Metric(Base):
    """A named thing a team measures: the definition, without where its board shows it.

    Every metric belongs to one team, its owning team, and is placed on that
    team's board, where its group, owner, hiding and retirement live. Other
    boards may inherit it, each through a placement of its own. A metric
    linked to a metric type takes its unit, decimals, direction and threshold
    versions from the type until it is detached.
    """

    __tablename__ = "metrics"
    __table_args__ = (
        # The same pattern as team names: the index decides a duplicate, so
        # two concurrent additions cannot both pass a read-then-write check.
        # A project's or product's metric is unique within it instead, and may
        # repeat a name the board uses.
        Index(
            "uq_metrics_team_name_lower",
            "team_id",
            text("lower(name)"),
            unique=True,
            postgresql_where=text("project_id IS NULL AND product_id IS NULL"),
        ),
        Index(
            "uq_metrics_project_name_lower",
            "project_id",
            text("lower(name)"),
            unique=True,
            postgresql_where=text("project_id IS NOT NULL"),
        ),
        Index(
            "uq_metrics_product_name_lower",
            "product_id",
            text("lower(name)"),
            unique=True,
            postgresql_where=text("product_id IS NOT NULL"),
        ),
        Index("ix_metrics_project_id", "project_id"),
        Index("ix_metrics_product_id", "product_id"),
        # Composite, so the database keeps a metric on a project or product of
        # its own team.
        ForeignKeyConstraint(
            ["project_id", "team_id"],
            ["projects.id", "projects.team_id"],
            ondelete="CASCADE",
            name="fk_metrics_project_team",
        ),
        ForeignKeyConstraint(
            ["product_id", "team_id"],
            ["products.id", "products.team_id"],
            ondelete="CASCADE",
            name="fk_metrics_product_team",
        ),
        CheckConstraint("num_nonnulls(project_id, product_id) <= 1", name="ck_metrics_one_parent"),
        # Composite, so the database keeps a linked metric's definition equal
        # to its type's, and carries a change of the type's unit or decimals
        # to every linked metric in the same statement. Under MATCH SIMPLE an
        # unlinked metric (no type) is not checked. RESTRICT backs the
        # service's refusal to delete a type in use.
        ForeignKeyConstraint(
            ["metric_type_id", "unit", "decimals", "direction"],
            [
                "metric_types.id",
                "metric_types.unit",
                "metric_types.decimals",
                "metric_types.direction",
            ],
            onupdate="CASCADE",
            ondelete="RESTRICT",
            name="fk_metrics_type_definition",
        ),
        # The key above checks nothing for a RAG metric, whose direction is
        # null. This one has no null column once there is a link, so it keeps
        # every linked metric's type from being deleted, and the domains equal.
        ForeignKeyConstraint(
            ["metric_type_id", "value_domain"],
            ["metric_types.id", "metric_types.value_domain"],
            ondelete="RESTRICT",
            name="fk_metrics_type_domain",
        ),
        CheckConstraint(DOMAIN_SHAPE, name="ck_metrics_domain_shape"),
        # Aggregates find RAG metrics by their type, so one is never without.
        CheckConstraint(
            "value_domain = 'number' OR metric_type_id IS NOT NULL", name="ck_metrics_rag_has_type"
        ),
        Index("ix_metrics_metric_type_id", "metric_type_id"),
        CheckConstraint("btrim(name) <> ''", name="ck_metrics_name_not_blank"),
        CheckConstraint(
            f"decimals BETWEEN 0 AND {METRIC_DECIMALS_MAX}", name="ck_metrics_decimals"
        ),
        # A project's or product's metric is never derived, though it may be
        # a source.
        CheckConstraint(
            "derivation_kind IS NULL OR (project_id IS NULL AND product_id IS NULL)",
            name="ck_metrics_derivation_own",
        ),
        CheckConstraint(
            "num_nonnulls(aggregate_scope, aggregate_metric_type_id) <> 1",
            name="ck_metrics_aggregate_whole",
        ),
        # Coalesced, as a check passes when it comes out null.
        CheckConstraint(
            "CASE WHEN aggregate_scope IS NULL"
            " THEN coalesce(derivation_kind, '') NOT IN ('colour_count', 'colour_percentage')"
            " ELSE coalesce(derivation_kind, '')"
            " IN ('sum', 'mean', 'colour_count', 'colour_percentage') END",
            name="ck_metrics_aggregate_kind",
        ),
        CheckConstraint(
            "(aggregate_colour IS NOT NULL)"
            " = (coalesce(derivation_kind, '') IN ('colour_count', 'colour_percentage'))",
            name="ck_metrics_aggregate_colour",
        ),
        Index("ix_metrics_aggregate_metric_type_id", "aggregate_metric_type_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    team_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("teams.id", ondelete="CASCADE"), nullable=False
    )
    #: The project or the product of the team this metric belongs to, or
    #: neither. At most one, and never changed once added.
    project_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    product_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    name: Mapped[str] = mapped_column(String(METRIC_NAME_MAX_LENGTH), nullable=False)
    unit: Mapped[str] = mapped_column(String(METRIC_UNIT_MAX_LENGTH), nullable=False, default="")
    decimals: Mapped[int] = mapped_column(SmallInteger, nullable=False, default=0)
    #: Its type's when it is linked to one; a RAG metric always is.
    value_domain: Mapped[ValueDomain] = mapped_column(
        _enum(ValueDomain, "metric_value_domain"),
        nullable=False,
        default=ValueDomain.NUMBER,
        server_default=ValueDomain.NUMBER.value,
    )
    #: None exactly for a RAG metric.
    direction: Mapped[Direction | None] = mapped_column(
        _enum(Direction, "metric_direction"), nullable=True
    )
    #: The metric type this metric follows, or none. Set only when the metric
    #: is created, and cleared for good when it is detached.
    metric_type_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    #: How the number is worked out, from `derivation_sources` or as an
    #: aggregate, or none: typed in.
    derivation_kind: Mapped[DerivationKind | None] = mapped_column(
        _enum(DerivationKind, "metric_derivation_kind"), nullable=True
    )
    #: Set for an aggregate, which names no sources: they are the metrics of
    #: the type below that belong to the team's active projects or products.
    aggregate_scope: Mapped[AggregateScope | None] = mapped_column(
        _enum(AggregateScope, "metric_aggregate_scope"), nullable=True
    )
    # RESTRICT backs the service's refusal to delete a type an aggregate names.
    aggregate_metric_type_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("metric_types.id", ondelete="RESTRICT", name="fk_metrics_aggregate_type"),
        nullable=True,
    )
    #: The colour an aggregate of a colour kind counts; none for every other kind.
    aggregate_colour: Mapped[Colour | None] = mapped_column(
        _enum(Colour, "metric_aggregate_colour"), nullable=True
    )
    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    #: The owning team, joined so that every read can name it at no statement
    #: of its own. View-only: a metric never changes team.
    team: Mapped[Team] = relationship(viewonly=True, lazy="joined", innerjoin=True)
    # The database removes the placements with the metric; the ORM need not
    # load them first.
    placements: Mapped[list[BoardMetric]] = relationship(
        back_populates="metric", cascade="all, delete-orphan", passive_deletes=True
    )
    # Joined, so labelling a metric and deciding whether its project leaves
    # it retired cost no statement of their own. View-only: a metric's
    # project or product is set by its column and never moves.
    project: Mapped[Project | None] = relationship(
        primaryjoin="foreign(Metric.project_id) == Project.id", viewonly=True, lazy="joined"
    )
    product: Mapped[Product | None] = relationship(
        primaryjoin="foreign(Metric.product_id) == Product.id", viewonly=True, lazy="joined"
    )
    #: Joined, so naming a metric's type costs no statement of its own.
    #: View-only: the link is set by its column.
    metric_type: Mapped[MetricType | None] = relationship(
        primaryjoin="foreign(Metric.metric_type_id) == MetricType.id",
        viewonly=True,
        lazy="joined",
    )
    #: The type an aggregate covers, joined and view-only as `metric_type` is.
    aggregate_metric_type: Mapped[MetricType | None] = relationship(
        primaryjoin="foreign(Metric.aggregate_metric_type_id) == MetricType.id",
        viewonly=True,
        lazy="joined",
    )
    #: The named sources of this metric's derivation, in order. Loaded only when
    #: read; the board and the settings list load them for every metric at once.
    derivation_sources: Mapped[list[MetricDerivationSource]] = relationship(
        foreign_keys="MetricDerivationSource.metric_id",
        order_by="MetricDerivationSource.position",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )

    def attach_aggregate(self, found: AggregateFound) -> None:
        """Keep what this metric's aggregate finds now, for `derivation` to return."""
        self._aggregate_found = found

    @property
    def derivation(self) -> Derivation | None:
        """The derivation as read, or none; its sources are touched only when there is one.

        An aggregate's are found by `load_derivations`, not here. Reading one
        that was never loaded is an error rather than an aggregate with no
        sources - and not an `AttributeError`, which Pydantic would take for
        a metric without a derivation.
        """
        if self.derivation_kind is None:
            return None
        if self.aggregate_scope is not None:
            found: AggregateFound | None = getattr(self, "_aggregate_found", None)
            if found is None:
                raise RuntimeError(f"The aggregate of metric {self.id} was never loaded.")
            assert self.aggregate_metric_type is not None  # set with the scope
            return Derivation(
                self.derivation_kind,
                found.sources,
                Aggregate(
                    self.aggregate_scope,
                    self.aggregate_metric_type,
                    self.aggregate_colour,
                    found.without_metric,
                ),
            )
        return Derivation(
            self.derivation_kind,
            [
                DerivationSourceRef(source.source_team, source.source_metric, source.weight)
                for source in self.derivation_sources
            ],
        )


@dataclass(frozen=True, slots=True)
class DerivationSourceRef:
    """One source of a derivation as read: the team whose board it is on, and the metric."""

    team: Team
    metric: Metric
    #: A weighted mean's weight for this source; none for every other kind.
    weight: Decimal | None


@dataclass(frozen=True, slots=True)
class AggregateGap:
    """An active project or product with no metric of an aggregate's type: one of the two.

    `team` owns it: the aggregate's own, or another whose metric the board inherits.
    """

    project: Project | None
    product: Product | None
    team: Team


@dataclass(frozen=True, slots=True)
class AggregateFound:
    """What an aggregate finds now: its sources, and the projects or products without one."""

    sources: list[DerivationSourceRef]
    without_metric: list[AggregateGap]


@dataclass(frozen=True, slots=True)
class Aggregate:
    """What an aggregate covers, as read, and the gaps in it."""

    scope: AggregateScope
    metric_type: MetricType
    colour: Colour | None
    without_metric: list[AggregateGap]


@dataclass(frozen=True, slots=True)
class Derivation:
    """A metric's derivation as read: its kind and its sources in order, named or found."""

    kind: DerivationKind
    sources: list[DerivationSourceRef]
    #: None when the sources are named.
    aggregate: Aggregate | None = None


class MetricDerivationSource(Base):
    """One source of a board's own metric's derivation: a metric on a named team's board.

    The team is named beside the metric, as the derivation was written.
    Whether the metric is placed on that board is checked by the service when the
    derivation is set; RESTRICT on both keeps a source from vanishing under
    it, behind the service's own refusal.
    """

    __tablename__ = "metric_derivation_sources"
    __table_args__ = (
        UniqueConstraint(
            "metric_id",
            "source_team_id",
            "source_metric_id",
            name="uq_metric_derivation_sources_source",
        ),
        # Whether a metric is a source of anything, asked before it is removed.
        Index("ix_metric_derivation_sources_source", "source_metric_id", "source_team_id"),
        # Behind the service's check: a zero weight would let a weighted mean
        # divide by zero.
        CheckConstraint(
            "weight IS NULL OR weight > 0", name="ck_metric_derivation_sources_weight_positive"
        ),
    )

    #: The derived metric.
    metric_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("metrics.id", ondelete="CASCADE"), primary_key=True
    )
    #: 0..n-1, the order the sources were given in.
    position: Mapped[int] = mapped_column(Integer, primary_key=True)
    source_team_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("teams.id", ondelete="RESTRICT"), nullable=False
    )
    source_metric_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("metrics.id", ondelete="RESTRICT"), nullable=False
    )
    #: Set for a weighted mean's sources only, and then above 0.
    weight: Mapped[Decimal | None] = mapped_column(_number(), nullable=True)

    source_team: Mapped[Team] = relationship(lazy="joined")
    source_metric: Mapped[Metric] = relationship(foreign_keys=[source_metric_id], lazy="joined")


class MetricGroup(Base):
    """A named, ordered section of one board, in which its metrics are placed.

    A board's own. A group may hold no metric.
    """

    __tablename__ = "metric_groups"
    __table_args__ = (
        Index("uq_metric_groups_team_name_lower", "team_id", text("lower(name)"), unique=True),
        CheckConstraint("btrim(name) <> ''", name="ck_metric_groups_name_not_blank"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    team_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("teams.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(METRIC_GROUP_MAX_LENGTH), nullable=False)
    #: 0..n-1 on the board; the order the board shows its groups in.
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class BoardMetric(Base):
    """A metric's placement on one board: where it is shown, who owns it, hiding, retirement.

    Read through the definition, so it answers to the same names a metric
    read model expects: `id` is the metric's, `team_id` the board's, and
    `retired` whether the board shows it at all.
    """

    __tablename__ = "board_metrics"
    __table_args__ = (
        Index("ix_board_metrics_owner_employee_id", "owner_employee_id"),
        Index("ix_board_metrics_group_id", "group_id"),
    )

    team_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("teams.id", ondelete="CASCADE"), primary_key=True
    )
    metric_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("metrics.id", ondelete="CASCADE"), primary_key=True
    )
    #: Within the placement's container: its group, or the board's ungrouped metrics.
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    #: A group of this board, or none. The services keep it on the same board.
    group_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("metric_groups.id", ondelete="SET NULL"), nullable=True
    )
    # RESTRICT, as for hosts: an owner keeps resolving after leaving the team.
    owner_employee_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("employees.id", ondelete="RESTRICT"), nullable=True
    )
    #: Retired on this board. The column is `retired`; the attribute says
    #: where, because `retired` below is the answer a reader wants.
    retired_on_board: Mapped[bool] = mapped_column(
        "retired", Boolean, nullable=False, default=False
    )
    #: Hidden on this board: still active, recorded and counted, but shown
    #: as no tile.
    hidden: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    metric: Mapped[Metric] = relationship(lazy="joined", back_populates="placements")
    owner: Mapped[Employee | None] = relationship(lazy="joined")
    group: Mapped[MetricGroup | None] = relationship(lazy="joined")

    @property
    def id(self) -> uuid.UUID:
        return self.metric_id

    @property
    def team(self) -> Team:
        """The team that owns the metric, which is not the board's when it is inherited."""
        return self.metric.team

    @property
    def name(self) -> str:
        return self.metric.name

    @property
    def unit(self) -> str:
        return self.metric.unit

    @property
    def decimals(self) -> int:
        return self.metric.decimals

    @property
    def value_domain(self) -> ValueDomain:
        return self.metric.value_domain

    @property
    def direction(self) -> Direction | None:
        return self.metric.direction

    @property
    def metric_type(self) -> MetricType | None:
        return self.metric.metric_type

    @property
    def project(self) -> Project | None:
        return self.metric.project

    @property
    def product(self) -> Product | None:
        return self.metric.product

    @property
    def inherited(self) -> bool:
        """Whether this board only inherits the metric from the team that owns it.

        Read from the two teams, never stored, so it cannot disagree with them.
        The Python twin of `app.services.metrics.own_placement()`, negated.
        """
        return self.team_id != self.metric.team_id

    @property
    def retired(self) -> bool:
        """Retired on this board, on its owning team's, or by its inactive project or product.

        A metric of an inactive project or product is retired while it stays
        inactive, without touching `retired_on_board`: reactivating then
        restores what the placement says. An inherited placement is never
        retired on its own board; its owning team's placement decides, read
        only for an inherited one. The Python twin of
        `app.services.metrics.active_placement()`.
        """
        metric = self.metric
        return (
            self.retired_on_board
            or (
                self.inherited
                and any(
                    placement.retired_on_board
                    for placement in metric.placements
                    if placement.team_id == metric.team_id
                )
            )
            or (metric.project is not None and not metric.project.active)
            or (metric.product is not None and not metric.product.active)
        )

    @property
    def derivation(self) -> Derivation | None:
        return self.metric.derivation


class MetricThreshold(Base):
    """One version of what green and amber mean for a metric, from a date on.

    Append-only: a mistake is corrected by a newer version, never an edit, so
    the history of what each past meeting was judged against stays complete.

    A version with a non-zero target value gives a green and an amber
    tolerance in per cent of it, and no boundaries; `bounds_of` turns those
    into boundaries when read. One with the target value 0, or with none (a
    version recorded before target values existed), gives the boundaries
    themselves, which of them set depending on the metric's direction.
    """

    __tablename__ = "metric_thresholds"
    __table_args__ = (
        # A comparison with NULL passes a check, so each of these binds only
        # where both of its sides are present - exactly the ordering wanted.
        CheckConstraint("amber_lo <= green_lo", name="ck_metric_thresholds_lower_order"),
        CheckConstraint("green_lo <= green_hi", name="ck_metric_thresholds_green_order"),
        CheckConstraint("green_hi <= amber_hi", name="ck_metric_thresholds_upper_order"),
        # An amber bound without its green bound, or the reverse, is no zone.
        CheckConstraint(
            "(green_lo IS NULL) = (amber_lo IS NULL)", name="ck_metric_thresholds_lower_pair"
        ),
        CheckConstraint(
            "(green_hi IS NULL) = (amber_hi IS NULL)", name="ck_metric_thresholds_upper_pair"
        ),
        # The mode is implied by the target value, never stored: tolerances
        # exactly when it is set and not 0, and then no boundary at all.
        CheckConstraint(
            "(target_value IS NOT NULL AND target_value <> 0)"
            " = (green_pct IS NOT NULL AND amber_pct IS NOT NULL)",
            name="ck_metric_thresholds_tolerance_shape",
        ),
        CheckConstraint(
            "green_pct IS NULL OR (green_lo IS NULL AND green_hi IS NULL"
            " AND amber_lo IS NULL AND amber_hi IS NULL)",
            name="ck_metric_thresholds_tolerances_or_bounds",
        ),
        CheckConstraint(
            "0 <= green_pct AND green_pct <= amber_pct",
            name="ck_metric_thresholds_tolerance_order",
        ),
        CheckConstraint(
            "green_pct IS NOT NULL OR green_lo IS NOT NULL OR green_hi IS NOT NULL",
            name="ck_metric_thresholds_some_bound",
        ),
        CheckConstraint("btrim(reason) <> ''", name="ck_metric_thresholds_reason_not_blank"),
        Index("ix_metric_thresholds_metric_effective", "metric_id", "effective_from"),
        Index("ix_metric_thresholds_type_effective", "metric_type_id", "effective_from"),
        # A version is a metric's or a metric type's, never both or neither.
        CheckConstraint(
            "num_nonnulls(metric_id, metric_type_id) = 1", name="ck_metric_thresholds_one_owner"
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    #: The metric this version is recorded for, or none when it is a type's.
    metric_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("metrics.id", ondelete="CASCADE"), nullable=True
    )
    #: The metric type this version is recorded for, or none when it is a metric's.
    metric_type_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("metric_types.id", ondelete="CASCADE"), nullable=True
    )
    effective_from: Mapped[datetime.date] = mapped_column(Date, nullable=False)
    #: The number aimed at from `effective_from` on. None only on a version
    #: recorded before target values existed, which is read as its boundaries.
    target_value: Mapped[Decimal | None] = mapped_column(_number(), nullable=True)
    #: Tolerances in per cent of the target value; set exactly when it is not 0.
    green_pct: Mapped[Decimal | None] = mapped_column(_number(), nullable=True)
    amber_pct: Mapped[Decimal | None] = mapped_column(_number(), nullable=True)
    green_lo: Mapped[Decimal | None] = mapped_column(_number(), nullable=True)
    green_hi: Mapped[Decimal | None] = mapped_column(_number(), nullable=True)
    amber_lo: Mapped[Decimal | None] = mapped_column(_number(), nullable=True)
    amber_hi: Mapped[Decimal | None] = mapped_column(_number(), nullable=True)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    recorded_by_email: Mapped[str] = mapped_column(String(EMAIL_MAX_LENGTH), nullable=False)
    recorded_at: Mapped[datetime.datetime] = mapped_column(
        # clock_timestamp rather than now(): two versions recorded in one
        # transaction must still be told apart by when they were recorded.
        DateTime(timezone=True),
        nullable=False,
        server_default=func.clock_timestamp(),
    )

    recorded_by: Mapped[Employee | None] = _person_by_email("MetricThreshold.recorded_by_email")

    @property
    def recorded_by_display_name(self) -> str:
        return _named(self.recorded_by_email, self.recorded_by)

    @property
    def owner_id(self) -> uuid.UUID:
        """The metric or the metric type the version is recorded for."""
        owner = self.metric_id or self.metric_type_id
        assert owner is not None  # ck_metric_thresholds_one_owner
        return owner


class MetricValue(Base):
    """What is recorded for one metric at one meeting, with its comment.

    A number and a colour set by hand, or for a RAG metric the RAG value
    instead. Which of them a metric takes is checked by the service: its
    domain is on another table.
    """

    __tablename__ = "metric_values"
    __table_args__ = (
        CheckConstraint(
            "manual_status IS NULL OR btrim(coalesce(comment, '')) <> ''",
            name="ck_metric_values_manual_status_has_comment",
        ),
        CheckConstraint("num_nonnulls(value, rag) <= 1", name="ck_metric_values_one_value"),
        CheckConstraint(
            "rag IS NULL OR manual_status IS NULL", name="ck_metric_values_rag_not_by_hand"
        ),
        CheckConstraint(
            "rag IS NULL OR rag = 'green' OR btrim(coalesce(comment, '')) <> ''",
            name="ck_metric_values_rag_has_comment",
        ),
        Index("ix_metric_values_meeting_id", "meeting_id"),
    )

    # RESTRICT on both: a recorded value keeps its metric and its meeting.
    metric_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("metrics.id", ondelete="RESTRICT"), primary_key=True
    )
    meeting_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("meetings.id", ondelete="RESTRICT"), primary_key=True
    )
    value: Mapped[Decimal | None] = mapped_column(_number(), nullable=True)
    manual_status: Mapped[Colour | None] = mapped_column(
        _enum(Colour, "metric_value_manual_status"), nullable=True
    )
    #: A RAG metric's value, which is its status too.
    rag: Mapped[Colour | None] = mapped_column(_enum(Colour, "metric_value_rag"), nullable=True)
    comment: Mapped[str | None] = mapped_column(Text, nullable=True)
    recorded_by_email: Mapped[str] = mapped_column(String(EMAIL_MAX_LENGTH), nullable=False)
    recorded_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    recorded_by: Mapped[Employee | None] = _person_by_email("MetricValue.recorded_by_email")

    @property
    def recorded(self) -> bool:
        """Whether the metric has a value here, rather than a comment or a colour alone.

        The Python twin of `app.services.metric_values.has_value()`.
        """
        return self.value is not None or self.rag is not None

    @property
    def recorded_by_display_name(self) -> str:
        return _named(self.recorded_by_email, self.recorded_by)


class MetricValueFallback(Base):
    """A source an aggregate's saved number read in the ISO week before, for lack of one.

    One row per inherited source that fell back, beside the value it belongs
    to and removed with it. Names and dates are resolved when read, by key,
    so a rename never leaves a stale warning. The source's metric or meeting
    may still be deleted, its value cleared first: the warning goes with it,
    since another board's saved number must not stop the owning team.
    """

    __tablename__ = "metric_value_fallbacks"
    __table_args__ = (
        ForeignKeyConstraint(
            ["metric_id", "meeting_id"],
            ["metric_values.metric_id", "metric_values.meeting_id"],
            ondelete="CASCADE",
            name="fk_metric_value_fallbacks_value",
        ),
        Index("ix_metric_value_fallbacks_source_metric_id", "source_metric_id"),
        Index("ix_metric_value_fallbacks_source_meeting_id", "source_meeting_id"),
    )

    #: The aggregate and the meeting its number is recorded at.
    metric_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    meeting_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    #: The inherited source, and its owning team's meeting it was read at.
    source_metric_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey(
            "metrics.id", ondelete="CASCADE", name="fk_metric_value_fallbacks_source_metric"
        ),
        primary_key=True,
    )
    source_meeting_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey(
            "meetings.id", ondelete="CASCADE", name="fk_metric_value_fallbacks_source_meeting"
        ),
        nullable=False,
    )


class MetricValueCorrection(Base):
    """An administrator's change to a value at a frozen meeting. Never edited."""

    __tablename__ = "metric_value_corrections"
    __table_args__ = (
        CheckConstraint("btrim(reason) <> ''", name="ck_metric_value_corrections_reason"),
        Index("ix_metric_value_corrections_metric_id", "metric_id"),
        Index("ix_metric_value_corrections_meeting_id", "meeting_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    metric_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("metrics.id", ondelete="RESTRICT"), nullable=False
    )
    meeting_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("meetings.id", ondelete="RESTRICT"), nullable=False
    )
    old_value: Mapped[Decimal | None] = mapped_column(_number(), nullable=True)
    old_manual_status: Mapped[Colour | None] = mapped_column(
        _enum(Colour, "metric_value_correction_old_status"), nullable=True
    )
    old_rag: Mapped[Colour | None] = mapped_column(
        _enum(Colour, "metric_value_correction_old_rag"), nullable=True
    )
    old_comment: Mapped[str | None] = mapped_column(Text, nullable=True)
    new_value: Mapped[Decimal | None] = mapped_column(_number(), nullable=True)
    new_manual_status: Mapped[Colour | None] = mapped_column(
        _enum(Colour, "metric_value_correction_new_status"), nullable=True
    )
    new_rag: Mapped[Colour | None] = mapped_column(
        _enum(Colour, "metric_value_correction_new_rag"), nullable=True
    )
    new_comment: Mapped[str | None] = mapped_column(Text, nullable=True)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    corrected_by_email: Mapped[str] = mapped_column(String(EMAIL_MAX_LENGTH), nullable=False)
    corrected_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.clock_timestamp()
    )

    corrected_by: Mapped[Employee | None] = _person_by_email(
        "MetricValueCorrection.corrected_by_email"
    )

    @property
    def corrected_by_display_name(self) -> str:
        return _named(self.corrected_by_email, self.corrected_by)


def _named(email: str, employee: Employee | None) -> str:
    """The display name of whoever an email column names, recorded or not."""
    if employee is not None:
        return employee.display_name
    return person_display_name(email, None, None)
