# Zoom Timezone Clock

A Zoom App that stamps each participant's **current local time** in the top-right corner of their video,
so a meeting spread across time zones always shows who is in the morning, who is at lunch, and who is
about to go to bed.

```
┌─────────────────────────────┐
│                   ┌───────┐ │
│                   │ 14:05 │ │
│                   │ Paris │ │
│                   └───────┘ │
│          (your video)       │
└─────────────────────────────┘
```

## How it works

Zoom does not expose participants' time zones, and no app can draw on *other* people's tiles in the
regular gallery view. This app uses the Zoom Apps **Layers API in Camera Mode** instead:

1. A participant opens the app in a meeting (or Zoom auto-opens it). The clock starts on its own,
   unless *Show the clock automatically* is off; then they click **Show my local time on my video**.
2. The app calls `runRenderingContext({ view: "camera" })`. Zoom creates a virtual camera and loads
   this same web app in the `inCamera` running context.
3. In that context the app draws the user's real camera full-frame (`drawParticipant`) and composites
   its own transparent page on top (`drawWebView`). The page is just a clock badge, updated every
   minute (or second), using the time zone reported by the participant's own machine.
4. The composed frame **is** the participant's video stream, so every other participant sees the clock
   with nothing to install, on desktop, mobile, web, or in a recording.

Each participant who wants their time shown runs the app once. Settings (position, 12/24h, label,
size, seconds, mirroring) live in the sidebar and are pushed live to the overlay via `postMessage`.

