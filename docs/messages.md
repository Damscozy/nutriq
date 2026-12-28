# Messages from the dashboard

Admins write notifications and newsletters on the **Messages** page of the [dashboard](admin-dashboard.md).

| | Notification | Newsletter |
|---|---|---|
| Sent by | Expo, which passes it to Firebase (Android) or Apple (iPhone) | Ensend |
| Goes to | Phones where notifications are allowed | Verified email addresses |
| Text | Title up to 50 characters, text up to 178 | Subject, headline, introduction and up to 8 stories |

Code: `backend/internal/messages` (what to send and to whom), `internal/notifications/push` (Expo),
`internal/notifications/mailer` (Ensend), migration 00018, `apps/admin/src/pages/Messages.tsx`,
`apps/mobile/src/features/messages` (what a person agrees to).

## Who gets what

- **News** goes only to people who said yes. The app asks once on Home, and both choices are under Profile. They start off.
- **Service** notifications go to everyone who allows notifications. Use them only for something people need to know to use
  NutriQ, such as an outage. Apple and Google don't allow news or offers without consent.
- Every newsletter has an unsubscribe link that works without signing in.
- A message can be limited to plans and countries. Suspended, paused and unverified accounts never get one.
- Consent is checked again just before each delivery, so a late "no" still counts.
- Signing out removes the phone. If the phone is offline at that moment, it stays registered until someone else signs in on
  it or the app is removed.

## Firebase

The real app and the dev app have separate Firebase projects, so nothing done in dev can reach real users.

| App | Firebase project | App id (Android and iPhone) | Settings files |
|---|---|---|---|
| NutriQ | `nutriq-diet` | `com.nutriq.app` | `apps/mobile/firebase/prod` |
| NutriQ (Dev) | `nutriq-diet-dev` | `com.nutriq.app.dev` | `apps/mobile/firebase/dev` |

`APP_FLAVOR` picks the folder (`app.config.ts`). The files are not secret: the same values are inside every app. From the
command line, `firebase use prod` and `firebase use dev` switch project (`.firebaserc`).

### Turn on Android notifications

Android notifications are sent directly from the backend through Firebase Cloud Messaging HTTP v1 (without Expo's push service).

1. Firebase → the project from the table → Project settings → Service accounts → **Generate new private key**. This file
   **is** secret. Never commit or share it.
2. Set `FIREBASE_SERVICE_ACCOUNT_JSON` on the server (raw JSON or base64-encoded):
   ```bash
   cd backend/cloudflare && npx wrangler secret put FIREBASE_SERVICE_ACCOUNT_JSON
   ```
   (Optional: set `FIREBASE_PROJECT_ID` if you want to override `project_id` from the JSON.)
3. Build and install a new APK (`make apk`, or `make apk-dev`) so Android registers its native FCM token.
4. Sign in on the phone with your admin account, allow notifications, then use **Send me a test** on the Messages page.

If any legacy iOS `ExponentPushToken[...]` devices exist and "enhanced push security" is on in Expo, set `EXPO_PUSH_ACCESS_TOKEN`.

### iPhone

Notifications go from Expo straight to Apple, not through Firebase. They need a paid Apple developer account and a push key,
which `eas credentials` creates and stores in Expo. The `GoogleService-Info.plist` files are built into the app for Firebase
features added later; nothing uses them yet.

## Set up newsletters (Ensend)

They use the `ENSEND_API_KEY` that account emails use. Send from your own domain, verified in Ensend, before writing to many
people: mail from a shared address often lands in spam. Check the sending limit of your Ensend plan too.

Ensend's API can't set the one-click `List-Unsubscribe` header. Gmail and Yahoo require it from anyone who sends them more
than 5,000 emails a day.

## How sending works

- **Send** writes one row for each phone or email, and a background job works through them. Closing the page changes nothing.
- The live server sleeps after 10 quiet minutes. A message still being sent then continues when it wakes. Keep the Messages
  page open to keep it awake.
- A delivery that gets no answer is tried again, up to 20 times. Newsletters carry a key so that Ensend drops repeats. In
  rare cases, such as a crash in the middle of a request, a notification can arrive twice; the second replaces the first.
- Phones report back after about 15 minutes. A phone without the app is then forgotten.
- "Sent" means that Firebase, Apple or Ensend took it. It doesn't mean that anyone read it.
- **Stop sending** cancels what has not gone out yet.
- Sending and stopping are in the dashboard's Activity list.

| Error on the page | What to do |
|---|---|
| the Firebase or Apple key is missing or wrong in Expo | Repeat steps 1 and 2 for that app |
| the Firebase key in Expo belongs to another project | The keys of the two apps are swapped, or belong to an older project: repeat steps 1 and 2 |
| the email service refused it | Check the domain, limit and key in Ensend |

## Not tested yet

Delivery through the real Firebase, Expo and Ensend services. The tests use stand-ins for all three.
