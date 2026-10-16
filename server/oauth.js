import crypto from "node:crypto";
import { Router } from "express";

const ZOOM_AUTHORIZE_URL = "https://zoom.us/oauth/authorize";
const ZOOM_TOKEN_URL = "https://zoom.us/oauth/token";
const ZOOM_DEEPLINK_URL = "https://api.zoom.us/v2/zoomapp/deeplink";
const STATE_COOKIE = "zc_state";

/**
 * Minimal Zoom App install flow:
 *   GET /auth/install   -> redirect to Zoom's consent screen
 *   GET /auth/callback  -> exchange the code, then deep-link back into the Zoom client
 *
 * This app never calls the Zoom REST API on the user's behalf after install, so the
 * access token is only used once (to fetch the deep link) and is not persisted.
 */
export function createOAuthRouter({ publicUrl }) {
  const router = Router();
  const redirectUri = `${publicUrl}/auth/callback`;

  router.get("/install", (_req, res) => {
    const { ZOOM_CLIENT_ID } = process.env;
    if (!ZOOM_CLIENT_ID) return res.status(500).send("ZOOM_CLIENT_ID is not configured.");

    const state = crypto.randomBytes(16).toString("hex");
    res.cookie(STATE_COOKIE, sign(state), {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      maxAge: 10 * 60 * 1000,
    });

    const url = new URL(ZOOM_AUTHORIZE_URL);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("client_id", ZOOM_CLIENT_ID);
    url.searchParams.set("redirect_uri", redirectUri);
    url.searchParams.set("state", state);
    res.redirect(url.toString());
  });

  router.get("/callback", async (req, res) => {
    const { code, state } = req.query;
    const signedState = parseCookie(req.headers.cookie)[STATE_COOKIE];
    res.clearCookie(STATE_COOKIE);

    if (!code) return res.status(400).send("Missing authorization code.");
    if (!state || !signedState || !verify(String(state), signedState)) {
      return res.status(400).send("Invalid OAuth state. Please start the install again.");
    }

    try {
      const token = await exchangeCode(String(code), redirectUri);
      const deeplink = await getDeeplink(token.access_token);
      res.redirect(deeplink);
    } catch (err) {
      console.error("OAuth callback failed:", err);
      res
        .status(502)
        .send("Installation failed while talking to Zoom. Check the server logs and your credentials.");
    }
  });

  return router;
}

async function exchangeCode(code, redirectUri) {
  const { ZOOM_CLIENT_ID, ZOOM_CLIENT_SECRET } = process.env;
  const basic = Buffer.from(`${ZOOM_CLIENT_ID}:${ZOOM_CLIENT_SECRET}`).toString("base64");
  const body = new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: redirectUri });

  const res = await fetch(ZOOM_TOKEN_URL, {
    method: "POST",
    headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/x-www-form-urlencoded" },
    body,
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

function secret() {
  return process.env.SESSION_SECRET || "dev-only-insecure-secret";
}

function sign(value) {
  const mac = crypto.createHmac("sha256", secret()).update(value).digest("base64url");
  return `${value}.${mac}`;
}

function verify(value, signed) {
  const expected = sign(value);
  return (
    expected.length === signed.length &&
    crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signed))
  );
}

function parseCookie(header = "") {
  return Object.fromEntries(
    header
      .split(";")
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const i = part.indexOf("=");
        return [part.slice(0, i), decodeURIComponent(part.slice(i + 1))];
      })
  );
}
