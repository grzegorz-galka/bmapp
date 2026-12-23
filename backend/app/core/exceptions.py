"""Domain exceptions.

Services raise these; a single handler registered in `app.main` maps them to
HTTP responses, so no router decides a status code for itself.
"""

#: Code reported when a request fails before any domain rule could be applied.
GENERIC_ERROR_CODE = "request.invalid_field"


class DomainError(Exception):
    """Base class for errors that carry a domain meaning.

    `field` names the input responsible, so the API can return the same shape
    of error body for a domain failure as for a schema validation failure.

    `code` names the reason in a form a client can map to its own wording. It
    is part of the published API: clients key their translations on it, so a
    code is never renamed once released.
    """

    status_code = 400
    field: str | None = None
    code: str = GENERIC_ERROR_CODE

    def __init__(self, message: str, field: str | None = None) -> None:
        super().__init__(message)
        self.message = message
        if field is not None:
            self.field = field

    def entries(self) -> list[DomainError]:
        """The errors the response lists: this one, unless it gathers several."""
        return [self]


class UnauthenticatedError(DomainError):
    """Raised when a request carries no token, or none that can be verified.

    Always 401, never 403: the caller has not established who they are, so the
    answer is "authenticate", not "you may not". The code names which of the
    three it was, and the message never says which key, issuer or audience was
    expected - that would tell an attacker what to forge.
    """

    status_code = 401
    code = "auth.token_invalid"

    def __init__(self, message: str = "The access token could not be verified.") -> None:
        super().__init__(message)


class MissingTokenError(UnauthenticatedError):
    """Raised when a request that needs an identity presents no token at all."""

    code = "auth.token_missing"

    def __init__(self) -> None:
        super().__init__("No access token was presented.")


class ExpiredTokenError(UnauthenticatedError):
    """Raised when a token verified but its lifetime has passed."""

    code = "auth.token_expired"

    def __init__(self) -> None:
        super().__init__("The access token has expired.")


class ForbiddenError(DomainError):
    """Raised when an authenticated person may not do what they are asking.

    403 rather than 404: every authenticated person may read everything here,
    so there is nothing to conceal by pretending the team does not exist.
    """

    status_code = 403
    code = "auth.forbidden"

    def __init__(self, message: str = "You are not permitted to perform this action.") -> None:
        super().__init__(message)


class NotAnEmployeeError(ForbiddenError):
    """Raised when a write needs an employee record and the caller has none.

    Authenticating does not record an employee: people are recorded the first
    time they are assigned to a team. Someone on no team can read everything
    and write nothing.
    """

    code = "auth.not_an_employee"

    def __init__(self, email: str) -> None:
        super().__init__(f"{email} is not a member of any team, so may not write.")


class IncorrectDevPasswordError(DomainError):
    """Raised when a development login gives a password that is not the email's current one.

    The current one is the password the person chose or, until they choose
    one, the one derived from the email.

    401 like the token refusals, but not one of them: no token was presented,
    and the field at fault is named. The password is derivable by anyone, so
    saying which part was wrong conceals nothing.
    """

    status_code = 401
    field = "password"
    code = "auth.password_incorrect"

    def __init__(self) -> None:
        super().__init__("The password is not the development password for this email.")


class UnknownEmployeeError(DomainError):
    """Raised when a development login names neither an employee nor an administrator."""

    status_code = 401
    field = "email"
    code = "auth.employee_unknown"

    def __init__(self, email: str) -> None:
        super().__init__(f"{email} is neither a recorded employee nor an administrator.")


class DevPasswordTooShortError(DomainError):
    """Raised when a chosen development password is shorter than the minimum."""

    status_code = 422
    field = "new_password"
    code = "dev_password.too_short"

    def __init__(self, min_length: int) -> None:
        super().__init__(f"The new password must be at least {min_length} characters long.")


class DevPasswordUnchangedError(DomainError):
    """Raised when the chosen development password is the one derived from the email.

    Anyone can derive that one, so keeping it would leave the account as open
    as it was before a password was chosen.
    """

    status_code = 422
    field = "new_password"
    code = "dev_password.unchanged"

    def __init__(self) -> None:
        super().__init__("The new password must differ from the one derived from the email.")


