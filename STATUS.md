# Project status

_Last updated: 2026-10-16_

## Where things stand

- **Zoom Marketplace:** *Timezone Clock* was submitted for review on 2026-10-16 from the personal
  Zoom account, published as a trader (EU). While it is in review, Zoom locks the app's configuration,
  including the Development URLs.
- **Production:** <https://timezoneclock.app> (Cloudflare Worker, custom domain verified in Zoom).
  It serves the **pre-Elm JavaScript frontend**, which is the version under review.
  Public pages: `/docs`, `/support`, `/privacy`, `/terms`, `/legal`.
- **`main` branch:** the frontend has been **rewritten in Elm** (commit `3b311fb`). It passes all
  tests (30 elm-test + 4 node) and was checked in a browser (both views, settings, persistence,
  no console or CSP errors), but it has **not been tested inside a Zoom meeting and is not deployed**.

> Do not run `npm run deploy` until the Elm version has passed the in-meeting test below. Deploying
> would replace the version Zoom is reviewing.

## Next steps

1. **Wait for Zoom's review.** Answer any reviewer feedback (it arrives by email).
2. **Test the Elm frontend in a real meeting** once the Development settings can be edited again
   (or, to avoid waiting, create a separate test app such as *Timezone Clock (dev)* with its own
   Development credentials):
   1. `cloudflared tunnel --url http://localhost:3001` → note the `trycloudflare.com` URL.
   2. Set `PUBLIC_URL` in `.env` to that URL (plus the Development credentials of the app you use).
   3. In the Marketplace **Development** side, set the Home URL, OAuth Redirect URL
      (`…/auth/callback`), OAuth allow list and domain allow list to the tunnel URL.
   4. `npm run dev`, then open `https://<tunnel>/auth/install` to install.
   5. In a meeting you host, check: the panel loads; **Show my local time** starts the overlay;
      settings changes (position, format, label, size, seconds) update the overlay live;
      **Mirror my video** redraws the camera; **Hide the clock** stops it; a second participant sees
      the clock unmirrored.
3. **Deploy the Elm version** (`npm run deploy`) once the test passes and the review is settled.
   If the app is already published by then, a deployed frontend change goes live for all users
   immediately, since Zoom loads the app from the Home URL. Changing the APIs, scopes or URLs
   would need a new submission; check Zoom's app update guidelines for anything else.
4. **Still untested in any version:** *starting* the overlay as a non-host (`drawParticipant` is
   documented as host/co-host only). This needs a second user on the app owner's account, or the
   published app.

## Good to know

- Local dev: `npm run dev` (Wrangler, port 3001, rebuilds on `src/` changes; reads `.env`).
  Requires Elm 0.19.2 on the `PATH`; `elm-test` is pinned to `0.19.2-1` to match.
- The `.env` `PUBLIC_URL` currently points at an expired quick tunnel
  (`smallest-ensures-beside-allen.trycloudflare.com`); a new tunnel gives a new URL each time.
- Production secrets live in Cloudflare (`npx wrangler secret list`), not in the repo.
- Unpublished Zoom apps only run in meetings hosted by the account that created them.
- Ideas parked for later: paid plans (needs entitlement checks, stored data, updated terms and
  privacy policy, Stripe via Zoom), a favicon, minifying `elm.js`.
