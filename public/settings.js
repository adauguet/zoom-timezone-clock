// Overlay settings shared between the sidebar webview and the camera webview.
// They are persisted in localStorage (same origin for both webviews) and also pushed
// live from the sidebar to the camera webview through zoomSdk.postMessage.

export const STORAGE_KEY = "zoom-timezone-clock.settings.v1";

export const DEFAULT_SETTINGS = Object.freeze({
  position: "top-right",
  hour12: "auto", // "auto" | "true" | "false"
  label: "city", // "city" | "abbr" | "offset" | "city-offset" | "none"
  size: "m", // "s" | "m" | "l"
  seconds: false,
  mirror: false,
});

const ALLOWED = {
  position: ["top-right", "top-left", "bottom-right", "bottom-left"],
  hour12: ["auto", "true", "false"],
  label: ["city", "abbr", "offset", "city-offset", "none"],
  size: ["s", "m", "l"],
};

export function sanitizeSettings(input) {
  const out = { ...DEFAULT_SETTINGS };
  if (!input || typeof input !== "object") return out;
  for (const key of Object.keys(ALLOWED)) {
    if (ALLOWED[key].includes(input[key])) out[key] = input[key];
  }
  if (typeof input.seconds === "boolean") out.seconds = input.seconds;
  if (typeof input.mirror === "boolean") out.mirror = input.mirror;
  return out;
}

export function loadSettings() {
  try {
    return sanitizeSettings(JSON.parse(localStorage.getItem(STORAGE_KEY) || "null"));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitizeSettings(settings)));
  } catch {
    /* storage unavailable: live messages still work */
  }
}
