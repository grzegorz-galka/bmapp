# Design

## Context

- `_jwk_client(issuer)` builds one `PyJWKClient` per issuer, cached with
  `lru_cache`, pointing at `{issuer}/.well-known/jwks.json`. `_signing_key`
  wraps any failure in `UnauthenticatedError`, so a broker that cannot be
  reached already yields the generic 401.
- `PyJWKClient` caches keys and re-fetches when a token names a key id it does
  not have. That behaviour stays.
- Unit tests replace `app.core.security._signing_key`, so they do not reach the
  network. The new logic sits below that seam and needs its own tests.

## Goals / Non-Goals

**Goals:** work against any OIDC provider that publishes a discovery document;
keep an escape hatch for one that does not; change nothing observable on a
failure.

**Non-Goals:** supporting HS256 or other algorithms; validating the discovery
document's `issuer` field; refreshing the discovery document while the process
runs; any change to dev mode.

## Decisions

1. **Resolve `jwks_uri` lazily and cache it per process.** A function
   `_jwks_uri(settings)` returns `settings.oidc_jwks_url` when set, otherwise
   the `jwks_uri` of the discovery document, fetched with `urllib` and a short
   timeout (5 s), and `lru_cache`d by issuer. Lazy, because the backend must
   start while the broker is unreachable; the first request that needs keys
   pays for the lookup.
   - *Alternative: resolve at startup.* Rejected: a broker outage would stop
     the backend from starting and dev mode has no broker at all.
   - *Alternative: just change the path to Keycloak's.* Rejected: breaks the
     brokers that publish elsewhere (Duende IdentityServer:
     `/.well-known/openid-configuration/jwks`).
2. **A failed lookup is not cached.** `lru_cache` caches only returns, not
   exceptions, so an unreachable broker is retried by the next request.
3. **Explicit override wins and skips discovery.** Documented as the setting for
   a broker without discovery.
4. **Same refusal.** Any exception from discovery, parsing or the key fetch is
   caught in `_signing_key` and raised as `UnauthenticatedError`, as today. The
   failure is logged at WARNING with the exception type, never the token.
5. **No new dependency.** `urllib` and `json` from the standard library; `PyJWT`
   already does the rest.

## Risks / Trade-offs

- A discovery document that returns a `jwks_uri` on another host would make the
  backend fetch keys from there. The document comes from the configured issuer
  over TLS, which is the trust the configuration already places in it.
- The first request after a broker outage waits up to the timeout. Accepted.
