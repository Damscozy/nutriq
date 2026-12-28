# Landing page

The public page for NutriQ, in `apps/landing`. The Worker serves it at `/`, beside the API:
<https://nutriq-api.oainbloom27.workers.dev/>. It is finished HTML with a small script, and loads nothing from other sites.

```bash
make landing         # http://localhost:5175
make test-landing
make deploy          # builds and publishes it with the API
```

## Store links

Everything is in `apps/landing/src/site.ts`. While `appStoreUrl` or `playStoreUrl` is empty, that button says "Coming soon"
and is not a link. Paste the address and deploy, and it becomes a link in both places on the page. Change
`url` when the page moves to its own domain.

## Terms and Privacy Policy

Served at `/terms` and `/privacy`, both written in `src/Legal.tsx`. The text describes what the app and API really do, so
change it when that changes: new data, a new company handling it, a different retention period or a new price rule.

- **Still to fill in** in `src/site.ts`: `contactEmail`, and the business address in `company`. Without an email the pages point
  people to Help and feedback in the app.
- **`/delete-account`** lets people delete their account with email and password, without the app (`src/delete.ts` signs in and
  calls `DELETE /me`). Use it as the account deletion link in Play Console. Google-only accounts have no password, so if
  Google sign-in is switched on, set `contactEmail` first.
- **New version:** change `LEGAL_VERSION`, plus the `TERMS_VERSION` and `PRIVACY_VERSION` defaults in the API's `config.go`,
  `auth/service.go`, `cmd/admin/main.go` and `.env.example`. Sign-up records them; a test compares the page with `config.go`.
- **In the app**, the links on sign-up, the paywall and Profile follow from `EXPO_PUBLIC_API_URL` (`apps/mobile/src/config/legal.ts`).
- A lawyer should read both before the store launch.

## Keeping it true

- **Foods:** `src/foods.ts` copies eight servings from the app's catalogue. A test fails if prices, allergens or estimates drift.
- **Prices and plan limits** are typed into `src/Page.tsx` from [subscriptions.md](subscriptions.md). Changing a price in the
  admin dashboard does not change this page.
- **Screens** in `src/img` are real app screens at 390 x 844, taken from the web build with a sample account.
- **Demo:** `src/img/demo.mp4` is a 15-second recording of the same web build. If you replace it, update the start times in
  `DEMO` in `src/Page.tsx`, and `demo.webp`, its first frame.
- **Link preview:** `public/landing/share.png`, 1200 x 630.

The look follows [design-style.md](design-style.md). Like the app's first-run pages, it is always light.
