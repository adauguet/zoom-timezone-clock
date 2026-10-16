const ZOOM_AUTHORIZE_URL = "https://zoom.us/oauth/authorize";
const ZOOM_TOKEN_URL = "https://zoom.us/oauth/token";
const ZOOM_DEEPLINK_URL = "https://api.zoom.us/v2/zoomapp/deeplink";
const STATE_COOKIE = "zc_state";

/**
 * Minimal Zoom App install flow:
 *   GET /auth/install   -> redirect to Zoom's consent screen
 *   GET /auth/callback  -> exchange the code, then deep-link back into the Zoom client
 *
 * The access token is only used once (to fetch the deep link) and is not persisted.
 */
export async function handleInstall(env, publicUrl) {
  if (!env.ZOOM_CLIENT_ID) return text(500, "ZOOM_CLIENT_ID is not configured.");
  if (!env.SESSION_SECRET) return text(500, "SESSION_SECRET is not configured.");

  const state = randomHex(16);
  const url = new URL(ZOOM_AUTHORIZE_URL);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", env.ZOOM_CLIENT_ID);
  url.searchParams.set("redirect_uri", `${publicUrl}/auth/callback`);
  url.searchParams.set("state", state);

  const cookie = `${STATE_COOKIE}=${encodeURIComponent(await sign(state, env))}; Max-Age=600; Path=/; HttpOnly; Secure; SameSite=Lax`;
  return new Response(null, { status: 302, headers: { Location: url.toString(), "Set-Cookie": cookie } });
}

export async function handleCallback(request, env, publicUrl) {
  const params = new URL(request.url).searchParams;
  const code = params.get("code");
  const state = params.get("state");
  const signedState = parseCookie(request.headers.get("Cookie"))[STATE_COOKIE];
  const clearCookie = `${STATE_COOKIE}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax`;

  if (!code) return text(400, "Missing authorization code.", clearCookie);
  if (!env.SESSION_SECRET) return text(500, "SESSION_SECRET is not configured.", clearCookie);
  if (!state || !signedState || !(await verify(state, signedState, env))) {
    return text(400, "Invalid OAuth state. Please start the install again.", clearCookie);
  }

  try {
    const token = await exchangeCode(code, `${publicUrl}/auth/callback`, env);
    const deeplink = await getDeeplink(token.access_token);
    return new Response(null, { status: 302, headers: { Location: deeplink, "Set-Cookie": clearCookie } });
  } catch (err) {
    console.error("OAuth callback failed:", err);
    return text(502, "Installation failed while talking to Zoom. Check the logs and your credentials.", clearCookie);
  }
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

async function sign(value, env) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(env.SESSION_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value)));
  return `${value}.${base64url(mac)}`;
}

async function verify(value, signed, env) {
  const expected = new TextEncoder().encode(await sign(value, env));
  const actual = new TextEncoder().encode(signed);
  return expected.length === actual.length && crypto.subtle.timingSafeEqual(expected, actual);
}

function randomHex(bytes) {
  return [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function parseCookie(header) {
  return Object.fromEntries(
    (header || "")
      .split(";")
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const i = part.indexOf("=");
        return [part.slice(0, i), decodeURIComponent(part.slice(i + 1))];
      })
  );
}

function text(status, body, setCookie) {
  const headers = { "Content-Type": "text/plain; charset=utf-8" };
  if (setCookie) headers["Set-Cookie"] = setCookie;
  return new Response(body, { status, headers });
}
