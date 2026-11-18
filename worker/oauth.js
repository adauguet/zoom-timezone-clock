import { countEvent } from "./stats.js";

const ZOOM_AUTHORIZE_URL = "https://zoom.us/oauth/authorize";
const ZOOM_TOKEN_URL = "https://zoom.us/oauth/token";
const ZOOM_DEEPLINK_URL = "https://api.zoom.us/v2/zoomapp/deeplink";

/**
 * Minimal Zoom App install flow:
 *   GET /auth/install   -> redirect to Zoom's consent screen
 *   GET /auth/callback  -> exchange the code, then deep-link back into the Zoom client
 *
 * Installs can start here or from the Zoom Marketplace (which goes straight to the consent
 * screen), so the callback does not require an OAuth state. That is safe only because the
 * callback creates no session and stores nothing: the access token is used once to fetch
 * the deep link and then dropped. If tokens are ever persisted, bind the flow to the user
 * again (in-client OAuth with PKCE via zoomSdk.authorize).
 */
export function handleInstall(env, publicUrl) {
  if (!env.ZOOM_CLIENT_ID) return text(500, "ZOOM_CLIENT_ID is not configured.");

  const url = new URL(ZOOM_AUTHORIZE_URL);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", env.ZOOM_CLIENT_ID);
  url.searchParams.set("redirect_uri", `${publicUrl}/auth/callback`);
  return new Response(null, { status: 302, headers: { Location: url.toString() } });
}

export async function handleCallback(request, env, publicUrl) {
  const params = new URL(request.url).searchParams;
  const code = params.get("code");

  // The user clicked "Deny" (or Zoom reported another error). Never echo Zoom's error text.
  if (params.has("error")) {
    countEvent(env, "install_denied");
    return page(400, PAGES.cancelled);
  }
  if (!code) {
    countEvent(env, "install_no_code");
    return page(400, PAGES.missingCode);
  }

  // The app is installed as soon as the user clicks "Allow", so a failure below (a refreshed
  // page reusing the code, an expired code, Zoom being down) only loses the redirect.
  let token;
  try {
    token = await exchangeCode(code, `${publicUrl}/auth/callback`, env);
  } catch (err) {
    console.error("OAuth code exchange failed:", err);
    countEvent(env, "install_failed");
    return page(200, PAGES.installed);
  }
  // Zoom accepts a code once, so a successful exchange is one install (or re-authorization).
  countEvent(env, "install");

  try {
    const deeplink = await getDeeplink(token.access_token);
    if (!isZoomUrl(deeplink)) throw new Error(`unexpected deeplink: ${deeplink}`);
    return new Response(null, { status: 302, headers: { Location: deeplink } });
  } catch (err) {
    console.error("Deep link failed:", err);
    countEvent(env, "deeplink_failed");
    return page(200, PAGES.installed);
  }
}

export function isZoomUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol === "zoommtg:" || url.protocol === "zoomus:") return true;
  return url.protocol === "https:" && (url.hostname === "zoom.us" || url.hostname.endsWith(".zoom.us"));
}

async function exchangeCode(code, redirectUri, env) {
  const basic = btoa(`${env.ZOOM_CLIENT_ID}:${env.ZOOM_CLIENT_SECRET}`);
  const res = await fetch(ZOOM_TOKEN_URL, {
    method: "POST",
    headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: redirectUri }),
  });
  if (!res.ok) throw new Error(`token exchange failed: ${res.status} ${await res.text()}`);
  return res.json();
}

async function getDeeplink(accessToken) {
  const res = await fetch(ZOOM_DEEPLINK_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ action: JSON.stringify({ url: "/", role_name: "Owner", verified: 1 }) }),
  });
  if (!res.ok) throw new Error(`deeplink request failed: ${res.status} ${await res.text()}`);
  const { deeplink } = await res.json();
  if (!deeplink) throw new Error("deeplink response did not include a deeplink");
  return deeplink;
}

// Fixed messages only: nothing from the request or from Zoom ends up in the HTML.
const PAGES = {
  installed: {
    title: "Timezone Clock is installed",
    body: `<p>Timezone Clock has been added to your Zoom account. In a meeting, open <strong>Apps</strong> and
      choose <strong>Timezone Clock</strong>. You can close this page.</p>
      <p>Need help? See the <a href="/docs">documentation</a> or <a href="/support">support</a>.</p>`,
  },
  cancelled: {
    title: "Installation cancelled",
    body: `<p>Timezone Clock was not installed. <a href="/auth/install">Try again</a> whenever you like.</p>`,
  },
  missingCode: {
    title: "Nothing to install here",
    body: `<p>This page is the last step of installing Timezone Clock and was opened without its install details.
      <a href="/auth/install">Start the install</a>.</p>`,
  },
};

function page(status, { title, body }) {
  const html = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${title}</title>
    <link rel="stylesheet" href="/pages.css" />
  </head>
  <body>
  <main>
    <h1>${title}</h1>
    ${body}
  </main>
  </body>
</html>
`;
  return new Response(html, { status, headers: { "Content-Type": "text/html; charset=utf-8" } });
}

function text(status, body) {
  return new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
