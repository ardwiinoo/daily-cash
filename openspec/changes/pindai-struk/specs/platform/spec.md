# Spec Delta

## MODIFIED Requirements

### Requirement: Cross-user isolation with RLS
Every user-owned table (`entries`, `vault`, `reminders`, `push_subscriptions`, `scan_usage_user`) SHALL use `FORCE` RLS with the policy `NULLIF(current_setting('app.user_id', true), '')::uuid`. The application role SHALL NOT be superuser and SHALL NOT have `BYPASSRLS`. Cross-user access SHALL only go through narrow `SECURITY DEFINER` functions.

#### Scenario: User cannot see another user's rows
- **WHEN** a connection sets `app.user_id` to user A and reads `entries`
- **THEN** only A's rows are visible

#### Scenario: No identity
- **WHEN** a connection does not set `app.user_id`, or its value is an empty string
- **THEN** reads on all user tables return zero rows and writes are rejected

#### Scenario: Reused connection
- **WHEN** the same connection serves a transaction for A, then a next transaction that sets no identity
- **THEN** the second transaction sees none of A's rows

#### Scenario: Write on behalf of another user
- **WHEN** a connection with identity A inserts an `entries` row whose `user_id` is B
- **THEN** the insert is rejected

