# Messages from the dashboard

Admins write notifications and newsletters on the **Messages** page of the [dashboard](admin-dashboard.md).

| | Notification | Newsletter |
|---|---|---|
| Sent by | Expo, which passes it to Firebase (Android) or Apple (iPhone) | Ensend |
| Goes to | Phones where notifications are allowed | Verified email addresses |
| Text | Title up to 50 characters, text up to 178 | Subject, headline, introduction and up to 8 stories |

Code: `services/api/internal/messages` (what to send and to whom), `internal/notifications/push` (Expo),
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

## Set up Firebase (Android)

Without this the app works, but Android phones never appear in the dashboard's count.

1. Open the [Firebase console](https://console.firebase.google.com) and create a project. Google Analytics isn't needed.
2. Add an Android app with package name `com.nutriq.app`. For the dev app, add a second one: `com.nutriq.app.dev`.
3. Download `google-services.json` (it lists both apps) to `apps/mobile/google-services.json` and commit it. It is not secret:
   the same values are inside every APK.
4. Firebase → Project settings → Service accounts → **Generate new private key**. This file **is** secret. Never commit or
   share it.
5. [expo.dev](https://expo.dev) → the nutriq project → Credentials → Android → `com.nutriq.app` → **FCM V1 service account
   key** → upload that file. Do the same for `com.nutriq.app.dev`.
6. Build and install a new APK (`make apk`). An over-the-air update can't add Firebase.
7. Sign in on the phone with your admin account, allow notifications, then use **Send me a test** on the Messages page.

The server needs no Firebase key. If "enhanced push security" is on in the Expo account, set `EXPO_PUSH_ACCESS_TOKEN` on it.

**iPhone** needs a paid Apple developer account and a push key, which `eas credentials` creates and stores in Expo.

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
| the Firebase or Apple key is missing or wrong in Expo | Repeat step 5 |
| the Firebase key in Expo belongs to another project | Upload the key of the project that `google-services.json` came from |
| the email service refused it | Check the domain, limit and key in Ensend |

## Not tested yet

Delivery through the real Firebase, Expo and Ensend services. The tests use stand-ins for all three.