class EmployeeNameTooLongError(DomainError):
    """Raised when a name or surname is longer than can be stored, once trimmed."""

    status_code = 422
    code = "employee_name.too_long"

    def __init__(self, field: str, max_length: int) -> None:
        super().__init__(f"The {field} must be at most {max_length} characters.", field)


class DuplicateTeamNameError(DomainError):
    """Raised when a team name is already in use, ignoring case."""

    status_code = 409
    field = "name"
    code = "team_name.duplicate"

    def __init__(self, name: str) -> None:
        super().__init__(f"A team named {name!r} already exists.")


class TeamNotFoundError(DomainError):
    """Raised when a team identifier matches no team."""

    status_code = 404
    code = "team.not_found"

    def __init__(self, team_id: object) -> None:
        super().__init__(f"No team has the identifier {team_id}.")


class DuplicateMemberError(DomainError):
    """Raised when an employee added to a team already belongs to it."""

    status_code = 409
    field = "email"
    code = "team_member.duplicate"

    def __init__(self, email: str) -> None:
        super().__init__(f"{email} is already a member of this team.")


class MemberNotFoundError(DomainError):
    """Raised when an employee removed from a team does not belong to it."""

    status_code = 404
    code = "team_member.not_found"

    def __init__(self, employee_id: object) -> None:
        super().__init__(f"Employee {employee_id} is not a member of this team.")


class LeaderRemovalError(DomainError):
    """Raised when the team's leader is removed before handing over."""

    status_code = 409
    code = "team_member.is_leader"

    def __init__(self) -> None:
        super().__init__("The team's leader cannot be removed; hand the leadership over first.")


class LeaderNotMemberError(DomainError):
    """Raised when someone outside a team is made its leader."""

    status_code = 409
    field = "employee_id"
    code = "team_leader.not_member"

    def __init__(self, employee_id: object) -> None:
        super().__init__(f"Employee {employee_id} is not a member of this team.")


class TeamDeputyNotMemberError(DomainError):
    """Raised when someone outside a team is appointed its deputy."""

    status_code = 409
    field = "employee_id"
    code = "team_deputy.not_member"

    def __init__(self, employee_id: object) -> None:
        super().__init__(f"Employee {employee_id} is not a member of this team.")


class TeamDeputyIsLeaderError(DomainError):
    """Raised when a team's leader is appointed its deputy."""

    status_code = 409
    field = "employee_id"
    code = "team_deputy.is_leader"

    def __init__(self) -> None:
        super().__init__("The team's leader cannot also be its deputy.")


class MeetingDateTakenError(DomainError):
    """Raised when a team already holds a meeting on the date asked for."""

    status_code = 409
    field = "date"
    code = "meeting_date.taken"

    def __init__(self, date: object) -> None:
        super().__init__(f"This team already holds a meeting on {date}.")


class MeetingNotFoundError(DomainError):
    """Raised when a meeting identifier names no meeting of the team in the path.

    A meeting of another team is "not found" too, so a guessed identifier
    says nothing about which team it belongs to.
    """

    status_code = 404
    code = "meeting.not_found"

    def __init__(self, meeting_id: object) -> None:
        super().__init__(f"This team has no meeting with the identifier {meeting_id}.")


class MeetingHostNotMemberError(DomainError):
    """Raised when someone outside a team is named host of one of its meetings."""

    status_code = 409
    field = "host_employee_id"
    code = "meeting_host.not_member"

    def __init__(self, employee_id: object) -> None:
        super().__init__(f"Employee {employee_id} is not a member of this team.")


class MeetingHasValuesError(DomainError):
    """Raised when a meeting with recorded values is deleted or moved to another date.

    Its values are judged against the thresholds in force on its date, so the
    date is part of what was recorded.
    """

    status_code = 409
    code = "meeting.has_values"

    def __init__(self, meeting_id: object) -> None:
        super().__init__(f"Meeting {meeting_id} has recorded metric values.")


class MeetingHasPulseAnswersError(DomainError):
    """Raised when a meeting with pulse answers is deleted.

    The answers are people's own statements about that week, so they are not
    discarded with the meeting. Moving it is allowed: no answer is judged
    against anything in force on its date.
    """

    status_code = 409
    code = "meeting.has_pulse_answers"

    def __init__(self, meeting_id: object) -> None:
        super().__init__(f"Meeting {meeting_id} has pulse answers.")


