# Admin dashboard

A website for running NutriQ: feature switches, store prices, plans, people, foods, feedback and numbers. Code:
`apps/admin` (React, Vite), `services/api/internal/adminpanel`, `services/api/internal/revenuecat`, migration 00014.

Live address: <https://nutriq-api.oainbloom27.workers.dev/admin/>. The Worker serves it from the same address as the API.

## First-time setup

1. **Give yourself the admin role.** Sign up in the app first, then from `services/api`, with the live database's address:

   ```bash
   DATABASE_URL='postgres://…' go run ./cmd/admin grant-role -email you@example.com -role admin
   ```

   After that, admins give other people roles on the Users page.
2. **Sign in** at `/admin/` with the same email and password as in the app. Accounts that only use Google sign-in need a
   password first (use "Forgot password" in the app).
3. **To change prices**, add a RevenueCat key (next section). Everything else works without it.

### The RevenueCat key for prices

The V1 key used for purchases can't change prices, so this is a second key.

1. RevenueCat → your project → API keys → new secret key, **API version V2**.
2. Permissions: read access to apps, and read and write access to products. Leave the rest off.
3. From `services/api/cloudflare`, run `npx wrangler secret put REVENUECAT_V2_API_KEY` and paste the key there.

The key stays on the server. The dashboard never receives it. `REVENUECAT_PROJECT_ID` is already in `wrangler.jsonc`.

## Who sees what

| Role | Pages |
|---|---|
| `admin` | Everything |
| `nutrition_data_manager` | Foods, Feedback |
| `analyst` | Analytics |

The server checks the role on every request, so hiding a page is only for tidiness. Nobody can change their own role or
suspend themselves.

## App features

Switches that act on the live app, listed in [feature-flags.md](feature-flags.md#switches-for-released-features-migration-00014).
Each can be limited to countries, plans, a percentage of people, or named accounts. The server refuses a switched-off
feature at once; the app hides it when it next reads the flags (cached for 5 minutes).

## Prices

The Prices page changes what the stores charge, through RevenueCat. The Plans page only changes how a plan is shown and
what it includes.

1. **Prepare.** Enter new prices and a reason. RevenueCat works out the differences. Nothing has changed yet.
2. **Review.** The page lists each old and new price, and anything the store will refuse.
3. **Apply.** This sends the change to the store and can't be recalled; to go back, make another change.

Safeguards: applying is refused if the change is no longer the one that was reviewed, a change of 50% or more needs a
second tick, only one change can be open at a time, and only products used by a NutriQ plan are listed.

Rules set by the stores:

- **App Store:** a subscription that Apple has approved only changes from a future date. You choose whether current
  subscribers keep their old price.
- **Google Play:** current subscribers keep their old price; moving them is done in Play Console.
- **Test Store:** practice purchases only. It prices in US dollars, where $1 stands for ₦1,000.

The App Store and Google Play tabs stay empty until those stores are connected in RevenueCat and the products exist there
([subscriptions.md](subscriptions.md)).

## Activity

Every change made here is recorded with who, when, what and the reason. The log can't be edited from the dashboard.

## Security

- Access tokens live in memory. The refresh token is in `sessionStorage`, so closing the tab signs you out, and so do 30
  idle minutes.
- `cloudflare/public/_headers` sets a strict content security policy, blocks framing, and keeps the pages out of search.
- Suspending someone or changing their role takes effect on the server, not only in the dashboard.

## Working on it

```bash
make run          # the API on :8080
make admin        # the dashboard on http://localhost:5174/admin/
make test-admin   # typecheck and tests
```

`make test-user`, then `grant-role`, gives a local admin. Set `API_PROXY` to use another API. `make deploy` and the deploy
job in CI build the dashboard into `services/api/cloudflare/public/admin`, which is not committed.

What isn't tested: price changes have only run against a stand-in for RevenueCat, never the real API.
