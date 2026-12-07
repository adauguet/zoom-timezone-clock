// Bootstrap: configures the Zoom Apps SDK, starts the Elm app (src/Main.elm, compiled to
// /elm.js) and connects its ports to the SDK, localStorage and the clock.
import zoomSdk from "/vendor/zoom-sdk.js";
import { detectTimeZone, readClock, startClock } from "/clockReading.js";

// Every API/event used anywhere in the app must be declared here, and enabled on the
// Marketplace app under Features > Zoom App SDK.
export const CAPABILITIES = [
  "getUserContext",
  "runRenderingContext",
  "closeRenderingContext",
  "drawParticipant",
  "drawWebView",
  "postMessage",
  "onMessage",
  "onMyMediaChange",
  "onRunningContextChange",
  "sendAppToBackground",
];

// Nice-to-have APIs: the app works without them, so a client that lacks them is not reported
// to the user as unsupported.
const OPTIONAL_CAPABILITIES = ["sendAppToBackground"];

// Settings live in localStorage (same origin for the sidebar and camera webviews).
const STORAGE_KEY = "zoom-timezone-clock.settings.v1";

const CAMERA_FALLBACK_SIZE = { width: 1280, height: 720 };

function loadSettings() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
  } catch {
    return null; // Elm falls back to the defaults
  }
}

function saveSettings(settings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    /* storage unavailable: live messages still work */
  }
}

function describe(err) {
  if (!err) return "unknown error";
  if (typeof err === "string") return err;
  return err.message || (err.code ? `error ${err.code}` : JSON.stringify(err));
}

async function main() {
  let config = null;
  let context;
  try {
    config = await zoomSdk.config({ capabilities: CAPABILITIES, timeout: 10_000 });
    context = config.runningContext;
    console.log("Zoom Apps SDK configured", config);
  } catch (err) {
    // Not inside the Zoom client (plain browser): preview mode.
    // `/?view=camera` previews the on-video overlay on a placeholder background.
    console.warn("zoomSdk.config failed, running in browser preview mode", err);
    context = new URLSearchParams(location.search).get("view") === "camera" ? "preview-camera" : "preview";
  }
  document.body.dataset.context = context; // styles.css keys off this (e.g. transparent inCamera)

  const timeZone = detectTimeZone();
  const app = window.Elm.Main.init({
    node: document.getElementById("app"),
    flags: {
      context,
      timeZone,
      settings: loadSettings(),
      reading: readClock(new Date(), timeZone),
      zoom: config && {
        clientVersion: config.clientVersion,
        product: config.product,
        runningContext: config.runningContext,
        unsupportedApis: (config.unsupportedApis || []).filter((api) => !OPTIONAL_CAPABILITIES.includes(api)),
        openedBy: config.launchContext?.openBy ?? null, // "user", "uiToggleAuto", "apiAuto", "deeplink"
      },
    },
  });

  app.ports.saveSettings.subscribe(saveSettings);
  startClock(timeZone, (reading) => app.ports.clockTick.send(reading));

  if (!config) return;
  if (context === "inCamera") connectCamera(app, config);
  else connectSidebar(app, config);
}

// Sidebar: start/stop Camera Mode and push settings to the running overlay.
function connectSidebar(app, config) {
  const report = (action, error = null) => app.ports.overlayResult.send({ action, error });

  // When Zoom auto-opened the app and the clock started, close the panel: the clock keeps running.
  app.ports.hideApp.subscribe(async () => {
    if ((config.unsupportedApis || []).includes("sendAppToBackground")) return;
    try {
      await zoomSdk.sendAppToBackground();
    } catch (err) {
      console.warn("sendAppToBackground failed", err); // the panel just stays open
    }
  });

  app.ports.startOverlay.subscribe(async () => {
    try {
      await zoomSdk.runRenderingContext({ view: "camera" });
      report("start");
    } catch (err) {
      report("start", describe(err));
    }
  });

  app.ports.stopOverlay.subscribe(async () => {
    try {
      await zoomSdk.closeRenderingContext();
      report("stop");
    } catch (err) {
      report("stop", describe(err));
    }
  });

  app.ports.sendSettingsToOverlay.subscribe(async (settings) => {
    try {
      await zoomSdk.postMessage({ type: "settings", settings });
    } catch (err) {
      report("update", describe(err));
    }
  });

  zoomSdk.onRunningContextChange((event) => console.log("onRunningContextChange", event));
}

// Camera: this webview is composited on top of the user's own camera feed and streamed
// to every other participant.
function connectCamera(app, config) {
  const size = {
    width: config.media?.renderTarget?.width || CAMERA_FALLBACK_SIZE.width,
    height: config.media?.renderTarget?.height || CAMERA_FALLBACK_SIZE.height,
  };
  let mirror = false;
  let me = null;

  async function drawLayers() {
    me ??= await zoomSdk.getUserContext();
    // Layer 1: my camera, full frame. Layer 2: this transparent page.
    await zoomSdk.drawParticipant({
      participantUUID: me.participantUUID,
      x: 0,
      y: 0,
      width: size.width,
      height: size.height,
      zIndex: 1,
      cameraModeMirroring: mirror,
    });
    await zoomSdk.drawWebView({ webviewId: "camera", x: 0, y: 0, width: size.width, height: size.height, zIndex: 2 });
  }

  // Elm asks for a draw on start and whenever the mirror setting changes.
  app.ports.drawCamera.subscribe((nextMirror) => {
    mirror = nextMirror;
    drawLayers().catch((err) => console.error("Failed to draw camera layers", err));
  });

  // Live settings changes from the sidebar.
  zoomSdk.onMessage((event) => {
    let payload = event?.payload;
    try {
      if (typeof payload === "string") payload = JSON.parse(payload);
    } catch {
      return;
    }
    if (payload?.type === "settings") app.ports.settingsReceived.send(payload.settings ?? null);
  });

  // If the camera resolution changes (e.g. switching from 720p to 1080p), redraw.
  zoomSdk.onMyMediaChange((event) => {
    const video = event?.media?.video;
    if (video?.width && video?.height && (video.width !== size.width || video.height !== size.height)) {
      size.width = video.width;
      size.height = video.height;
      drawLayers().catch((err) => console.error("Failed to redraw after media change", err));
    }
  });
}

window.addEventListener("load", main);
