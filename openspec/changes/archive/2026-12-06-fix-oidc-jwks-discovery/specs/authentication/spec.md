# Spec Delta

## MODIFIED Requirements

### Requirement: The API accepts only a token it can verify

The system SHALL verify every access token it is given before acting on it. A
token SHALL be accepted only when its signature verifies against a key the
identity broker publishes, when it was issued by that broker, when it names BMAPP
as its intended audience, and when it has not expired.

The system SHALL find the broker's published keys at the key set address named by
the `jwks_uri` field of the broker's OIDC discovery document
(`{issuer}/.well-known/openid-configuration`). Where `BMAPP_OIDC_JWKS_URL` is
configured, the system SHALL use that address and SHALL NOT request the discovery
document. The address SHALL be resolved when the first token needs verifying, not
at startup, and a failed resolution SHALL NOT be remembered.

A request carrying no token, or a token failing any of those checks, SHALL be
refused with HTTP 401 and SHALL carry a stable code naming the reason:
`auth.token_missing` when no token is presented, `auth.token_expired` when the
token has expired, and `auth.token_invalid` for a signature, issuer or audience
that does not hold, and when the broker's keys cannot be found or fetched. A
refusal SHALL also carry human-readable English text for a developer, which
clients are not expected to display. The system SHALL NOT reveal in the response
which key, issuer, audience or address it expected, nor which step failed.

Verification SHALL NOT require state held between requests: the token is the only
evidence of identity, and no session is stored on the server.

#### Scenario: A valid token is accepted

- **WHEN** a request carries a token signed by the broker's published key, issued by
  that broker, naming BMAPP as its audience, and not expired
- **THEN** the request proceeds as the person the token identifies

#### Scenario: No token is presented

- **WHEN** a request that requires identity carries no token
- **THEN** it is refused with HTTP 401 and the code `auth.token_missing`

#### Scenario: The token has expired

- **WHEN** a request carries a token whose expiry has passed
- **THEN** it is refused with HTTP 401 and the code `auth.token_expired`

#### Scenario: The signature does not verify

- **WHEN** a request carries a token whose signature does not verify against any key
  the broker publishes
- **THEN** it is refused with HTTP 401 and the code `auth.token_invalid`

#### Scenario: The token was minted for another application

- **WHEN** a request carries a token that verifies and has not expired, but names an
  audience other than BMAPP
- **THEN** it is refused with HTTP 401 and the code `auth.token_invalid`

#### Scenario: The token was issued by another broker

- **WHEN** a request carries a token that verifies against a key of a different issuer
- **THEN** it is refused with HTTP 401 and the code `auth.token_invalid`

#### Scenario: The keys are found through discovery

- **WHEN** the broker's discovery document names a `jwks_uri` and a request carries a
  token signed by a key published there
- **THEN** the request proceeds as the person the token identifies

#### Scenario: A configured key set address replaces discovery

- **WHEN** `BMAPP_OIDC_JWKS_URL` is configured and a request carries a token signed by
  a key published there
- **THEN** the request proceeds, and the discovery document was not requested

#### Scenario: The discovery document cannot be fetched

- **WHEN** the broker's discovery document cannot be reached or names no `jwks_uri`
- **THEN** the request is refused with HTTP 401 and the code `auth.token_invalid`,
  and the response does not say that discovery failed

#### Scenario: A failed lookup is retried

- **WHEN** a request is refused because discovery failed, and the broker is reachable
  by the time of the next request
- **THEN** the next request with a valid token proceeds

#### Scenario: The address is resolved once

- **WHEN** two requests with valid tokens follow one another
- **THEN** the discovery document is requested once
