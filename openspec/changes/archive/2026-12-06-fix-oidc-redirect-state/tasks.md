# Tasks

Every scenario in the delta spec maps onto one named test, given in the task
that implements it. Frontend tests use `describe('<requirement>')` and
`it('<Scenario>')`. Where an existing test already covers an unchanged scenario
of the MODIFIED requirement, it stays as it is.

## 1. State store

- [x] 1.1 In `buildSettings` (`src/features/auth/config.ts`) set `stateStore` to
  a `WebStorageStateStore` over `window.sessionStorage`, keep `userStore` on
  `InMemoryStorage`, and rewrite the comments: the in-memory store is for tokens;
  the state of a sign-in in progress must survive the redirect (design 1).
- [x] 1.2 Check against the installed `oidc-client-ts` that reading a response
  removes its stored state and that stale states are swept (proposal,
  Assumptions); record the result in the test comment.

## 2. Tests

- [x] 2.1 Rewrite `tokens.test.ts` "is what the user manager is configured to
  use": `userStore` is in memory, `stateStore` is not. Keep the other
  "tokens do not outlive the page" tests.
- [x] 2.2 `describe('a person signs in through the identity broker')`:
  `it('The sign-in survives the trip to the broker')` starts a sign-in against a
  stub authority with one `UserManager`, then completes it with a new one built
  from the same settings (the page was replaced), and expects a signed-in user.
  `it("The sign-in's state is removed once its response is read")` expects
  `sessionStorage` to hold no entry after an accepted response and after a
  refused one, and never an access or refresh token.
  - Verify: `npm run test`.

## 3. Documentation

- [x] 3.1 State the exception in the authentication paragraph of `CLAUDE.md`
  and in `SECURITY.md` where the frontend's token handling is described.

## 4. Finish

- [x] 4.1 `npm run lint && npm run typecheck && npm run test`.
- [x] 4.2 Rebuild the frontend image and sign in through a Keycloak test
  deployment; the console shows no `No matching state found in storage`.
