# Mobile app security

Anyone can take an installed app apart, so nothing in it is secret. Hiding code slows that down and stops nothing on its
own. Paid features, limits and access to data are therefore decided by the API, never by the app.

## What protects the app

| Risk | Protection |
| --- | --- |
| A fake "update" installed over the real app | Release builds are signed with a private key (below). |
| Reading the code | Android's code shrinker (R8) renames the native code. The JavaScript is minified and compiled to Hermes bytecode. Text and the names that files share stay readable. |
| Secrets in a build or an update | `apps/mobile/scripts/check-release.js` reads the finished app in `make apk`, `make ota` and `make ota-preview`, and stops if it finds a private value from this computer's `.env` files or a known kind of key. |
| Free purchases | The RevenueCat Test Store key is compiled out of everything except development builds. |
| Stolen sessions | Tokens are only in the Keychain or Keystore, and on iPhone never move to another phone. Access lasts 15 minutes, and a refresh token that is used twice ends the session. |
| Health data in backups | Android cloud backup is off. The phone's cache is deleted at sign-out. |
| Someone else holding the phone | With the app lock on, the app is hidden in the recent apps list. On Android this also blocks screenshots of the app. |
| Links from other apps | An id from a link can't reach another endpoint. On Android, a password reset link opens NutriQ only. |
| Listening on the network | HTTPS only. Android refuses plain http and certificates that a user installed. |

## Android release key

```bash
make android-key   # once
```

This creates `~/.nutriq/android-release.p12` and its password file, outside the repository. **Back both up**, for example in a
password manager. Phones accept an update only when it is signed with the same key, so if it is lost, everyone has to uninstall
NutriQ and install it again. On another computer, copy the folder instead of making a new key, or point `NUTRIQ_ANDROID_KEY` to
the `.properties` file.

`make apk` stops without the key. `make apk-dev` still uses the debug key, because that app is only for development.

- An app signed with the old key can't be updated in place: uninstall it once.
- The key's SHA-1 is what Google sign-in needs for its Android client.
- EAS builds use the key that EAS keeps. To let store and hand-installed apps replace each other, upload this key with
  `npx eas-cli credentials` before the first store build, and choose it as the app signing key in Google Play.

## Crash reports

R8 renames classes, so a native crash shows short names. `make apk` saves `mapping.txt.gz` beside the APK. Keep it with the
APK and read a crash with `retrace` from the Android SDK. Google Play takes the mapping from the store bundle by itself.
Don't share the file: it undoes the renaming.

## Deliberately left out

- **Certificate pinning:** Cloudflare replaces the certificate by itself, so a pinned app would stop working without warning.
- **Root and jailbreak checks inside the app:** they are easy to remove and lock out honest people. Once NutriQ is in the stores,
  Play Integrity and App Attest can do this properly, with the API checking the result.
- **Signed over-the-air updates:** Expo offers this on its Production and Enterprise plans only. Until then, whoever can sign in to the Expo
  account can change the app on every phone, so turn on two-factor sign-in for it.
- **iPhone reset links** use `nutriq://`, which another app could claim. Universal Links fix that and need the Apple team ID.
