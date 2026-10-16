import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { securityHeaders } from "./securityHeaders.js";
import { createOAuthRouter } from "./oauth.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

const port = Number(process.env.PORT || 3000);
const publicUrl = (process.env.PUBLIC_URL || `http://localhost:${port}`).replace(/\/$/, "");

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1); // ngrok / reverse proxy terminates TLS

app.use(securityHeaders);

// Zoom Apps SDK, served from node_modules so the CSP can stay `script-src 'self'`.
app.get("/vendor/zoom-sdk.js", (_req, res) => {
  res.type("application/javascript");
  res.sendFile(path.join(root, "node_modules/@zoom/appssdk/dist/sdk.es.js"));
});

app.use(express.static(path.join(root, "public"), { index: "index.html", extensions: ["html"] }));

app.use("/auth", createOAuthRouter({ publicUrl }));

app.get("/healthz", (_req, res) => res.json({ ok: true }));

app.listen(port, () => {
  console.log(`zoom-timezone-clock listening on http://localhost:${port}`);
  console.log(`Public URL (Home URL in Marketplace): ${publicUrl}`);
  console.log(`OAuth redirect URL:                  ${publicUrl}/auth/callback`);
  if (!process.env.ZOOM_CLIENT_ID || !process.env.ZOOM_CLIENT_SECRET) {
    console.warn("ZOOM_CLIENT_ID / ZOOM_CLIENT_SECRET are not set: /auth/install will not work.");
  }
});
