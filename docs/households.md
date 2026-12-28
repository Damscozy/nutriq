# Households

Phase 11, slice 6. Code: `services/api/internal/households`, migration `00011_households.sql`, mobile
`src/features/households` (`/household`, `/household/food/[id]`).

A household links separate NutriQ accounts, for example a family that cooks together. It does not merge them.

## Principles

- **Profiles are never merged.** Each member keeps their own profile, targets, meal plans, logs and subscription.
  Nothing in this package writes to another member's records.
- **Nothing health related is shared by default.** Members see each other's display name and role only.
- **Sharing is per member and reversible.** A member who turns on "Share my allergies and diet"
  (`share_food_safety`) lets the household see their allergy status, allergies (with severity) and dietary
  restrictions, and lets shared food checks use them. Turning it off takes effect on the next request. Weight,
  goals, conditions, meals and logs are never shared.
- **Only the member controls their own sharing.** Owners cannot turn it on for someone else.

## Roles

| Role | Can do |
| --- | --- |
| Owner | Everything: rename, invite adults or members, change roles, hand over ownership, remove members, delete |
| Adult | Invite members, cancel invites |
| Member | View the household, manage their own sharing and display name, leave |

There is exactly one owner (a partial unique index). An owner with other members must hand over before leaving.
If an owner's account is deleted, a database trigger makes the longest-standing adult (or, if none, member) the owner;
a household left with nobody is deleted.

## Invites

- Codes are 10 characters from an alphabet without look-alike characters (`ABCDE-FGHJK`), generated with
  `crypto/rand`. Case, spaces and dashes are ignored on entry.
- Only a SHA-256 hash is stored. The code is shown once, in the create response.
- A code stops working when the person who made it leaves, is removed or becomes a member.
- One use, valid for 7 days, at most 10 open invites and 8 members per household.
- `POST /households/join` is limited to 10 attempts an hour per user against guessing.
- Joining shares nothing: sharing starts off.

## Shared food check

`GET /households/me/foods/{id}/check` runs the same eligibility rules as the rest of the app
(`internal/eligibility`) for the caller and for each member who shares. Members who do not share are listed as
`not_shared` and are never evaluated, and the app tells the cook to ask them before serving. `conflict` is true when
any evaluated member gets anything other than `eligible`; missing data is never treated as safe.

The app shows "Check this for my household" on a food's detail screen when the user is in a household.

## Privacy and data

- Every query is scoped to the caller's membership. Someone outside a household gets `404` for all of its routes.
- `household_events` records membership changes (created, joined, left, removed, role and sharing changes) with no
  health details.
- The account export includes the caller's own membership (household name, role, display name, sharing). It does
  not include other members' data.
- Deleting an account removes its membership (cascade) and, through the trigger, keeps the household consistent.

## Not built yet

- Shared meal plans and shared grocery lists (grocery does not exist yet).
- Household-level notifications.
- Managed child profiles without their own account.
