# Spec Delta

## ADDED Requirements

### Requirement: A RAG metric is neither derived nor a source

The system SHALL refuse a derivation on a RAG metric, when it is added or later, against `derivation` with `derivation.rag_metric` and HTTP 409. It SHALL refuse a RAG metric as a source of a `mean`, `sum`, `weighted_mean` or `delta` with `derivation_source.rag_metric` against that source. The source picker SHALL NOT offer a RAG metric.

#### Scenario: A derivation on a RAG metric is refused

- **WHEN** a leader gives a RAG metric a `mean` derivation
- **THEN** it is rejected with `derivation.rag_metric` and HTTP 409, and the metric is unchanged

#### Scenario: A derived metric linked to a RAG type is refused

- **WHEN** a leader creates a metric linked to the type "RAG Status" with a `sum` derivation
- **THEN** it is rejected with `derivation.rag_metric`, and no metric is added

#### Scenario: A RAG source is refused

- **WHEN** a `mean` names a number metric and then a RAG metric as its sources
- **THEN** it is rejected with `derivation_source.rag_metric` against the second source

#### Scenario: The picker leaves RAG metrics out

- **WHEN** a leader adds a source and chooses a team whose board has a number metric and a RAG metric
- **THEN** only the number metric is offered
