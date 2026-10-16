// Cloudflare Worker: production host for the app.
// Serves public/ as static assets, adds the headers Zoom requires, and handles the
// OAuth install flow. Also used for local development (`npm run dev`).
import { withSecurityHeaders } from "./securityHeaders.js";
import { handleInstall, handleCallback } from "./oauth.js";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const publicUrl = (env.PUBLIC_URL || url.origin).replace(/\/$/, "");

    let response;
    switch (url.pathname) {
      case "/auth/install":
        response = await handleInstall(env, publicUrl);
        break;
      case "/auth/callback":
        response = await handleCallback(request, env, publicUrl);
        break;
      case "/healthz":
        response = Response.json({ ok: true });
        break;
      default:
        response = await env.ASSETS.fetch(request);
    }
    return withSecurityHeaders(response);
  },
};
