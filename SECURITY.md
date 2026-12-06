# Security concept

The agreed security concept for BMAPP: how people are authenticated, how the API
trusts a token, the development mode that stands in for the identity broker, and
who may do what. Hostnames, client registrations and other environment details
are deliberately left out; they come from configuration (see `.env.example`).

# Authentication

## Federated identity: two OIDC hops

In a deployed environment BMAPP signs people in through a **federated chain** of
two OpenID Connect / OAuth2 hops:

```
Browser --> BMAPP (SPA) --> corporate identity broker --> ADFS
                            (issues BMAPP's tokens)       (authenticates against Active Directory)
```

BMAPP integrates with the **identity broker only**, never with ADFS directly.
The broker federates the organization's Active Directory through ADFS and issues
the tokens BMAPP consumes. Its issuer is configured as `BMAPP_OIDC_ISSUER` for the
backend and `oidcAuthority` in the served `/config.js` (or `VITE_OIDC_AUTHORITY`
at build time) for the frontend; everything else (endpoints, signing keys) is
read from its `/.well-known/openid-configuration` discovery document.

## Registering BMAPP with the broker

The identity team registers BMAPP as:

1. A **public client** with a `client_id` of its own (`bmapp` by default), with
   **PKCE required**.
2. BMAPP's callback URL as an allowed `redirect_uri`.
3. The scopes `openid email profile` at minimum, plus `offline_access` for silent
   renewal.

**No `client_secret`.** BMAPP's frontend is a single-page application, so it is a
public client: any secret issued to it would ship inside the JavaScript bundle and
would not be a secret. PKCE replaces it. A secret would only come into play if the
token exchange moved to a backend-for-frontend, which is a different design and is
not what is specified here.

The flow is **Authorization Code Flow with PKCE**, the one recommended for SPAs,
rather than the hybrid flow some older applications use.

---

# Frontend Authentication Flow

The React SPA handles authentication directly via **Authorization Code Flow with PKCE**:

1. User clicks "Login" → SPA redirects the browser to the broker's authorization endpoint with a PKCE `code_challenge`
2. User authenticates via the broker → ADFS chain
3. The broker redirects back to the SPA's callback URL with an authorization `code`
4. SPA exchanges the `code` + `code_verifier` for an **access token** and **refresh token**
5. SPA keeps the access and refresh tokens **in memory** only (never in localStorage or sessionStorage — to mitigate XSS risks). The one exception is the sign-in in progress: its `state` parameter and PKCE verifier are kept in the tab's `sessionStorage` from leaving for the broker until the response is read, because the redirect replaces the page and its memory. The library removes them when it reads the response, accepted or refused, and sweeps abandoned ones when the next sign-in starts. Neither is a token: the verifier is single-use and worthless without the authorization code, which the broker sends only to BMAPP's registered callback
6. Every API request includes the `Authorization: Bearer <access_token>` header
7. Before the access token expires, the SPA renews it silently (`offline_access` scope)

---

# Backend Token Validation

The backend acts as a **stateless OAuth2 Resource Server**:

- Validates the JWT access token on every request: signature, issuer, audience and expiry
- Retrieves the broker's signing keys via the JWKS endpoint: the `jwks_uri` of `/.well-known/openid-configuration`, resolved on first use and kept for the process. `BMAPP_OIDC_JWKS_URL` replaces discovery for a broker that serves none. A discovery document or key set that cannot be fetched is the same 401 as a bad signature
- No server-side sessions — authentication state lives entirely in the token
- Rejects requests with missing, expired, or invalid tokens with HTTP 401

---

# User Identity Mapping

