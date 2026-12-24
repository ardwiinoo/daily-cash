## Purpose

A gentle, privacy-preserving daily reminder to record spending, delivered by Web Push at a time the user chooses, without the server ever learning or sending any financial data.

## ADDED Requirements

### Requirement: Reminder settings belong to the user
The system SHALL keep per-user reminder settings on the server: enabled (default off), a local time `HH:MM` (default 20:00), and the days of the week. Identity SHALL come only from the session cookie. Saving SHALL also store the user's IANA time zone, validated, so the schedule follows the user's local clock. Settings SHALL be readable and writable only by their owner.

#### Scenario: Save settings
- **WHEN** the user turns the reminder on, picks 19:30 and Monday to Friday, and saves
- **THEN** a later read returns enabled, 19:30, those days, and the user's time zone

#### Scenario: Invalid input
- **WHEN** the time is `25:99`, no day is selected, or the time zone is not a real IANA name
- **THEN** the request is rejected and nothing changes

#### Scenario: Other users
- **WHEN** user B reads or writes reminders
- **THEN** B only ever sees and changes B's own settings

### Requirement: Devices subscribe only on a user action
The system SHALL register a device for push only after the user taps "Aktifkan di perangkat ini" and the browser permission is granted. A subscription SHALL be stored per user with its endpoint and keys, at most 10 per user. The endpoint SHALL use `https` and a host on the allow-list of known push services (FCM, Mozilla, Apple, Windows); any other endpoint SHALL be refused. Subscribing again with the same endpoint SHALL update the existing row.

#### Scenario: Subscribe
- **WHEN** a signed-in user subscribes an `https` endpoint on an allowed host
- **THEN** it is stored and the card shows this device as active

#### Scenario: Disallowed endpoint
- **WHEN** the endpoint is `http`, points to an internal address, or is on an unknown host
- **THEN** it is refused and no outbound request is ever made to it

#### Scenario: Device limit
- **WHEN** a user already has 10 subscriptions and adds an 11th
- **THEN** the request is refused with a plain explanation

#### Scenario: Unsubscribe
- **WHEN** the user turns off this device
- **THEN** its subscription is removed on the server and in the browser

### Requirement: One generic reminder per day
The system SHALL send at most one reminder per user per local day, on a selected day, at or after the chosen local time and no later than 2 hours after it (a late tick or restart never sends a stale reminder at night). It SHALL be skipped when the user has any record dated that local day, using only the existing `occurred_on` metadata. The claim SHALL be atomic, so two ticks or two instances never send the same reminder twice.

#### Scenario: Due reminder
- **WHEN** it is 20:00 in the user's zone on a selected day, the reminder is on, and the user has no record dated today
- **THEN** one notification is sent to each of the user's devices and the day is marked as sent

#### Scenario: Already recorded
- **WHEN** the user has a record dated today
- **THEN** no notification is sent and the day is marked as handled

#### Scenario: Sent once
- **WHEN** the scheduler ticks again within the same day, or two ticks run at once
- **THEN** no second notification is sent

#### Scenario: Not a selected day, off, or too late
- **WHEN** today is not a selected day, the reminder is off, or the local time is more than 2 hours past the chosen time
- **THEN** nothing is sent

#### Scenario: Time zone
- **WHEN** two users have the same chosen time and different time zones
- **THEN** each is reminded at their own local time

### Requirement: The notification carries no user data
The notification SHALL contain only fixed, gentle Indonesian text and the app link. The server SHALL NOT include amounts, names, categories, notes, or subscription data in any payload, and SHALL NOT write endpoints, keys, or payloads to logs.

#### Scenario: Payload
- **WHEN** a reminder is sent
- **THEN** the payload is the fixed text and the link `/`, and a captured log contains no endpoint or key

#### Scenario: Tapping it
- **WHEN** the user taps the notification
- **THEN** the app opens (or focuses) at the Catat screen

### Requirement: Dead devices are cleaned up
The system SHALL remove a subscription when the push service answers 404 or 410, record the time of a successful send, and keep the subscription on other failures so that a temporary outage does not lose devices.

#### Scenario: Expired subscription
- **WHEN** the push service answers 410 for an endpoint
- **THEN** that subscription is deleted

#### Scenario: Temporary failure
- **WHEN** the push service answers 503
- **THEN** the subscription is kept

### Requirement: Test button
The system SHALL let a signed-in user send a test notification to their own devices, limited to 5 per hour, and say plainly when it was sent or why it could not be.

#### Scenario: Test
- **WHEN** the user taps "Kirim tes" with at least one device
- **THEN** a notification with the same fixed text is sent to their devices only

#### Scenario: Rate limit
- **WHEN** a sixth test is requested within an hour
- **THEN** it is refused with a gentle message

#### Scenario: No device
- **WHEN** the user has no subscribed device
- **THEN** the card explains that a device must be enabled first

### Requirement: Reminders are optional infrastructure
The system SHALL run normally when VAPID keys are not configured: settings can be viewed, the card says that reminders are not active yet, no scheduler sends anything, and no secret is ever written to the repository, logs, or responses (only the public key is returned to the client).

#### Scenario: Not configured
- **WHEN** the VAPID variables are absent
- **THEN** the app starts, the card shows the "belum aktif" note, and subscribing and testing are unavailable

#### Scenario: Configured
- **WHEN** the VAPID variables are present
- **THEN** the card works and responses contain the public key but never the private key

### Requirement: Push worker does not cache anything
The Service Worker SHALL only handle `push` and `notificationclick`. It SHALL have no fetch handler and SHALL NOT use Cache Storage; pages, RSC payloads, and `/api/*` are never cached. It SHALL be registered only when the user enables reminders on a device.

#### Scenario: No fetch interception
- **WHEN** the worker is installed and the app is used offline
- **THEN** behavior is identical to without the worker (nothing comes from a worker cache)

#### Scenario: Registered on demand
- **WHEN** the user has never enabled a device
- **THEN** no Service Worker is registered

### Requirement: Data removal covers reminders
"Hapus semua data" SHALL delete the user's push subscriptions and reset the reminder to off; deleting the account SHALL remove both.

#### Scenario: Delete all data
- **WHEN** the user confirms "Hapus semua data"
- **THEN** their subscriptions are gone and the reminder is off

### Requirement: Reminder UI is accessible and within budget
The Profil card SHALL be reachable by keyboard, free of axe violations at WCAG A and AA in each state (off, on, not configured, permission denied, test sent), use sheets and toasts instead of browser dialogs, and load lazily so the initial JavaScript of every route stays within the budget.

#### Scenario: Accessibility
- **WHEN** the card is shown in each state
- **THEN** axe reports no violations

#### Scenario: Permission denied
- **WHEN** the user blocks the browser permission
- **THEN** the card explains how to allow it again, without blame