class DuplicateMetricNameError(DomainError):
    """Raised when a board already has a metric of that name, ignoring case.

    Reported against `name`, or against whichever field brought the name in.
    """

    status_code = 409
    field = "name"
    code = "metric_name.duplicate"

    def __init__(self, name: str, field: str = "name") -> None:
        super().__init__(f"This board already has a metric named {name!r}.", field)


class MetricOwnerNotMemberError(DomainError):
    """Raised when someone outside a team is named owner of one of its metrics."""

    status_code = 409
    field = "owner_employee_id"
    code = "metric_owner.not_member"

    def __init__(self, employee_id: object) -> None:
        super().__init__(f"Employee {employee_id} is not a member of this team.")


class MetricDirectionImmutableError(DomainError):
    """Raised when a request changes a metric's direction.

    What "better" means is fixed when a metric is added: every threshold
    version and every change between meetings is read through it.
    """

    status_code = 409
    field = "direction"
    code = "metric_direction.immutable"

    def __init__(self) -> None:
        super().__init__("A metric's direction cannot change; add a new metric instead.")


class MetricNotFoundError(DomainError):
    """Raised when a metric identifier names no metric of the team in the path.

    Or, when inheriting, no metric at all; reported against `metric_id` then.
    """

    status_code = 404
    code = "metric.not_found"

    def __init__(self, metric_id: object, field: str | None = None) -> None:
        super().__init__(f"There is no metric with the identifier {metric_id} here.", field)


class MetricInheritedError(DomainError):
    """Raised when a board that only inherits a metric changes it or records its values.

    Every such write is decided on the owning team's board. A rule about the
    metric, not the person - an administrator is refused too - so 409 rather
    than `auth.forbidden`. Reported against the offending field of a change,
    or none.
    """

    status_code = 409
    code = "metric.inherited"

    def __init__(self, metric_id: object, field: str | None = None) -> None:
        super().__init__(
            f"Metric {metric_id} is inherited; it is changed and recorded on its owning "
            "team's board.",
            field,
        )


class MetricInheritedElsewhereError(DomainError):
    """Raised when a metric, project or product is deleted while another board inherits it.

    For a project or product, while another board inherits one of its
    metrics. Retiring, or making the project or product inactive, stays open.
    """

    status_code = 409
    code = "metric.inherited_elsewhere"

    def __init__(self, owner_id: object) -> None:
        super().__init__(
            f"Another team's board inherits a metric of {owner_id}; retire it instead."
        )


class MetricInheritOwnTeamError(DomainError):
    """Raised when a board is asked to inherit a metric of its own team."""

    status_code = 422
    field = "metric_id"
    code = "metric_inherit.own_team"

    def __init__(self, metric_id: object) -> None:
        super().__init__(f"Metric {metric_id} is this board's own; it cannot be inherited.")


class MetricInheritDuplicateError(DomainError):
    """Raised when a board is asked to inherit a metric it already inherits."""

    status_code = 409
    field = "metric_id"
    code = "metric_inherit.duplicate"

    def __init__(self, metric_id: object) -> None:
        super().__init__(f"Metric {metric_id} is on this board already.")


class MetricInheritRetiredError(DomainError):
    """Raised when a board is asked to inherit a metric not active on its owning team's board.

    Retired there, or of an inactive project or product.
    """

    status_code = 409
    field = "metric_id"
    code = "metric_inherit.retired"

    def __init__(self, metric_id: object) -> None:
        super().__init__(f"Metric {metric_id} is retired on its team's board.")


class MetricRetiredError(DomainError):
    """Raised when a value is recorded for a retired metric."""

    status_code = 409
    code = "metric.retired"

    def __init__(self, metric_id: object) -> None:
        super().__init__(f"Metric {metric_id} is retired and accepts no values.")


class MetricHasValuesError(DomainError):
    """Raised when a metric with recorded values is deleted; retire it instead."""

    status_code = 409
    code = "metric.has_values"

    def __init__(self, metric_id: object) -> None:
        super().__init__(f"Metric {metric_id} has recorded values; retire it instead.")


