# Security

Result of the security check of December 2026, and what is left to decide. No check can promise that an attack never
succeeds, so repeat it when a route, upload, payment or outside service is added.

## What was checked

The Go API, the Cloudflare Worker and container, the admin dashboard, the landing page with its account deletion form,
the RevenueCat webhook, CI, the git history for leaked secrets, and the settings of the Neon database. One reviewer read
the source and tried the attacks on a local copy. Nothing was attacked on the live server.

It followed the method of Cloudflare's open-source security-audit skill, but not its full run with several independent
reviewers and formal report files. The mobile app was not part of it.

## Rules the code keeps

- An access token works only while its session is open (`middleware.RequireSession`), so signing out, a password change or
  a suspension takes effect on the next request.
- Guesses and emails are limited per account as well as per IP address (`auth/handler.go`; numbers in
  [`contract.md`](../packages/api-contracts/contract.md)). An IPv6 /64 counts as one address.
- The Worker stops about 1000 requests a minute from one address. The count is approximate and per Cloudflare location.
- Household invites end when their author may no longer invite.
- Names that read as links are left out of emails.
- One feedback picture is unpacked at a time, because a 160 KB file can need 128 MB of memory.
- The API docs page is not served in production, because it runs a script from another site.
- Neon's Data API stays off: the tables have no row-level security.

`services/api/internal/app/security_test.go` tests the sessions, limits, invites, names and docs page.

## Still open

| Risk | What to do |
|---|---|
| Staff sign in to the dashboard with a password only | Add a second step, such as an emailed code, once email delivery is confirmed |
| Practice (sandbox) purchases unlock paid plans | Set `REVENUECAT_ACCEPT_SANDBOX=false` after the store reviews; the reviewers use practice purchases |
| The API signs in to Neon as the database owner, from any address | Give it a role that can only read and write rows. Cloudflare has no fixed address to allow |
| Neon's free plan can restore only the last 6 hours | Move to a paid plan or keep regular backups before launch |
| A `workers.dev` address cannot use Cloudflare's firewall and bot rules | Connect a custom domain |
| One API instance: a large attack can still slow it down | See the load work in [`deployment.md`](deployment.md) |
| Which secrets are set on the live Worker was not checked | Compare with the list in [`deployment.md`](deployment.md) |
