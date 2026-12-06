# Spec Delta

## ADDED Requirements

### Requirement: The broker settings are read when the page loads

The system SHALL take the identity broker's address, BMAPP's client id and the
scope it asks for from the configuration its web server serves with the page, so
that one built application can be deployed against different brokers. For each of
the three settings the value in that configuration SHALL be used when it is
present and not blank; otherwise the value the application was built with;
otherwise the application's default (client id `bmapp`, scope
`openid email profile offline_access`, and no default address).

The system SHALL NOT take whether development sign-in is offered, or the address
of the API, from that configuration.

#### Scenario: The served configuration is used

- **WHEN** the page loads with a configuration naming an address, a client id and a scope
- **THEN** the sign-in is started against that address with that client id and scope

#### Scenario: The build's setting is used when none is served

- **WHEN** the page loads with no configuration, and the application was built with a broker address
- **THEN** the sign-in is started against the address it was built with

#### Scenario: A served setting overrides the build's

- **WHEN** the page loads with a configuration naming an address and the application was built with a different one
- **THEN** the sign-in is started against the address in the configuration

#### Scenario: A blank served setting counts as absent

- **WHEN** the served configuration holds a blank scope
- **THEN** the scope the application was built with, or else the default, is asked for

#### Scenario: Defaults apply when nothing is set

- **WHEN** the page loads with no configuration and no build-time settings
- **THEN** the client id is `bmapp` and the scope is `openid email profile offline_access`

#### Scenario: Development sign-in cannot be switched on by the configuration

- **WHEN** the served configuration contains an authentication mode of `dev`
- **THEN** it is ignored and the sign-in goes through the broker

### Requirement: A deployment with no broker address says so

The system SHALL, while nobody is signed in and no identity broker address is
configured (outside development sign-in), say in the signed-out panel that
signing in is not configured for this environment, and SHALL NOT offer the
"Sign in" action. Where an address is configured the panel SHALL offer it as
before. The text SHALL be available in both languages.

#### Scenario: No broker address is configured

- **WHEN** the signed-out panel is shown and no broker address is configured
- **THEN** it says that sign-in is not configured for this environment and offers no
  "Sign in" button

#### Scenario: A broker address is configured

- **WHEN** the signed-out panel is shown and a broker address is configured
- **THEN** it offers the "Sign in" button and does not say that sign-in is not configured

#### Scenario: The message is in the active language

- **WHEN** the signed-out panel says that sign-in is not configured while the interface is in Polish
- **THEN** the text is the Polish one