class DuplicateMetricTypeNameError(DomainError):
    """Raised when another metric type has that name, ignoring case."""

    status_code = 409
    field = "name"
    code = "metric_type_name.duplicate"

    def __init__(self, name: str) -> None:
        super().__init__(f"A metric type named {name!r} already exists.")


class MetricTypeNotFoundError(DomainError):
    """Raised when a metric type identifier names no type in the catalogue.

    Reported against `metric_type_id` when a metric is created from it, and
    against no field when the type is the one in the path.
    """

    status_code = 404
    code = "metric_type.not_found"

    def __init__(self, metric_type_id: object, field: str | None = None) -> None:
        super().__init__(f"There is no metric type with the identifier {metric_type_id}.", field)


class MetricTypeRetiredError(DomainError):
    """Raised when a new metric is linked to a retired metric type, or an aggregate set over one."""

    status_code = 409
    code = "metric_type.retired"

    def __init__(self, metric_type_id: object, field: str = "metric_type_id") -> None:
        super().__init__(f"Metric type {metric_type_id} is retired; choose another.", field)


class MetricTypeInUseError(DomainError):
    """Raised when a metric type in use is deleted; retire it instead.

    In use is linked to a metric, or named by an aggregate.
    """

    status_code = 409
    code = "metric_type.in_use"

    def __init__(self, metric_type_id: object) -> None:
        super().__init__(
            f"Metric type {metric_type_id} has metrics linked to it or worked out over it; "
            "retire it instead."
        )


class MetricTypeLinkedError(DomainError):
    """Raised when a linked metric's definition or threshold, its type's, is set through its board.

    A rule about the metric, not the person - an administrator is refused
    too - so 409 rather than `auth.forbidden`. Detaching the metric from its
    type comes first. Reported against the offending field, or none for a
    threshold version.
    """

    status_code = 409
    code = "metric.type_linked"

    def __init__(self, field: str | None = None) -> None:
        super().__init__("This metric follows its metric type; detach it first.", field)


class MetricNotTypeLinkedError(DomainError):
    """Raised when a metric that follows no metric type is detached from one."""

    status_code = 409
    code = "metric.not_type_linked"

    def __init__(self, metric_id: object) -> None:
        super().__init__(f"Metric {metric_id} is linked to no metric type.")


class MetricDomainImmutableError(DomainError):
    """Raised when a request changes whether a metric or type holds a number or a RAG status.

    Every recorded value is read through it, so it is fixed as the direction is.
    """

    status_code = 409
    field = "value_domain"
    code = "metric_domain.immutable"

    def __init__(self) -> None:
        super().__init__("What a metric's values are cannot change; add a new metric instead.")


class MetricRagTypeRequiredError(DomainError):
    """Raised when a RAG metric is added without a metric type."""

    status_code = 409
    field = "metric_type_id"
    code = "metric.rag_type_required"

    def __init__(self) -> None:
        super().__init__("A RAG metric follows a RAG metric type; choose one.")


class MetricRagDetachError(DomainError):
    """Raised when a RAG metric is detached from its type."""

    status_code = 409
    code = "metric.rag_detach"

    def __init__(self, metric_id: object) -> None:
        super().__init__(f"Metric {metric_id} holds a RAG status and keeps its type.")


class MetricTypeRagDefinitionError(DomainError):
    """Raised when a RAG type is given a unit, decimals or a direction."""

    status_code = 409
    code = "metric_type.rag_definition"

    def __init__(self, field: str) -> None:
        super().__init__(f"A RAG status has no {field}.", field)


class MetricTypeMeaningNotRagError(DomainError):
    """Raised when a type that holds a number is given what a colour means."""

    status_code = 409
    code = "metric_type_meaning.not_rag"

    def __init__(self, field: str) -> None:
        super().__init__("Only a RAG type says what its colours mean.", field)


class ThresholdRagTypeError(DomainError):
    """Raised when a threshold version is recorded for a RAG type."""

    status_code = 409
    code = "threshold.rag_type"

    def __init__(self) -> None:
        super().__init__("A RAG status is its own colour and takes no threshold.")