- The token's `email` claim, lower-cased and trimmed, is the identity BMAPP keys on; it is matched against the `email` column of `employees`
- A person whose email matches no Employee record is still authenticated and may read (see [Reading is not gated on an Employee record](#reading-is-not-gated-on-an-employee-record)); writing needs a record, and signing in never creates one
- The broker's `given_name` and `family_name` claims fill a recorded Employee's name and surname

---

# Test authentication
For local development and testing, a `dev` mode replaces OIDC with a simple login endpoint:

- **Endpoints:** `POST /api/auth/dev-login` and `POST /api/auth/dev-password`
- **Who:** only an email that belongs to a recorded Employee or an administrator
  from `BMAPP_ADMIN_EMAILS`; anyone else is refused with 401 and
  `auth.employee_unknown`. Signing in never creates an Employee record.
- **First sign-in:** until a person has chosen a password, their password is the
  one derived from the email: the first two characters of each run of letters
  and digits, in order (`adam.walek@example.com` → `adwaexco`). It is **not a
  secret**, and so it issues **no token**: `dev-login` answers it with
  `password_change_required` and a proposed name and surname, and the login
  window asks for a password of the person's own (at least 8 characters, not the
  derived one) together with their name and surname. `dev-password` stores the
  password, and the name and surname on a recorded Employee, in one transaction
  and returns the token.
- **After that:** only the chosen password signs the person in; the derived one
  is refused with `auth.password_incorrect`, as any wrong password is.
- **Storage:** chosen passwords live in `dev_credentials`, keyed by email, so an
  administrator with no Employee record has one too. Only a salted hash is kept,
  made with the standard library's `hashlib.scrypt`; the password itself is never
  stored or logged, and neither is a name.
- **Reset:** there is no screen for a forgotten password. Deleting the person's
  `dev_credentials` row brings the derived password back, and with it the first
  sign-in.
- **Not protection:** a chosen password makes a test account the tester's own,
  not a real person's. It adds no security beyond the mode toggle, and dev mode
  still holds test identities only.
- **Response:** A JWT signed with a key generated per process, so none exists to leak or commit
- **Activation:** environment variable `BMAPP_MODE=dev`
- **Safety:** This endpoint does not exist when the mode is off, the server refuses
  to start when the mode is on and an identity broker is configured, and the two
  modes sign and accept **disjoint algorithms** (`HS256` for dev, `RS256` for
  broker), so a token minted here is refused by a deployed server on its
  algorithm before its key is ever consulted.

The returned JWT has the same structure as a real broker token (contains `email` claim), so the rest of the backend authorization logic works identically.

## The one exception: the Railway demo

Dev mode is not deployed - with **one sanctioned exception**: a public
demonstration instance on [Railway](https://railway.com), run in dev mode
because the corporate identity broker is reachable only from the
internal network and so cannot sign anyone in from a public cloud.

What that instance is, and what it therefore must never become:

- **Anyone with the URL can become the administrator.** The window offers
  `VITE_DEV_EMAIL`, which is in `BMAPP_ADMIN_EMAILS`, and that address's
  derived password is no secret. Treat everything on it as public and writable
  by strangers.
- **The first visitor owns the administrator.** Whoever signs in as the demo
  administrator first chooses its password, and everyone after them is locked
  out of it. The remedy is the reset above: delete that email's row from
  `dev_credentials` (or wipe the database), and the derived password works again.
- **Invented data only.** No real team, employee, metric or board material is
  ever entered into it. It runs on a third-party public cloud, outside the
  on-premise deployment this application is designed for.
- **Disposable.** Its database may be wiped at any time; sessions end whenever
  the API restarts, because the signing key lives only in the process.
- **Isolated.** It never sets `BMAPP_OIDC_ISSUER` (the server would refuse to
  start), shares no database, secret or token with any other environment, and
  a token minted there is refused by any broker-mode server on its algorithm.
- **Deleted when no longer needed** for a demonstration.

The deployment files are `backend/Dockerfile.railway` and
`frontend/Dockerfile.railway`; the README
describes how the services are wired. Every rule above still holds for any
environment other than this one: anything else deployed uses the federated
chain or is not deployed.

---

# Authorization

There are no roles. Authorization is decided by **one global flag and one
relationship**, and the question asked is never "what role is this user?" but
always **"may this user do X to *this team*?"**

```
  is_admin(user)          <- BMAPP_ADMIN_EMAILS      global, from configuration
  membership(user, team)  <- a team_members row      per team, from the database
         |
         +-- the row exists      -> a member of that team
         +-- the row.is_leader   -> the leader of that team
         +-- the row.is_deputy   -> a leader deputy of that team
```

Leadership is a fact about a team, not a property of a person. It is assigned by
an admin when the team is registered, is held by exactly one member at a time
(enforced by a partial unique index on `team_members`), and is independent for
every team. One employee may lead any number of teams. There is therefore nothing
about leaders in configuration, and no role to resolve: `team_members.is_leader`
is the only answer.

A **leader deputy** (*zastępca lidera*) is the same kind of fact: a flag on a
member's row, held by any number of members, never by the leader (a check
constraint on `team_members`). A deputy stands in for the leader on that team
only, and is appointed and revoked by the leader or an admin.

## Who owns what

```
  ADMIN   owns the org chart   -> teams exist, and who leads them
  LEADER  owns their board     -> metrics, min/max, targets, schedule,
                                  who is on their team, and who deputises
  DEPUTY  stands in for it     -> the leader's board and membership work,
                                  but not who deputises
  MEMBER  owns the meeting     -> metric values, problems, tasks,
                                  and their own pulse answer
  ANYONE  reads everything but who answered the pulse check what
```

## Permissions

A valid token grants **read**. Every endpoint below that is not a read also
requires the named relationship to the team concerned. An admin may do anything,
with one exception: a pulse answer is a person's own statement, so only a member
of the team records it, and only their own.

| Action                                      | Endpoint                                        | Who                          |
|---------------------------------------------|-------------------------------------------------|------------------------------|
| Read anything                               | `GET /dashboard`, `GET /teams`, `GET /teams/{id}`     | any valid token              |
| Register a team and name its leader         | `POST /teams`                                   | admin                        |
| Hand over leadership                        | `PUT /teams/{team_id}/leader`                   | admin                        |
| Add a member                                | `POST /teams/{team_id}/members`                 | admin, or that team's leader or a deputy |
| Remove an ordinary member                   | `DELETE /teams/{team_id}/members/{employee_id}` | admin, or that team's leader or a deputy |
| Remove a member who is a deputy             | `DELETE /teams/{team_id}/members/{employee_id}` | admin, or that team's leader |
| Appoint a leader deputy                     | `PUT /teams/{team_id}/deputies/{employee_id}`   | admin, or that team's leader |
| Revoke a leader deputy                      | `DELETE /teams/{team_id}/deputies/{employee_id}` | admin, or that team's leader |
| Configure the board: schedule, metrics, thresholds, groups and layout | `PUT /teams/{team_id}/schedule`, `/teams/{team_id}/metrics…`, `/teams/{team_id}/metric-groups…`, `PUT /teams/{team_id}/metric-layout` | admin, or that team's leader or a deputy |
| Manage projects and products                | `/teams/{team_id}/projects…`, `/teams/{team_id}/products…` | admin, or that team's leader or a deputy |
| Define metric types                         | `/metric-types…`                                | admin                        |
| Open, move, host and delete meetings        | `/teams/{team_id}/meetings…`                    | admin, or a member of that team |
| Record metric values at an open meeting     | `PUT /teams/{team_id}/meetings/{meeting_id}/values/{metric_id}` | admin, or a member of that team |
| Correct a frozen metric value, with a reason | `PUT /teams/{team_id}/meetings/{meeting_id}/values/{metric_id}` | admin                        |
| Raise and change problems and tasks         | `/teams/{team_id}/problems…`, `/teams/{team_id}/tasks…` | admin, or a member of that team |
| Read a meeting's individual pulse answers   | `GET /teams/{team_id}/meetings/{meeting_id}/pulse` | admin, or a member of that team; anyone else gets the aggregates only |
| Answer the pulse check (one's own answer)   | `PUT /teams/{team_id}/meetings/{meeting_id}/pulse/me` | a member of that team - not an admin who is not one |

The split inside membership is deliberate: an admin decides that a team exists and
who runs it, while the routine churn of people joining and leaving a team belongs
to the leader who runs it.

Deputies get the leader's authority except over the circle of authority itself:
who leads stays with admins, and who deputises stays with the leader and admins.
Removing a member is therefore decided by who the *target* is - an ordinary
member by the leader or a deputy, a deputy only by the leader or an admin - so
that "remove, then re-add" is not a deputy's way round the rule.

## Reading is not gated on an Employee record

An authenticated employee who is not yet on any team has no `employees` row,
because employees are recorded the first time they are assigned to a team. Such a
user SHALL still be able to read. Only writing requires an Employee record, and a
write by someone without one is refused.

Gating reads on the Employee record instead would mean that on an empty database
nobody can see anything, and that a new hire is locked out of a board whose whole
purpose is to make the work visible across the organization.

## Configuration

The admin list is the only authorization configuration, and it is an environment
variable like every other setting:

```
BMAPP_ADMIN_EMAILS=admin@example.com,jane.doe@example.com
```

Emails are compared lower-cased and trimmed, the same normalisation employee
emails already use. There is no `authorization.yml`: once leaders are read from
the database, a single list of admins does not justify a file format, a parser and
a decision about whether it is committed.

---

# Open decisions

**The audience value.** Issuer, audience, signature and expiry are all validated,
and a token naming another audience is refused — that is what stops a token issued
to another client of the same broker being replayed here. What is still
open is the *value* to expect, which depends on how IT registers the client:
brokers differ on whether an API's audience is the client id, a named API
resource, or the custom scope. `BMAPP_OIDC_AUDIENCE` sets it, and defaults to the
client id. Settle it by reading an issued token once registration exists.
