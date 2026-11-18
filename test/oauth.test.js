import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { handleInstall, handleCallback, isZoomUrl } from "../worker/oauth.js";

const env = { ZOOM_CLIENT_ID: "client-id", ZOOM_CLIENT_SECRET: "client-secret" };
const publicUrl = "https://timezoneclock.app";
const realFetch = globalThis.fetch;
const realConsoleError = console.error;

afterEach(() => {
  globalThis.fetch = realFetch;
  console.error = realConsoleError;
});

function callback(query) {
  return handleCallback(new Request(`${publicUrl}/auth/callback${query}`), env, publicUrl);
}

// Fakes Zoom's token and deep link endpoints.
function fakeZoom({ tokenStatus = 200, deeplink = "zoommtg://zoom.us/launch?x=1" } = {}) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    if (url === "https://zoom.us/oauth/token") {
      return tokenStatus === 200
        ? Response.json({ access_token: "token" })
        : new Response("invalid code", { status: tokenStatus });
    }
    return Response.json({ deeplink });
  };
  console.error = () => {};
  return calls;
}

test("install redirects to Zoom's consent screen", () => {
  const res = handleInstall(env, publicUrl);
  assert.equal(res.status, 302);
  const location = new URL(res.headers.get("Location"));
  assert.equal(location.origin + location.pathname, "https://zoom.us/oauth/authorize");
  assert.equal(location.searchParams.get("client_id"), "client-id");
  assert.equal(location.searchParams.get("redirect_uri"), "https://timezoneclock.app/auth/callback");
});

test("callback without our state (Marketplace install) deep-links into Zoom", async () => {
  const calls = fakeZoom();
  const res = await callback("?code=abc");
  assert.equal(res.status, 302);
  assert.equal(res.headers.get("Location"), "zoommtg://zoom.us/launch?x=1");
  const body = new URLSearchParams(calls[0].init.body);
  assert.equal(body.get("code"), "abc");
  assert.equal(body.get("redirect_uri"), "https://timezoneclock.app/auth/callback");
});

test("callback with an unknown state still deep-links into Zoom", async () => {
  fakeZoom();
  const res = await callback("?code=abc&state=from-zoom");
  assert.equal(res.status, 302);
});

test("a failed code exchange shows the installed page", async () => {
  fakeZoom({ tokenStatus: 400 });
  const res = await callback("?code=used-already");
  assert.equal(res.status, 200);
  assert.match(await res.text(), /Timezone Clock is installed/);
});

test("a deep link outside Zoom is never followed", async () => {
  fakeZoom({ deeplink: "https://evil.example/" });
  const res = await callback("?code=abc");
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("Location"), null);
});

test("denied consent shows the cancelled page without echoing Zoom's error", async () => {
  const calls = fakeZoom();
  const res = await callback("?error=access_denied&error_description=%3Cscript%3E");
  assert.equal(res.status, 400);
  const html = await res.text();
  assert.match(html, /Installation cancelled/);
  assert.doesNotMatch(html, /script|access_denied/);
  assert.equal(calls.length, 0);
});

test("a callback without a code links back to the install", async () => {
  const res = await callback("");
  assert.equal(res.status, 400);
  assert.match(await res.text(), /href="\/auth\/install"/);
});

test("only Zoom URLs count as deep links", () => {
  assert.ok(isZoomUrl("zoommtg://zoom.us/launch"));
  assert.ok(isZoomUrl("zoomus://zoom.us/launch"));
  assert.ok(isZoomUrl("https://us05web.zoom.us/launch"));
  assert.ok(isZoomUrl("https://zoom.us/launch"));
  assert.ok(!isZoomUrl("https://zoom.us.evil.example/"));
  assert.ok(!isZoomUrl("https://evilzoom.us/"));
  assert.ok(!isZoomUrl("http://zoom.us/"));
  assert.ok(!isZoomUrl("javascript:alert(1)"));
  assert.ok(!isZoomUrl("not a url"));
});

// Stands in for the Workers Analytics Engine binding.
function fakeEvents() {
  const points = [];
  return { points, writeDataPoint: (point) => points.push(point) };
}

function callbackWith(extraEnv, query) {
  return handleCallback(new Request(`${publicUrl}/auth/callback${query}`), { ...env, ...extraEnv }, publicUrl);
}

test("a successful install is counted once, with no user data", async () => {
  fakeZoom();
  const EVENTS = fakeEvents();
  await callbackWith({ EVENTS }, "?code=abc&state=from-zoom");
  assert.deepEqual(EVENTS.points, [{ indexes: ["install"], blobs: ["install"], doubles: [1] }]);
});

const names = (EVENTS) => EVENTS.points.map((point) => point.blobs[0]);

test("failed, denied and empty callbacks are counted under their own names", async () => {
  const EVENTS = fakeEvents();
  fakeZoom({ tokenStatus: 400 });
  await callbackWith({ EVENTS }, "?code=used-already");
  await callbackWith({ EVENTS }, "?error=access_denied");
  await callbackWith({ EVENTS }, "");
  assert.deepEqual(names(EVENTS), ["install_failed", "install_denied", "install_no_code"]);
});

test("a deep link failure after a successful exchange still counts the install", async () => {
  const EVENTS = fakeEvents();
  fakeZoom({ deeplink: "https://evil.example/" });
  await callbackWith({ EVENTS }, "?code=abc");
  assert.deepEqual(names(EVENTS), ["install", "deeplink_failed"]);
});

test("a counting failure does not break the install", async () => {
  fakeZoom();
  const EVENTS = {
    writeDataPoint() {
      throw new Error("analytics down");
    },
  };
  const res = await callbackWith({ EVENTS }, "?code=abc");
  assert.equal(res.status, 302);
});