class MetricValueWrongDomainError(DomainError):
    """Raised when a write does not fit the metric's domain.

    A number for a RAG metric, a RAG value for a number, or a RAG metric's
    write that does not say what its RAG value is.
    """

    status_code = 409
    code = "metric_value.wrong_domain"

    def __init__(self, field: str, message: str | None = None) -> None:
        super().__init__(message or f"This metric takes no {field}.", field)


class MetricValueFallbackInvalidError(DomainError):
    """Raised when a write names a fallback its aggregate could not have derived with.

    Not an aggregate's, not an inherited source it finds now, named twice, not
    a meeting of the source's owning team in the ISO week before, or with no
    value to go with it.
    """

    status_code = 422
    code = "metric_value.fallback_invalid"

    def __init__(self, index: int) -> None:
        super().__init__(
            "This is no fallback the metric could have been derived with.", f"fallback[{index}]"
        )


class DuplicateMetricGroupNameError(DomainError):
    """Raised when a board already has a group of that name, ignoring case."""

    status_code = 409
    field = "name"
    code = "metric_group_name.duplicate"

    def __init__(self, name: str) -> None:
        super().__init__(f"This board already has a group named {name!r}.")


class MetricGroupNotFoundError(DomainError):
    """Raised when a group identifier names no group of the board in the path.

    Another board's group alike: a placement stays within its own board.
    Reported against `group_id` when a metric is placed, and against no field
    when the group is the one in the path.
    """

    status_code = 404
    code = "metric_group.not_found"

    def __init__(self, group_id: object, field: str | None = None) -> None:
        super().__init__(f"This board has no group with the identifier {group_id}.", field)


class MetricLayoutStaleError(DomainError):
    """Raised when a layout does not name the board's groups and metrics exactly once.

    The client arranged a board that has changed since it was read; applying
    part of the layout would leave an order nobody chose.
    """

    status_code = 409
    code = "metric_layout.stale"

    def __init__(self) -> None:
        super().__init__("The board's groups or metrics changed since the layout was read.")


class MetricDerivationSourceError(DomainError):
    """Raised when a metric is deleted, or removed from a board, while a derivation reads it.

    The derivation is changed or removed first: a source that vanished would
    leave a derived metric that can never be derived.
    """

    status_code = 409
    code = "metric.derivation_source"

    def __init__(self, metric_id: object) -> None:
        super().__init__(f"Metric {metric_id} is a source of a derivation on this board.")


class DerivationSourceCountError(DomainError):
    """Raised when a derivation has the wrong number of sources for its kind.

    `mean`, `sum` and `weighted_mean` take one or more, `delta` exactly one.
    """

    status_code = 422
    field = "derivation.sources"
    code = "derivation.source_count"

    def __init__(self, kind: object, count: int) -> None:
        super().__init__(f"A derivation of the kind {kind} cannot take {count} sources.")


class DerivationSourceNotFoundError(DomainError):
    """Raised when a source names a metric not placed on the named team's board.

    A team that does not exist alike: either way there is nothing to read.
    """

    status_code = 422
    code = "derivation_source.not_found"

    def __init__(self, index: int, team_id: object, metric_id: object) -> None:
        super().__init__(
            f"Team {team_id}'s board has no metric {metric_id}.", f"derivation.sources[{index}]"
        )


class DerivationSourceSelfError(DomainError):
    """Raised when a derivation names the metric itself on its own board."""

    status_code = 422
    code = "derivation_source.self"

    def __init__(self, index: int) -> None:
        super().__init__("A metric cannot be its own source.", f"derivation.sources[{index}]")


class DerivationSourceDuplicateError(DomainError):
    """Raised, against the second, when a derivation names the same source twice."""

    status_code = 422
    code = "derivation_source.duplicate"

    def __init__(self, index: int) -> None:
        super().__init__(
            "This metric on this team is already a source.", f"derivation.sources[{index}]"
        )


class DerivationSourceRagMetricError(DomainError):
    """Raised when a derivation that computes with numbers names a RAG metric as a source."""

    status_code = 422
    code = "derivation_source.rag_metric"

    def __init__(self, index: int) -> None:
        super().__init__("A RAG metric has no number to read.", f"derivation.sources[{index}]")


