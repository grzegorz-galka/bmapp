# Proposal

## Why

The backend fetches the broker's signing keys from `{issuer}/.well-known/jwks.json`,
a path it assumes (`_jwk_client` in `app/core/security.py`). The path is not
part of the OIDC standard. A broker publishes it where its discovery document
says (`jwks_uri` in `{issuer}/.well-known/openid-configuration`), and Keycloak
publishes it at `{issuer}/protocol/openid-connect/certs`. Against Keycloak the
fetch fails, every token is refused with 401, and nobody can sign in.

`SECURITY.md` already says the keys are "discovered from
`/.well-known/openid-configuration`". The code does not do what the security
concept says. A test deployment with Keycloak as the issuer was the first
environment to notice.

## What Changes

- **The key set address comes from discovery.** The backend reads `jwks_uri`
  from `{issuer}/.well-known/openid-configuration` and fetches the keys from it.
  The address is resolved once per process and reused.
- **`BMAPP_OIDC_JWKS_URL` overrides discovery.** Optional. When set, the backend
  uses it as the key set address and does not request the discovery document.
  For a broker that publishes no discovery document.
- **Unchanged:** RS256 only, the issuer and audience checks, the separation of
  dev and broker mode, and the refusal: a discovery or key fetch that fails
  still ends in HTTP 401 `auth.token_invalid`, and the response says nothing
  about which step failed.
- **Documented** in `.env.example`, `README.md`, `SECURITY.md` and `CLAUDE.md`.

## Impact

- Backend: `app/core/security.py`, `app/core/config.py`; unit tests of token
  verification.
- No migration, no API shape change, no frontend change.
- Deployments: with discovery working, no new configuration is needed. A broker
  without discovery needs `BMAPP_OIDC_JWKS_URL`.

## Assumptions

- A discovery document is fetched over HTTPS from the issuer with the process's
  trust store (where the broker's certificate is signed by a private CA,
`SSL_CERT_FILE` points at that CA).
- The discovery document's own `issuer` field is not compared with the
  configured issuer here: the token's `iss` is still checked against the
  configured issuer, which is the check that matters.
