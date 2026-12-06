# Proposal

## Why

Signing in through a real broker (first seen with Keycloak) fails on return with "Sign-in could not
be completed: the identity broker's response does not match this sign-in".
The backend is never reached.

`buildSettings` (`frontend/src/features/auth/config.ts`) gives the OIDC library
an in-memory store for both of its stores: `userStore` (the tokens) and
`stateStore` (the `state` parameter and the PKCE verifier of a sign-in in
progress). The sign-in is a full page navigation to the broker and back, so the
page's memory is gone when the response arrives. The library finds no stored
state and refuses the response, which `AuthCallbackPage` reports as a mismatch.
The sign-in can never succeed against a real broker.

The in-memory `stateStore` was chosen on the reasoning that the PKCE verifier
is "just as sensitive" as a token, and `tokens.test.ts` pins it. It is not: a
verifier is single-use and worthless without the authorization code, and it
exists only between leaving for the broker and returning.

## What Changes

- **The sign-in's own state survives the trip to the broker.** The `state`
  parameter and the PKCE verifier are kept in the browser's session storage from
  the moment the sign-in starts until its response is read, and are removed then,
  whether the response is accepted or refused.
- **Unchanged:** the access and refresh tokens are kept only in the memory of
  the running page and never in browser storage; a response that does not match
  the sign-in is still refused; no client secret.
- The requirement's text says which values may be kept in storage and for how
  long, instead of leaving it to the test.

## Impact

- Frontend: `src/features/auth/config.ts`, `tokens.test.ts`, a test of the
  callback with a real state store.
- No backend, API or migration change. The frontend image is rebuilt.

## Assumptions

- `oidc-client-ts` removes a stored state when it reads the response for it, and
  discards states older than its stale-state age (15 minutes by default) when a
  new sign-in starts. Task 1.2 checks both against the installed version.
- Session storage is per tab, so a sign-in started in one tab cannot be finished
  in another. Accepted: that is the behaviour wanted from a `state` check.