class DerivationSourceWeightRequiredError(DomainError):
    """Raised when a source of a weighted mean carries no weight."""

    status_code = 422
    code = "derivation_source.weight_required"

    def __init__(self, index: int) -> None:
        super().__init__(
            "Every source of a weighted mean needs a weight.",
            f"derivation.sources[{index}].weight",
        )


class DerivationSourceWeightInvalidError(DomainError):
    """Raised when a weight is not above 0 or not storable, or is given to another kind.

    A weight on a mean, sum or delta is refused rather than ignored, so the
    client and the server never disagree about what was saved.
    """

    status_code = 422
    code = "derivation_source.weight_invalid"

    def __init__(self, index: int) -> None:
        super().__init__(
            "A weight is a number above 0, under 10^15 with at most 6 decimal places, "
            "and only a weighted mean's sources take one.",
            f"derivation.sources[{index}].weight",
        )


class AggregateWithSourcesError(DomainError):
    """Raised when a derivation carries both an aggregate and named sources."""

    status_code = 422
    field = "derivation.aggregate"
    code = "derivation_aggregate.with_sources"

    def __init__(self) -> None:
        super().__init__("An aggregate finds its sources; it cannot be given beside named ones.")


class AggregateKindError(DomainError):
    """Raised when a kind does not fit the aggregate, its type's value domain, or named sources."""

    status_code = 422
    field = "derivation.kind"
    code = "derivation_aggregate.kind"

    def __init__(self, kind: object) -> None:
        super().__init__(
            f"The kind {kind} does not fit: an aggregate over a number type is a sum or a mean, "
            "and one over a RAG type, and nothing else, a count or percentage of a colour."
        )


class AggregateColourRequiredError(DomainError):
    """Raised when a count or percentage of a colour does not say which colour."""

    status_code = 422
    field = "derivation.aggregate.colour"
    code = "derivation_aggregate.colour_required"

    def __init__(self) -> None:
        super().__init__("A count or percentage of a colour needs the colour.")


class AggregateColourNotAllowedError(DomainError):
    """Raised when an aggregate that computes with numbers is given a colour."""

    status_code = 422
    field = "derivation.aggregate.colour"
    code = "derivation_aggregate.colour_not_allowed"

    def __init__(self) -> None:
        super().__init__("Only a count or percentage of a colour takes one.")


class DerivationNoneError(DomainError):
    """Raised when a value is derived for a metric that has no derivation."""

    status_code = 404
    code = "derivation.none"

    def __init__(self, metric_id: object) -> None:
        super().__init__(f"Metric {metric_id} has no derivation.")


class DerivationSourceMissingError(DomainError):
    """A source has no value in the week: no meeting, none recorded, or retired.

    `source` is a named source's index. An aggregate's is its metric's
    identifier instead: the list is found anew on each read, so an index could
    point a page loaded earlier at another project.
    """

    status_code = 409
    code = "derivation.source_missing"

    def __init__(self, source: object, team_name: str, metric_name: str) -> None:
        super().__init__(
            f"{metric_name!r} of {team_name!r} has no value that week.", f"sources[{source}]"
        )


class DerivationNoSourcesError(DomainError):
    """Raised when an aggregate is derived and finds no metric of its type: not 0, but nothing."""

    status_code = 409
    code = "derivation.no_sources"

    def __init__(self, metric_id: object) -> None:
        super().__init__(f"Metric {metric_id}'s aggregate finds no metric to derive from.")


class DerivationPreviousMissingError(DomainError):
    """A delta's source has no number at its team's previous meeting, or no such meeting."""

    status_code = 409
    code = "derivation.previous_missing"

    def __init__(self, team_name: str, metric_name: str) -> None:
        super().__init__(
            f"{metric_name!r} of {team_name!r} has no number at the previous meeting.",
            "sources[0]",
        )


class DerivationIncompleteError(DomainError):
    """Raised when deriving a value finds pieces missing: one entry for each."""

    status_code = 409
    code = "derivation.source_missing"

    def __init__(self, missing: list[DomainError]) -> None:
        super().__init__("Some of the derivation's numbers are missing.")
        self.missing = missing

    def entries(self) -> list[DomainError]:
        return list(self.missing)


