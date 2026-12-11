# User feedback

Phase 11, slice 4. Backend `services/api/internal/feedback` (migration 00009); app `apps/mobile/src/features/feedback`.

## What users can send
| Kind | Needs | Where in the app |
|---|---|---|
| `rating` | 1–5 stars, optional comment | Profile → Send feedback |
| `issue` | area + description | Profile → Send feedback |
| `feature_request` | area + description | Profile → Send feedback |
| `comment` | description | Profile → Send feedback |
| `food_correction` | food, field, suggested value and/or description, optional source | Food detail → "Something wrong with this food?" |

Platform and app version are added automatically. No device identifiers. Limits: 30 requests an hour and 20
submissions a day per user. Users see their own feedback and its status, including the team's resolution note.

## Screenshots
`POST /feedback/{id}/attachments` accepts PNG or JPEG (≤ 3 MB, ≤ 4096×4096, max 3), only while the feedback is
`new`. The server decodes and re-encodes every image, which removes metadata such as EXIF location and rejects files
that only claim to be images. Images are stored in Postgres (`feedback_attachments`) and served only to staff with
`Cache-Control: no-store`. **The app does not offer a screenshot picker yet**: it needs `expo-image-picker`, a native
module that requires a new native build. The API is ready for it.

## Food corrections and the review process
A correction is a report, never a data change. It lands in the inbox with `kind = food_correction` and the food. The
nutrition data team checks it against a reliable source (label, composition database, reviewed recipe) and, if it
holds, edits the food through the existing admin catalogue endpoints. Those changes are audited and carry their
own source and verification status (ADR-007). Then they resolve the report with a note the user can read. User-
submitted values are **never** published automatically, and user text is never treated as a data source.

## Admin inbox
Role `admin` or `nutrition_data_manager` (checked in the database):
- `GET /admin/feedback` with `status`, `kind`, `food_id`, cursor `before`.
- `GET /admin/feedback/summary`: counts by kind and status, average rating over 90 days.
- `GET|PATCH /admin/feedback/{id}`: triage status (`new → in_review → resolved | dismissed`), priority, resolution
  note. Every change is recorded in `feedback_events` with the actor.
- `GET /admin/feedback/{id}/attachments/{aid}`: screenshot bytes.

## Privacy
Feedback is linked to the account so the team can reply in the app; it is deleted with the account. The form asks
users not to include health details they don't want the team to read. Feedback text is never logged.
