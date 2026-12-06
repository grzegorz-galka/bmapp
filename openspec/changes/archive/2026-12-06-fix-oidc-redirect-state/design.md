# Design

## Context

- `UserManagerSettings` takes `userStore` and `stateStore` independently, so the
  tokens can stay in memory while the in-progress sign-in state goes elsewhere.
- `signinRedirect()` stores the state, then navigates away. `signinCallback()`
  on `/auth/callback` reads it back, verifies it, exchanges the code and removes
  the entry.
- `tokens.test.ts` asserts that both stores are the in-memory one. That test
  encodes the earlier decision, which the first real broker disproved.

## Goals / Non-Goals

**Goals:** a sign-in completes against a real broker; tokens still never reach
browser storage; the rule is written in the spec, not only in a test.

**Non-Goals:** a backend-for-frontend or a client secret (the security concept
specifies a public client with PKCE); silent renew changes; storing anything
derived from a token.

## Decisions

1. **`stateStore` uses `window.sessionStorage`; `userStore` keeps the in-memory
   store.** `sessionStorage` over `localStorage`: it is per tab and discarded
   with the tab, which is the lifetime a sign-in in progress needs.
   - *Alternative: keep everything in memory and avoid the redirect with a popup
     sign-in.* Rejected: a different flow, popup blockers, and not what the
     requirement describes.
   - *Alternative: a backend-for-frontend with a confidential client.*
     Rejected for this change: it replaces the stateless resource server with
     server sessions (SECURITY.md names it as a different design).
2. **The spec states the exception.** The requirement keeps "access token only
   in memory" and adds that the state parameter and PKCE verifier of a sign-in in
   progress may be kept in session storage until the response is read.
3. **Test the callback with a real store.** The existing tests mock the manager.
   A test builds the settings, starts a sign-in against a stub authority and
   completes it with a new `UserManager` over the same session storage, which is
   what a page reload during the redirect does.

## Risks / Trade-offs

- A script injected into the page can read the stored state and verifier. It
  could equally read the page's memory, and it gains nothing without the
  authorization code, which the broker sends to the page's address once.
- An abandoned sign-in leaves its entry until the library's stale-state sweep.