class DerivedValueOutOfRangeError(DomainError):
    """Raised when a derived number does not fit a stored number, as a typed one would not."""

    status_code = 409
    code = "metric_value.out_of_range"

    def __init__(self) -> None:
        super().__init__("The derived number is not under 10^15 with at most 6 decimal places.")


class ThresholdOrderError(DomainError):
    """Raised when a threshold's amber boundary is better than its green one."""

    status_code = 422
    code = "threshold.order_invalid"

    def __init__(self) -> None:
        super().__init__("The amber zone must contain the green zone.")


class ThresholdShapeError(DomainError):
    """Raised when a threshold's boundaries do not fit its metric's direction.

    A malformed request rather than a rule a person can break from the
    interface, so it reports the general code against the offending field.
    """

    status_code = 422

    def __init__(self, field: str, message: str) -> None:
        super().__init__(message, field)


class ThresholdToleranceNegativeError(DomainError):
    """Raised when a tolerance in per cent of a target value is below 0.

    Reported against the tolerance, `green_pct` or `amber_pct`: a negative
    share of the target value would put green on the wrong side of it.
    """

    status_code = 422
    code = "threshold_tolerance.negative"

    def __init__(self, field: str) -> None:
        super().__init__("A tolerance must not be below 0.", field)


class MeetingFrozenError(DomainError):
    """Raised when a value is recorded at a meeting outside the editing window.

    A domain rule rather than a permission refusal: an administrator is let
    through it, but only as a correction with a reason.
    """

    status_code = 409
    code = "metric_value.meeting_frozen"

    def __init__(self, meeting_id: object) -> None:
        super().__init__(f"Meeting {meeting_id} can no longer be edited.")


class CorrectionReasonBlankError(DomainError):
    """Raised when an administrator corrects a frozen value without a reason."""

    status_code = 422
    field = "reason"
    code = "metric_value_reason.blank"

    def __init__(self) -> None:
        super().__init__("A correction to a frozen value needs a reason.")


class PulseAnswerMeetingFrozenError(DomainError):
    """Raised when a pulse answer is recorded at a meeting outside the answering window.

    Unlike a metric value there is no correction past it, an administrator's
    included: an answer is a person's own statement, not organizational data.
    """

    status_code = 409
    code = "pulse_answer.meeting_frozen"

    def __init__(self, meeting_id: object) -> None:
        super().__init__(f"Meeting {meeting_id} no longer takes pulse answers.")


class ItemResponsibleNotMemberError(DomainError):
    """Raised when someone outside a team is made responsible for one of its items.

    Only when the responsible person is set: someone who later leaves the
    team stays responsible for their items until someone changes it.
    """

    status_code = 409
    field = "responsible_employee_id"
    code = "item_responsible.not_member"

    def __init__(self, employee_id: object) -> None:
        super().__init__(f"Employee {employee_id} is not a member of this team.")


class ItemMetricNotOnBoardError(DomainError):
    """Raised when an item is linked to a metric its team's board does not show.

    Only when it is linked: a link stays when the metric is later retired or
    removed from the board.
    """

    status_code = 409
    field = "metric_id"
    code = "item_metric.not_on_board"

    def __init__(self, metric_id: object) -> None:
        super().__init__(f"Metric {metric_id} is not on this team's board.")


class TaskProblemNotFoundError(DomainError):
    """Raised when a task names a problem that is not one of its team's.

    Another team's problem is "not found" too, as a meeting of another team is.
    """

    status_code = 409
    field = "problem_id"
    code = "task_problem.not_found"

    def __init__(self, problem_id: object) -> None:
        super().__init__(f"This team has no problem with the identifier {problem_id}.")


class TaskProblemArchivedError(DomainError):
    """Raised when a task is raised from, or moved to, a problem already closed."""

    status_code = 409
    field = "problem_id"
    code = "task_problem.archived"

    def __init__(self, problem_id: object) -> None:
        super().__init__(f"Problem {problem_id} is closed; raise a task from an active one.")


class ProblemNotFoundError(DomainError):
    """Raised when a problem identifier names no problem of the team in the path."""

    status_code = 404
    code = "problem.not_found"

    def __init__(self, problem_id: object) -> None:
        super().__init__(f"This team has no problem with the identifier {problem_id}.")


