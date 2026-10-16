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

1. A participant opens the app in a meeting and clicks **Show my local time on my video**.
2. The app calls `runRenderingContext({ view: "camera" })`. Zoom creates a virtual camera and loads
   this same web app in the `inCamera` running context.
3. In that context the app draws the user's real camera full-frame (`drawParticipant`) and composites
   its own transparent page on top (`drawWebView`). The page is just a clock badge, updated every
   minute (or second), using the time zone reported by the participant's own machine.
4. The composed frame **is** the participant's video stream, so every other participant sees the clock
   with nothing to install, on desktop, mobile, web, or in a recording.

Each participant who wants their time shown runs the app once. Settings (position, 12/24h, label,
size, seconds, mirroring) live in the sidebar and are pushed live to the overlay via `postMessage`.

## Requirements

- Node.js 20.6 or newer
- A Zoom account that can create Zoom Apps on the [Marketplace](https://marketplace.zoom.us)
- Zoom desktop client 5.10.6 or newer (Camera Mode / `drawWebView`)
- An HTTPS tunnel for development, e.g. [ngrok](https://ngrok.com)

## Run locally

```bash
npm install
cp .env.example .env     # then fill in the values below
npm run dev              # http://localhost:3000
ngrok http 3000          # copy the https URL into PUBLIC_URL and the Marketplace
```

### Stable HTTPS URL with Tailscale Funnel (alternative to ngrok)

If you use Tailscale, Funnel gives you a stable public HTTPS URL tied to your machine name, so the
Marketplace fields never need updating:

```bash
# macOS App Store build keeps the CLI inside the app bundle; alias it once:
alias tailscale=/Applications/Tailscale.app/Contents/MacOS/Tailscale

tailscale funnel --bg 3000        # first run prints an admin-console link to enable Funnel
tailscale funnel status           # shows https://<machine>.<tailnet>.ts.net -> http://127.0.0.1:3000
tailscale funnel --bg off         # stop exposing it
```

Use `https://<machine>.<tailnet>.ts.net` as `PUBLIC_URL`, Home URL and OAuth allow list entry,
`https://<machine>.<tailnet>.ts.net/auth/callback` as the Redirect URL, and
`<machine>.<tailnet>.ts.net` in the domain allow list. Funnel terminates TLS and forwards plain HTTP
to the local server, which is why `app.set("trust proxy", 1)` is on.

Open `http://localhost:3000` in a normal browser to preview the settings panel, and
`http://localhost:3000/?view=camera` to preview the overlay on a placeholder background.
Inside a meeting the app behaves differently depending on where Zoom loads it: sidebar vs camera.

```bash
npm test                 # unit tests for the time/label formatting
```

## Create the app in the Zoom Marketplace

1. Go to <https://marketplace.zoom.us> → **Develop** → **Build App** → **Zoom Apps**.
2. **App Credentials**: copy *Client ID* and *Client Secret* into `.env`.
   - Home URL: `https://<your-domain>`
   - Redirect URL for OAuth: `https://<your-domain>/auth/callback`
   - OAuth allow list: `https://<your-domain>`
   - Domain allow list: `<your-domain>` (for ngrok: `ngrok-free.app` or your reserved domain)
3. **Features → Zoom App SDK → Add APIs**: enable every API and event listed in `CAPABILITIES`
   in `public/app.js`:

   | APIs | Events |
   | --- | --- |
   | `getUserContext`, `runRenderingContext`, `closeRenderingContext`, `drawParticipant`, `drawWebView`, `postMessage` | `onMessage`, `onMyMediaChange`, `onRunningContextChange` |

   Also enable **In-client App Features → Zoom App SDK → Guest mode** if you want participants who
   have not installed the app to be able to use it when invited (optional).
4. **Scopes**: `zoomapp:inmeeting`.
5. **Information**: fill in the name, descriptions and developer contact so the app can be activated.
6. Install it: either click **Add** on the Marketplace page, or open `https://<your-domain>/auth/install`.
   After consent the server exchanges the code and deep-links you back into the Zoom client.

Then join a meeting, open **Apps** in the toolbar, pick *Timezone Clock*, and click
**Show my local time on my video**.

## Deploy as a private app (no Marketplace review)

A private app is installable only by members of your own Zoom account, with no review. It still needs a
permanent HTTPS host. The included `Dockerfile` runs the server on port 3000; set `PUBLIC_URL`,
`ZOOM_CLIENT_ID`, `ZOOM_CLIENT_SECRET` and `SESSION_SECRET` as environment variables on the host.

```bash
# Example with Fly.io
fly launch --no-deploy            # creates fly.toml from the Dockerfile
fly secrets set ZOOM_CLIENT_ID=... ZOOM_CLIENT_SECRET=... SESSION_SECRET=$(openssl rand -hex 32) \
  PUBLIC_URL=https://<app>.fly.dev
fly deploy
```

Then in the Marketplace, fill in the **Production** fields with that URL and the production credentials,
and share the app's **publishable / authorization URL** with colleagues. Account admins may need to
approve the app first if the account requires app pre-approval (Marketplace → Manage → Permissions).

## Project layout

```
Dockerfile             Production image (node:22-alpine)
server/
  index.js             Express server: static files, SDK, OAuth routes
  securityHeaders.js   OWASP headers Zoom requires (CSP, HSTS, nosniff, referrer policy)
  oauth.js             /auth/install and /auth/callback (code exchange + deep link back to Zoom)
public/
  index.html           Sidebar panel + overlay markup
  styles.css           Panel styles and the clock badge
  app.js               zoomSdk.config(), dispatch on runningContext
  sidebar.js           Settings UI, start/stop camera mode, live preview
  camera.js            inCamera context: drawParticipant + drawWebView, settings via onMessage
  clock.js             Time / label formatting (pure, unit-tested)
  settings.js          Defaults, validation, localStorage persistence
test/
  clock.test.js
```

## Notes and limitations

- **Only participants who run the app show a clock.** This is inherent: nobody can know a
  participant's time zone unless their own client reports it, and Zoom only lets an app alter its own
  user's video stream. The host can nudge people to open the app; Zoom's *Send app invitation*
  feature works for this.
- **Self-view mirroring.** Zoom's "Mirror my video" preference mirrors your *local* self-view only,
  so you may see the clock reversed while everyone else sees it correctly. The *Mirror my video*
  option in the app instead mirrors the camera layer inside the stream for everyone, keeping the text
  readable in your own self-view.
- The app never stores tokens or calls the Zoom REST API after install, so no database is needed.
- Camera Mode is a Zoom **desktop** client feature. Participants on mobile or web still *see* the
  clocks of desktop participants, but cannot add their own.
- The SDK reference lists `drawParticipant` as "Host, Co-Host" while Zoom's own Camera Mode sample
  calls it as a regular participant. If a non-host gets an error when starting the overlay, that is
  the call to check first (`camera.js`, `drawLayers`).
- This code has not been exercised inside a live meeting yet: the sidebar panel, overlay rendering,
  headers and OAuth routes were tested in a browser and with unit tests. Expect to iterate once the
  Marketplace app is wired up.
- Clock text uses the participant's system locale and detected IANA time zone; if a laptop's clock or
  time zone is wrong, the overlay will be wrong too.

## License

MIT
