# Tasks

Every scenario in the delta spec maps onto one named test, given in the task
that implements it. Backend unit tests follow the existing convention in
`tests/unit/test_the_api_accepts_only_a_token_it_can_verify.py`: one function
per scenario. The discovery document and key set are served by a local
`http.server` thread in the tests, so no network is needed.

## 1. Setting

- [x] 1.1 Add `oidc_jwks_url: str = ""` to `Settings` (`app/core/config.py`),
  read from `BMAPP_OIDC_JWKS_URL`.
  - Verify: `uv run mypy app`.

## 2. Resolution

- [x] 2.1 In `app/core/security.py`, add `_jwks_uri(settings)` per design
  decisions 1-3 and build `_jwk_client` from it; keep every failure inside
  `_signing_key`'s existing `UnauthenticatedError` wrapper and log the exception
  type at WARNING (decision 4).
  - Tests, in a new `tests/unit/test_the_brokers_keys_are_found.py`:
    `test_the_keys_are_found_through_discovery`,
    `test_a_configured_key_set_address_replaces_discovery`,
    `test_the_discovery_document_cannot_be_fetched`,
    `test_a_failed_lookup_is_retried`, `test_the_address_is_resolved_once`.
  - Verify: `uv run pytest tests/unit`.

## 3. Documentation

- [x] 3.1 Document `BMAPP_OIDC_JWKS_URL` in `.env.example` and the README's
  identity section; align `SECURITY.md` ("Backend Token Validation") and the
  authentication paragraph of `CLAUDE.md`.

## 4. Finish

- [x] 4.1 `uv run ruff check . && uv run ruff format --check . && uv run mypy app`,
  then the full `uv run pytest` with coverage not lower than before.
- [x] 4.2 Against a Keycloak test deployment, with the pod trusting its CA, sign
  in and call `GET /auth/me`.