class TaskNotFoundError(DomainError):
    """Raised when a task identifier names no task of the team in the path."""

    status_code = 404
    code = "task.not_found"

    def __init__(self, task_id: object) -> None:
        super().__init__(f"This team has no task with the identifier {task_id}.")


class ProblemArchivedError(DomainError):
    """Raised when a closed problem is changed. Archived is the only end state."""

    status_code = 409
    code = "problem.archived"

    def __init__(self, problem_id: object) -> None:
        super().__init__(f"Problem {problem_id} is closed and archived; it cannot change.")


class TaskArchivedError(DomainError):
    """Raised when a closed task is changed. Archived is the only end state."""

    status_code = 409
    code = "task.archived"

    def __init__(self, task_id: object) -> None:
        super().__init__(f"Task {task_id} is closed and archived; it cannot change.")


class DuplicateProjectCodeError(DomainError):
    """Raised when a project code is already in use by any team's project, ignoring case."""

    status_code = 409
    field = "code"
    code = "project_code.duplicate"

    def __init__(self, project_code: str) -> None:
        super().__init__(f"A project with the code {project_code!r} already exists.")


class ProjectDatesOrderError(DomainError):
    """Raised when a change leaves a project ending before it starts.

    A request that gives both dates is refused by its schema; this is for a
    change that moves only one of them past the other.
    """

    status_code = 422
    field = "end_date"
    code = "project_dates.order"

    def __init__(self) -> None:
        super().__init__("A project's end date must not be before its start date.")


class ProjectNotFoundError(DomainError):
    """Raised when a project identifier names no project of the team in the path.

    Another team's project is "not found" too, as another team's meeting is.
    """

    status_code = 404
    field = "project_id"
    code = "project.not_found"

    def __init__(self, project_id: object) -> None:
        super().__init__(f"This team has no project with the identifier {project_id}.")


class ProjectHasValuesError(DomainError):
    """Raised when a project one of whose metrics has a value is deleted; deactivate it."""

    status_code = 409
    code = "project.has_values"

    def __init__(self, project_id: object) -> None:
        super().__init__(f"Project {project_id} has recorded metric values; deactivate it.")


class DuplicateProductNameError(DomainError):
    """Raised when the team already has a product of that name, ignoring case."""

    status_code = 409
    field = "name"
    code = "product_name.duplicate"

    def __init__(self, name: str) -> None:
        super().__init__(f"This team already has a product named {name!r}.")


class ProductNotFoundError(DomainError):
    """Raised when a product identifier names no product of the team in the path."""

    status_code = 404
    field = "product_id"
    code = "product.not_found"

    def __init__(self, product_id: object) -> None:
        super().__init__(f"This team has no product with the identifier {product_id}.")


class ProductHasValuesError(DomainError):
    """Raised when a product one of whose metrics has a value is deleted; deactivate it."""

    status_code = 409
    code = "product.has_values"

    def __init__(self, product_id: object) -> None:
        super().__init__(f"Product {product_id} has recorded metric values; deactivate it.")


class MetricProjectAndProductError(DomainError):
    """Raised when a metric is given both a project and a product; it belongs to one.

    The request schema refuses it first with the same code; this is for a
    caller that bypasses the schema.
    """

    status_code = 422
    field = "project_id"
    code = "metric.project_and_product"

    def __init__(self) -> None:
        super().__init__("A metric belongs to a project or a product, not both.")


class DerivationProjectMetricError(DomainError):
    """Raised when a project's metric is given a derivation. It may be a source instead."""

    status_code = 409
    field = "derivation"
    code = "derivation.project_metric"

    def __init__(self) -> None:
        super().__init__("A project's metric is never derived.")


class DerivationProductMetricError(DomainError):
    """Raised when a product's metric is given a derivation. It may be a source instead."""

    status_code = 409
    field = "derivation"
    code = "derivation.product_metric"

    def __init__(self) -> None:
        super().__init__("A product's metric is never derived.")


class DerivationRagMetricError(DomainError):
    """Raised when a RAG metric is given a derivation."""

    status_code = 409
    field = "derivation"
    code = "derivation.rag_metric"

    def __init__(self) -> None:
        super().__init__("A RAG metric is never derived.")
