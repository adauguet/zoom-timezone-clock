# Project status

_Last updated: 2026-11-18_

## Where things stand

- **Zoom Marketplace:** *Timezone Clock* was submitted for review on 2026-10-16 from the personal
  Zoom account, published as a trader (EU). While it is in review, Zoom locks the app's configuration,
  including the Development URLs.
- **Production:** <https://timezoneclock.app> (Cloudflare Worker, custom domain verified in Zoom).
  It serves the **pre-Elm JavaScript frontend**, which is the version under review, plus the OAuth fix
  and the seconds fix below (tag `deployed-2026-11-18b`, commit `06a5dd4`, Worker version `b42eaeef`).
- **OAuth fix (deployed 2026-11-18):** installs started from the Marketplace no longer end on
  "Invalid OAuth state". The callback no longer requires an OAuth state (it creates no session and
  stores no token), shows fixed info pages on errors, and only redirects to Zoom deep links.
  `SESSION_SECRET` is gone, including from Cloudflare. A Marketplace remove-and-re-add was tested and works.
  This was a server-only change (same scopes, URLs and capabilities), so it needed no new submission.
- **Seconds fix (deployed 2026-11-18):** turning *Show seconds* on left the clock frozen until the next
  round minute, because the ticker kept its old wake-up. It now reschedules when settings change.
  This fix exists only on the pre-Elm line (the tag above); the Elm version always ticks every second
  and never had the bug. Tested with a unit test, not yet in a meeting.
  Public pages: `/docs`, `/support`, `/privacy`, `/terms`, `/legal`.
- **`main` branch:** the frontend has been **rewritten in Elm** (commit `3b311fb`). It passes all
  tests (30 elm-test + 4 node) and was checked in a browser (both views, settings, persistence,
  no console or CSP errors), and on 2026-11-18 it **passed an in-meeting test** (see below). It is **not deployed** yet.

> Do not run `npm run deploy` until the Elm version has passed the in-meeting test below. Deploying
> would replace the version Zoom is reviewing.

## Elm in-meeting test (2026-11-18)

Run through a quick tunnel with a separate dev app, *Timezone Clock (dev)*, on the personal account
(its credentials are in `.env`). Passed: install from the Marketplace **Local Test** page, panel loads,
**Show my local time**, live changes to position, format, label, size and seconds (seconds start
counting immediately), **Mirror my video** on and off, **Hide the clock**.
Skipped: what a second participant sees. Still untested: starting the overlay as a non-host.

## Next steps

1. **Wait for Zoom's review.** Answer any reviewer feedback (it arrives by email).
2. **Test the Elm frontend in a real meeting.** Done on 2026-11-18 (see above). To repeat it, use
   the *Timezone Clock (dev)* app, never the real app (Zoom rejects tunnel URLs there):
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
   immediately, since Zoom loads the app from the Home URL. No new submission is needed: the Elm
   version requests the same nine SDK capabilities. Adding scopes, capabilities or features, or
   changing the URLs or listing, would need one (Zoom's "Updating an App" guide). Also update the
   Zoom-client part of `docs/review/architecture.html` (it still lists the pre-Elm files), then
   re-render the PNG with headless Chrome at 1600×1120.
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
- The self-view loses its usual mirroring when the clock starts: Camera Mode shows you the same
  composited stream everyone receives. This can't be fixed per viewer; *Mirror my video* is the
  workaround. `setVideoMirrorEffect` was considered and rejected (it changes the user's Zoom
  preference, can prompt for permissions, and Camera Mode resets it).
- Ideas parked for later: paid plans (needs entitlement checks, stored data, updated terms and
  privacy policy, Stripe via Zoom), a favicon, minifying `elm.js`.
