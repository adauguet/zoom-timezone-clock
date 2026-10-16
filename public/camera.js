// Runs in the `inCamera` running context: this webview is composited on top of the
// user's own camera feed and streamed to every other participant.
import { loadSettings, sanitizeSettings, saveSettings } from "/settings.js";
import { detectTimeZone, startTicker } from "/clock.js";

const FALLBACK = { width: 1280, height: 720 };

export async function runCamera({ zoomSdk, config }) {
  const overlay = document.getElementById("overlay");
  overlay.hidden = false;

  let settings = loadSettings();
  const timeZone = detectTimeZone();

  const ticker = startTicker({
    timeEl: document.getElementById("clock-time"),
    labelEl: document.getElementById("clock-label"),
    badgeEl: document.getElementById("clock-badge"),
    getSettings: () => settings,
    timeZone,
  });

  if (!zoomSdk) return; // browser preview: nothing to composite

  const size = {
    width: config?.media?.renderTarget?.width || FALLBACK.width,
    height: config?.media?.renderTarget?.height || FALLBACK.height,
  };

  const me = await zoomSdk.getUserContext();

  async function drawLayers() {
    // Layer 1: my camera, full frame. Layer 2: this transparent page.
    await zoomSdk.drawParticipant({
      participantUUID: me.participantUUID,
      x: 0,
      y: 0,
      width: size.width,
      height: size.height,
      zIndex: 1,
      cameraModeMirroring: settings.mirror,
    });
    await zoomSdk.drawWebView({
      webviewId: "camera",
      x: 0,
      y: 0,
      width: size.width,
      height: size.height,
      zIndex: 2,
    });
  }

  try {
    await drawLayers();
  } catch (err) {
    console.error("Failed to draw camera layers", err);
  }

  // Live settings changes from the sidebar.
  zoomSdk.onMessage((event) => {
    let payload = event?.payload;
    try {
      if (typeof payload === "string") payload = JSON.parse(payload);
    } catch {
      return;
    }
    if (payload?.type !== "settings") return;

    const previousMirror = settings.mirror;
    settings = sanitizeSettings(payload.settings);
    saveSettings(settings);
    ticker.refresh();
    if (settings.mirror !== previousMirror) {
      drawLayers().catch((err) => console.error("Failed to redraw participant", err));
    }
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
