# Admin dashboard

A website for running NutriQ: feature switches, store prices, plans, people, foods, feedback and numbers. Code:
`apps/admin` (React, Vite), `services/api/internal/adminpanel`, `services/api/internal/revenuecat`, migrations 00014 and 00015.

Live address: <https://nutriq-api.oainbloom27.workers.dev/admin/>. The Worker serves it from the same address as the API.

## First-time setup

1. **Create the first admin.** Deploy first, then from the repository's top folder:

   ```bash
   make super-admin EMAIL=you@example.com NAME="Your Name"
   ```

   It asks for the live `DATABASE_URL` and a password, both hidden. It works for a new address and for someone who already
   uses the app (leave the password empty to keep theirs). It sends no email, so it is also the way back in if nobody can
   sign in. `admin` is the highest role; there is no separate super admin role.
2. **Sign in** at `/admin/` with that email and password, then invite everyone else from the Users page.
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

## Inviting staff

Users → **Invite staff**: a name, an email and a role.

1. They get an email with a temporary password that works for 3 days. Only its hash is stored.
2. Signing in with it opens nothing. It emails them a 6-digit code (15 minutes, 5 tries) and asks for a new password.
3. With the code and their own password they are signed in, and the temporary password is gone.

Until then the Users page shows **Invited**. Their page has *Send again* (a new temporary password; the old one stops) and
*Cancel invite* (removes the role and the password).

- Someone with a verified NutriQ account keeps their own password and only gets an email saying they have access.
- An address that was signed up but never verified is treated as new: its old password and sessions stop working, because
  whoever typed the address may not own it.
- Invited people have not accepted the Terms and Privacy Policy. Nothing asks them to if they later use the app.

**Forgot password** on the sign-in page emails a link that works once for 30 minutes and opens the dashboard. It never says
whether an address has an account, and it also finishes an invite whose temporary password ran out. The links use
`ADMIN_URL` (`wrangler.jsonc`; `http://localhost:5174/admin/` by default).

## Messages

Notifications to phones and newsletters by email: how to write one, who gets it and the Firebase setup are in
[messages.md](messages.md).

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

`make super-admin EMAIL=...` gives a local admin (press Enter at the database question). Set `API_PROXY` to use another API. `make deploy` and the deploy
job in CI build the dashboard into `services/api/cloudflare/public/admin`, which is not committed.

What isn't tested: price changes have only run against a stand-in for RevenueCat, never the real API.

## Screens
Where people are on the app now, how far new accounts and onboarding get, and on which screens visits end. How it is
counted: docs/product-analytics.md.

## Live health
The page asks the server every 5 seconds, or every minute for a day or a week. `internal/health` counts each answered request by route pattern, and each call to
RevenueCat, Ensend, Expo (notifications), Google and OpenAI, per minute. Counts are written to `health_minutes` and `health_failures` every
5 seconds and kept for 30 days. The database and Redis are asked at that moment, and failed queries are counted as well.

- Failing: the latest call failed. Unsteady: earlier calls failed, but the latest one worked.
- For a provider, 401, 402, 403, 408, 429, any 5xx, or no answer is a failure. Other 4xx answers are about one request.
- Nothing about a person is stored: no user, address with ids, query or body. The request number leads to the server's log.
- It cannot see a request that never reaches the server, such as a phone without internet or a container that will not
  start. The dashboard then says that it could not refresh.
- An assistant answer that breaks off halfway still counts as answered.

A new outside service needs a name in `internal/health/health.go`, `rec.Client(name, httpClient)` where its client is made,
a line in the `Providers` map in `internal/app/app.go`, and its words in `apps/admin/src/pages/Health.tsx`.

## Light and dark
The Dark mode switch is under the list of pages. Until someone uses it, the dashboard follows the device. The choice is
kept in that browser. Colours are `light-dark(light, dark)` pairs at the top of `styles.css`.
