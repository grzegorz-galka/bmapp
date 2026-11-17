# Spec Delta

## REMOVED Requirements

### Requirement: Define a global metric

**Reason**: Global metrics are replaced by metric types: a standard definition that a board's own metric follows, instead of one metric shared by many boards.
**Migration**: Defined by "Define a metric type" in `metric-types`. The migration turns every global metric into a metric type.

### Requirement: List the global metrics

**Reason**: Replaced by the catalogue of metric types.
**Migration**: `GET /metric-types`, under "List and read the metric types" in `metric-types`.

### Requirement: Change a global metric

**Reason**: Replaced by changing a metric type. A rename no longer reaches the boards, so it can no longer clash with a board's own metric names.
**Migration**: `PATCH /metric-types/:id`, under "Change a metric type" in `metric-types`.

### Requirement: Retire or delete a global metric

**Reason**: A retired metric type no longer takes metrics off boards. It is only no longer offered for new ones. A type is deletable only while nothing is linked to it.
**Migration**: "Retire or delete a metric type" in `metric-types`. A global metric retired in the catalogue becomes a retired type, and each of its board metrics is retired on its board.

### Requirement: Thresholds of a global metric

**Reason**: Replaced by a metric type's thresholds, which judge every linked metric.
**Migration**: `/metric-types/:id/thresholds`, under "Thresholds of a metric type" in `metric-types`.

### Requirement: Include a global metric in a board

**Reason**: A board no longer places a shared metric. It creates a metric of its own linked to a type.
**Migration**: "Create a metric linked to a type" in `metric-types`. `POST /teams/:id/metrics/inclusions` is removed. Use `POST /teams/:id/metrics` with `metric_type_id`.

### Requirement: A board cannot change a global metric's definition

**Reason**: A linked metric is the board's own. It keeps to its type until it is detached, rather than being read-only for good.
**Migration**: "A linked metric keeps to its type" and "Detach a metric from its type" in `metric-types`. `global_metric.read_only` is replaced by `metric.type_linked`.

### Requirement: Remove a global metric from a board

**Reason**: There is no inclusion to remove. A linked metric is deleted or retired as any board's own metric is.
**Migration**: "Retire or delete a metric" in `metrics`.

### Requirement: The global metrics page

**Reason**: Replaced by the metric types page.
**Migration**: "The metric types page" in `metric-types`, at `/metric-types`. `/global-metrics` redirects there.

### Requirement: A global metric is marked as global

**Reason**: No metric is global any more, and a linked metric carries no mark on the board, by decision. The settings page names its type instead.
**Migration**: "The settings page shows and detaches a linked metric" in `metric-types`.
