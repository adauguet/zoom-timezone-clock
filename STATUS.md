# Project status

_Last updated: 2026-12-07_

## Where things stand

- **Zoom Marketplace:** *Timezone Clock* is **published and active** (seen in the Marketplace app
  list on 2026-12-07, which shows it as "Published, updated Nov 17 04:00 PM", so it was most likely
  approved on 2026-11-17). Submitted for review on 2026-10-16 from the personal Zoom account,
  published as a trader (EU).
- **Production:** <https://timezoneclock.app> (Cloudflare Worker, custom domain verified in Zoom).
  Since 2026-11-18 it serves the **Elm frontend** from `main` (first deployed as tag `deployed-2026-11-18c`). It was deployed while Zoom's review was still open, so the reviewers now see
  the Elm version instead of the JavaScript one that was submitted. Both request the same nine SDK
  capabilities and offer the same features.
  Public pages: `/docs`, `/support`, `/privacy`, `/terms`, `/legal`.
- **OAuth fix (deployed 2026-11-18):** installs started from the Marketplace no longer end on
  "Invalid OAuth state". The callback no longer requires an OAuth state (it creates no session and
  stores no token), shows fixed info pages on errors, and only redirects to Zoom deep links.
  `SESSION_SECRET` is gone, including from Cloudflare. A Marketplace remove-and-re-add was tested and works.
  This was a server-only change (same scopes, URLs and capabilities), so it needed no new submission.
- **Install counter (deployed 2026-11-18, tag `deployed-2026-11-18d`, Worker version `d13d21c1`):** `/auth/callback` counts each outcome
  (installed, denied, failed, no code, deep link failed) as an anonymous event in Workers Analytics
  Engine (README, "Install counts"). The privacy
  page was reworded for it (it used to say "no analytics", and still mentioned the removed state
  cookie). Planned second step, after Zoom's approval: count uninstalls from Zoom's
  `app_deauthorized` event, which needs an endpoint URL registered in the Marketplace settings and
  so an update submission.
- **Auto-start (deployed 2026-11-18, tag `deployed-2026-11-18e`, Worker version `924736c9`):** the
  clock starts as soon as the app opens in a meeting, so Zoom's "auto-open in meetings" shows it
  with no click. A *Show the clock automatically* setting (on by default) turns this off. Tested
  live through a quick tunnel with the dev app before deploying. Frontend-only change (same
  capabilities, scopes and URLs), so it needs no new submission.
- **Wait for the camera (deployed 2026-11-23, tag `deployed-2026-11-23`, Worker version `cd1d15f9`):**
  auto-start failed with "Could not start the overlay: Video is not sending" when Zoom auto-opened
  the app before the camera was on. The sidebar now shows "Waiting for your video" and retries every
  2 s until it is (with a *Stop waiting* button). Frontend-only. Tested live with the dev app on
  2026-12-07 (camera off at join: waiting notice, then the clock once the camera is on).
- **Adopt a running clock (deployed 2026-12-04, tag `deployed-2026-12-04`, Worker version `9c1a5332`):**
  a user got "Could not start the overlay: The app already called render Js-api first", likely
  when the sidebar reloaded while the clock was running and auto-start tried to start it again. That
  error now marks the clock as running (Hide works, settings reach it). Frontend-only. Tested live
  with the dev app on 2026-12-07 (reopening the panel while the clock runs shows no error).
- **Pre-Elm JavaScript frontend:** retired from production. Its last deployed state is the tag
  `deployed-2026-11-18b` (with a fix for seconds not ticking until the next minute, a bug the Elm
  version never had). To roll back, check out that tag in a git worktree and run `npm run deploy` there.

## Elm in-meeting test (2026-11-18)

Run through a quick tunnel with a separate dev app, *Timezone Clock (dev)*, on the personal account
(its credentials are in `.env`). Passed: install from the Marketplace **Local Test** page, panel loads,
**Show my local time**, live changes to position, format, label, size and seconds (seconds start
counting immediately), **Mirror my video** on and off, **Hide the clock**.
Skipped: what a second participant sees. Still untested: starting the overlay as a non-host.

## Next steps

1. **Hide the sidebar after an automatic start** (branch `hide-sidebar`, not deployed). The panel
   closes with `zoomSdk.sendAppToBackground()` only when Zoom auto-opened the app
   (`launchContext.openBy` is `uiToggleAuto` or `apiAuto`) and the clock then started by itself.
   Tested live with the dev app on 2026-12-07: auto-open closes the panel (also after waiting for
   the camera); opening the app yourself keeps it open. Remaining: add `sendAppToBackground` to the
   published app's Zoom App SDK APIs, submit the update, and merge and deploy only once Zoom
   approves it.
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
3. **Deploy the Elm version.** Done on 2026-11-18. Later frontend deploys go live for all users
   immediately, since Zoom loads the app from the Home URL. They need no new submission unless they
   add scopes, capabilities or features, or change the URLs or listing (Zoom's "Updating an App"
   guide). To re-render the architecture PNG after editing its HTML, use headless Chrome at 1600×1120.
4. **Still untested in any version:** *starting* the overlay as a non-host (`drawParticipant` is
   documented as host/co-host only). This needs a second user on the app owner's account, or the
   published app.

## Good to know

- Local dev: `npm run dev` (Wrangler, port 3001, rebuilds on `src/` changes; reads `.env`).
  Requires Elm 0.19.2 on the `PATH`; `elm-test` is pinned to `0.19.2-1` to match.
- If `elm` on the `PATH` is not 0.19.2 (a Nix shell can put 0.19.1 first), prefix the npm scripts:
  `PATH="/usr/local/bin:$PATH" npm run deploy`.
- The `.env` `PUBLIC_URL` currently points at an expired quick tunnel
  (`smallest-ensures-beside-allen.trycloudflare.com`); a new tunnel gives a new URL each time.
- Production secrets live in Cloudflare (`npx wrangler secret list`), not in the repo.
- Unpublished Zoom apps only run in meetings hosted by the account that created them.
- The self-view loses its usual mirroring when the clock starts: Camera Mode shows you the same
  composited stream everyone receives. This can't be fixed per viewer; *Mirror my video* is the
  workaround. `setVideoMirrorEffect` was considered and rejected (it changes the user's Zoom
  preference, can prompt for permissions, and Camera Mode resets it).
- Ideas parked for later: paid plans (needs entitlement checks, stored data, updated terms and
  privacy policy, Stripe via Zoom), a favicon, minifying `elm.js`, hiding the sidebar after an
  automatic start with `zoomSdk.sendAppToBackground()` (new capability, so a Marketplace update
  submission after approval; try it on the dev app first, and only hide when the clock started
  automatically, not when the user opened the app to change settings). Zoom's auto-open always
  opens the sidebar, so the panel will still flash open briefly; the clock keeps running once the
  sidebar is closed (checked live on 2026-11-18). Asked for again on 2026-11-25: do this first once
  Zoom approves the app.
