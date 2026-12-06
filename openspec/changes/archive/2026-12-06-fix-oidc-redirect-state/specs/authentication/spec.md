# Spec Delta

## MODIFIED Requirements

### Requirement: A person signs in through the identity broker

The system SHALL delegate authentication to the organization's identity broker and,
outside development mode, SHALL NOT collect a password of its own. The interface
SHALL start the sign-in by sending the person to the broker, SHALL prove on return
that the response belongs to the request it started, and SHALL exchange the result
for an access token without ever holding a client secret.

The system SHALL keep the access token only in the memory of the running page. It
SHALL NOT write the access token, the refresh token or any value derived from them
to browser storage that survives the page, so that a script injected into the page
cannot read a token out of storage later. The `state` parameter and the PKCE
verifier of a sign-in in progress are not tokens and SHALL be kept in the browser
tab's session storage, so that the sign-in survives the person's trip to the
broker; they SHALL be removed when the broker's response has been read, whether it
is accepted or refused.

While a person is signed in, the system SHALL send the access token with every
request it makes to the API.

#### Scenario: A person signs in

- **WHEN** a signed-out person starts the sign-in and authenticates successfully with
  the broker
- **THEN** they are returned to the page they were sent from, the interface shows them
  as signed in, and requests to the API carry their access token

#### Scenario: A returning response that does not match the request is refused

- **WHEN** the interface receives a sign-in response that does not correspond to the
  sign-in it started
- **THEN** no token is obtained, the person remains signed out, and the failure is
  reported in the active language

#### Scenario: Tokens do not outlive the page

- **WHEN** a person is signed in and the page is reloaded
- **THEN** no access or refresh token is read from browser storage

#### Scenario: The person cancels at the broker

- **WHEN** a person starts the sign-in and abandons or is refused it at the broker
- **THEN** they are returned signed out, told so in the active language, and may start
  the sign-in again

#### Scenario: The sign-in survives the trip to the broker

- **WHEN** a person starts the sign-in, the page is replaced by the broker's and the
  broker returns the person to the callback page with a response to that sign-in
- **THEN** the response is accepted and the person is signed in

#### Scenario: The sign-in's state is removed once its response is read

- **WHEN** the broker's response has been read, accepted or refused
- **THEN** neither the `state` parameter nor the PKCE verifier of that sign-in remains
  in browser storage, and no token was ever written there