The frontend is written in [Elm](https://elm-lang.org) (`src/`). A thin JS layer (`public/app.js`)
configures the Zoom Apps SDK and connects it to Elm through ports, together with localStorage and
the browser's `Intl` time zone data, which Elm can't read itself.

## Production

The app is live at **<https://timezoneclock.app>**, served by a Cloudflare Worker (`worker/`), and was
submitted to the Zoom App Marketplace for review on 2026-10-16. Public pages for the listing:
[/docs](https://timezoneclock.app/docs), [/support](https://timezoneclock.app/support),
[/privacy](https://timezoneclock.app/privacy), [/terms](https://timezoneclock.app/terms),
[/legal](https://timezoneclock.app/legal).

## Requirements

- Node.js 20 or newer
- [Elm](https://guide.elm-lang.org/install/elm.html) 0.19.2 on your `PATH` (`elm make` runs on every build;
  `elm-test` is pinned to the matching 0.19.2 release in `package.json`)
- A Zoom account that can create apps on the [Marketplace](https://marketplace.zoom.us)
  (company accounts often need an admin to enable *Zoom for Developers* first)
- Zoom desktop client 5.10.6 or newer (Camera Mode / `drawWebView`)
- For local testing in Zoom: an HTTPS tunnel, e.g. [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/do-more-with-tunnels/trycloudflare/)
  (`brew install cloudflared`, free, no account)
- For deploying: a Cloudflare account (the free plan is enough)

## Run locally

```bash
npm install
cp .env.example .env     # fill in the Development credentials and PUBLIC_URL
npm run dev              # builds, then runs the Worker on http://localhost:3001 (rebuilds on src/ changes)
npm test                 # elm-test (formatting, settings) + node --test (Intl clock reading)
```

Open `http://localhost:3001` in a normal browser to preview the settings panel, and
`http://localhost:3001/?view=camera` to preview the overlay on a placeholder background. Outside Zoom
the SDK is unavailable, so the app falls back to this preview mode.

Locally, values in `.env` (credentials, `PUBLIC_URL`) override the production `vars` in `wrangler.jsonc`.

### Testing inside Zoom

Zoom only loads HTTPS pages, so expose the local server through a tunnel:

```bash
cloudflared tunnel --url http://localhost:3001   # prints https://<random-words>.trycloudflare.com
```

Then set that URL as `PUBLIC_URL` in `.env` and in the four **Development** fields in the Marketplace
(Home URL, Redirect URL `…/auth/callback`, OAuth allow list, domain allow list), restart the server, and
open `https://<tunnel>/auth/install` once to install the app on your account. A quick tunnel gets a new
URL every time it starts, so those five values need updating each session.

Note: while the app is unpublished, Zoom only lets it run in meetings **hosted by the account that
created it**. In a meeting hosted by another account the Apps panel shows only *Add apps*.

## Create the app in the Zoom Marketplace

1. Go to <https://marketplace.zoom.us> → **Develop** → **Build App** → **General App** (user-managed).
2. **Basic Information**: the Development and Production sides each have their own *Client ID* and
   *Client Secret*. Development goes in `.env`; Production goes in Cloudflare (see *Deploy*).
   - OAuth Redirect URL: `https://<your-domain>/auth/callback`
   - OAuth allow list: `https://<your-domain>`
3. **Features → Surface**: select **Meetings**, set the Home URL to `https://<your-domain>` and add
   `<your-domain>` to the domain allow list.
4. **Features → Surface → In-client App Features → Zoom App SDK → Add APIs**: enable exactly the APIs
   and events listed in `CAPABILITIES` in `public/app.js`:

   | APIs | Events |
   | --- | --- |
   | `getUserContext`, `runRenderingContext`, `closeRenderingContext`, `drawParticipant`, `drawWebView`, `postMessage` | `onMessage`, `onMyMediaChange`, `onRunningContextChange` |

5. **Scopes**: `zoomapp:inmeeting`.
6. Install it: click **Add** on the Marketplace page, or open `https://<your-domain>/auth/install`.
   After consent the server exchanges the code and deep-links you back into the Zoom client.

Then join a meeting, open **Apps** in the toolbar and pick *Timezone Clock*: the clock starts on its
own (or click **Show my local time on my video** if *Show the clock automatically* is off).

## Deploy (Cloudflare Workers)

Production runs on Cloudflare Workers, configured in `wrangler.jsonc`:

- `worker/` serves `public/` as static assets, adds the OWASP headers Zoom requires, and handles
  `/auth/install`, `/auth/callback` and `/healthz`.
- The build step (`npm run build`) compiles `src/Main.elm` to `public/elm.js` and copies the Zoom Apps SDK
  from `node_modules` into `public/vendor/` (both git-ignored).
- The Worker is bound to the custom domain `timezoneclock.app`; the `workers.dev` URL is disabled.
  `PUBLIC_URL` is set in `vars` so the OAuth redirect always uses that domain.

```bash
npx wrangler login
npx wrangler secret put ZOOM_CLIENT_ID          # Production credentials from the Marketplace
npx wrangler secret put ZOOM_CLIENT_SECRET
npm run deploy
curl https://timezoneclock.app/healthz          # {"ok":true}
```

The domain is registered with and served by Cloudflare, and is verified in the Marketplace
(*Verify Domains*) with a DNS TXT record. A `workers.dev` subdomain can't be verified, because Zoom checks
the registrable domain, which belongs to Cloudflare.

### Install counts

The Worker counts each visit to `/auth/callback` as an anonymous event in Workers Analytics Engine
(dataset `timezone_clock_events`; see `worker/stats.js`). A data point holds only the event name and its time.

| Event | Meaning |
|---|---|
| `install` | The code exchange succeeded |
| `install_denied` | The user declined on Zoom's consent screen |
| `install_failed` | The code exchange failed (reused or expired code, Zoom down) |
| `install_no_code` | The callback was opened without a code (includes bots and stray visits) |
| `deeplink_failed` | Installed, but the redirect into the Zoom client failed (also counted as `install`) |

A user who installs twice counts twice, and Analytics Engine keeps data for about three months.

To read the counts, create a Cloudflare API token with the *Account Analytics: Read* permission, then:

```bash
curl "https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/analytics_engine/sql" \
  -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
  -d "SELECT toStartOfDay(timestamp) AS day, blob1 AS event, SUM(_sample_interval) AS count
      FROM timezone_clock_events GROUP BY day, event ORDER BY day"
```

## Project layout

```
wrangler.jsonc         Cloudflare Workers config (custom domain, assets, build step)
worker/
  index.js             Worker entry: routing, static assets
  securityHeaders.js   OWASP headers Zoom requires (CSP, HSTS, nosniff, referrer policy)
  oauth.js             /auth/install and /auth/callback (code exchange + deep link back to Zoom)
  stats.js             Anonymous event counter (Workers Analytics Engine)
elm.json               Elm project (application) and test dependencies
src/                   Elm frontend
  Main.elm             Sidebar panel and camera overlay: model, update, view, ports
  Clock.elm            Time and label formatting from a clock reading
  Settings.elm         Settings types, defaults, lenient JSON decoding
public/
  index.html           Page shell: loads elm.js and app.js
  app.js               zoomSdk.config(), Elm init, ports <-> Zoom SDK / localStorage / clock
  clockReading.js      Reads hour/minute/offset/abbreviation in a time zone with Intl
  styles.css           Panel styles and the clock badge
  docs.html, support.html, privacy.html, terms.html, legal.html, pages.css
                       Public pages linked from the Marketplace listing
icon/                  Marketplace icon (icon.svg + PNGs), cover/, gallery/, concepts/
docs/review/           Architecture diagram submitted for Marketplace review
tests/                 elm-test: ClockTest.elm, SettingsTest.elm
test/
  clockReading.test.js node --test for the Intl reader
```

## Notes and limitations

- **Only participants who run the app show a clock.** This is inherent: nobody can know a
  participant's time zone unless their own client reports it, and Zoom only lets an app alter its own
  user's video stream. The host can nudge people to open the app; Zoom's *Send app invitation*
  feature works for this.
- **Self-view mirroring.** Zoom mirrors your *local* self-view by default but not the Camera Mode
  stream, so your self-view flips when the clock starts while everyone else sees you correctly. The
  panel explains this. The app's *Mirror my video* option mirrors the camera layer for everyone, and
  the clock stays readable.
- The app never stores tokens or calls the Zoom REST API after install, so no database is needed.
- Camera Mode is a Zoom **desktop** client feature. Participants on mobile or web still *see* the
  clocks of desktop participants, but cannot add their own.
- Tested live on 2026-10-16: the overlay renders, other participants see it unmirrored, and settings
  changes and *Hide the clock* keep working after the host role is passed to someone else. **Not yet
  tested:** *starting* the overlay as a non-host. The SDK reference lists `drawParticipant` as
  "Host, Co-Host", so if that fails, check `connectCamera` in `public/app.js` (`drawLayers`) first.
- Clock text uses the participant's system locale and detected IANA time zone; if a laptop's clock or
  time zone is wrong, the overlay will be wrong too.

## License

MIT
