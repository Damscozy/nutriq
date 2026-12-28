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
and is not a link. Paste the address and deploy, and it becomes a link in both places on the page. `termsUrl` and
`privacyUrl` add their footer links the same way. Change `url` when the page moves to its own domain.

## Keeping it true

- **Foods:** `src/foods.ts` copies eight servings from the app's catalogue. A test fails if prices, allergens or estimates drift.
- **Prices and plan limits** are typed into `src/Page.tsx` from [subscriptions.md](subscriptions.md). Changing a price in the
  admin dashboard does not change this page.
- **Screens** in `src/img` are real app screens at 390 x 844, taken from the web build with a sample account.
- **Demo:** `src/img/demo.mp4` is a 15-second recording of the same web build. If you replace it, update the start times in
  `DEMO` in `src/Page.tsx`, and `demo.webp`, its first frame.
- **Link preview:** `public/landing/share.png`, 1200 x 630.

The look follows [design-style.md](design-style.md). Like the app's first-run pages, it is always light.
