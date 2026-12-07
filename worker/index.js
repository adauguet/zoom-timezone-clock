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
        response = handleInstall(env, publicUrl);
        break;
      case "/auth/callback":
        response = await handleCallback(request, env, publicUrl);
        break;
      case "/healthz":
        response = Response.json({ ok: true });
        break;
      default:
        response = noStore(await env.ASSETS.fetch(withoutCacheCheck(request)));
    }
    return withSecurityHeaders(response);
  },
};

// Zoom's app panel kept an old styles.css after it changed. Never let it store the app's files,
// and always send the full file (never "304 Not Modified", which would let a stale copy that
// carries a current ETag stay in use). The files are small.
function withoutCacheCheck(request) {
  const headers = new Headers(request.headers);
  headers.delete("If-None-Match");
  headers.delete("If-Modified-Since");
  return new Request(request, { headers });
}

function noStore(response) {
  const out = new Response(response.body, response);
  out.headers.set("Cache-Control", "no-store");
  return out;
}
