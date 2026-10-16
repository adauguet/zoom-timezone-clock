// Runs in the meeting sidebar (inMeeting / inWebinar) and in the plain-browser preview.
import { loadSettings, saveSettings, sanitizeSettings } from "/settings.js";
import { detectTimeZone, startTicker } from "/clock.js";

export function runSidebar({ zoomSdk, config, outsideMeeting = false }) {
  const $ = (id) => document.getElementById(id);
  const panel = $("panel");
  panel.hidden = false;

  const timeZone = detectTimeZone();
  $("tz-name").textContent = timeZone;

  let settings = loadSettings();
  let overlayRunning = false;

  // ---- settings controls ----
  const controls = {
    position: $("opt-position"),
    hour12: $("opt-hour12"),
    label: $("opt-label"),
    size: $("opt-size"),
    seconds: $("opt-seconds"),
    mirror: $("opt-mirror"),
  };

  function fillControls() {
    controls.position.value = settings.position;
    controls.hour12.value = settings.hour12;
    controls.label.value = settings.label;
    controls.size.value = settings.size;
    controls.seconds.checked = settings.seconds;
    controls.mirror.checked = settings.mirror;
  }

  function readControls() {
    return sanitizeSettings({
      position: controls.position.value,
      hour12: controls.hour12.value,
      label: controls.label.value,
      size: controls.size.value,
      seconds: controls.seconds.checked,
      mirror: controls.mirror.checked,
    });
  }

  async function onSettingsChanged() {
    settings = readControls();
    saveSettings(settings);
    ticker.refresh();
    if (zoomSdk && overlayRunning) {
      try {
        await zoomSdk.postMessage({ type: "settings", settings });
      } catch (err) {
        showStatus("warn", `Could not update the overlay: ${describe(err)}`);
      }
    }
  }

  fillControls();
  Object.values(controls).forEach((el) => el.addEventListener("change", onSettingsChanged));

  // ---- live preview ----
  const ticker = startTicker({
    timeEl: $("preview-time"),
    labelEl: $("preview-label"),
    badgeEl: $("preview-badge"),
    getSettings: () => settings,
    timeZone,
  });
  startTicker({
    timeEl: $("preview-clock"),
    labelEl: document.createElement("span"),
    getSettings: () => ({ ...settings, seconds: true }),
    timeZone,
  });

  // ---- start / stop ----
  const btnStart = $("btn-start");
  const btnStop = $("btn-stop");

  function setRunning(running) {
    overlayRunning = running;
    btnStart.hidden = running;
    btnStop.hidden = !running;
  }

  btnStart.addEventListener("click", async () => {
    if (!zoomSdk) {
      showStatus("warn", "Open this app inside a Zoom meeting to put the clock on your video.");
      return;
    }
    btnStart.disabled = true;
    try {
      await zoomSdk.runRenderingContext({ view: "camera" });
      setRunning(true);
      showStatus("ok", "Your local time is now shown on your video for everyone in the meeting.");
    } catch (err) {
      showStatus("err", `Could not start the overlay: ${describe(err)}`);
    } finally {
      btnStart.disabled = false;
    }
  });

  btnStop.addEventListener("click", async () => {
    btnStop.disabled = true;
    try {
      await zoomSdk.closeRenderingContext();
      setRunning(false);
      showStatus("ok", "Clock removed from your video.");
    } catch (err) {
      showStatus("err", `Could not stop the overlay: ${describe(err)}`);
    } finally {
      btnStop.disabled = false;
    }
  });

  // Keep the buttons in sync if the rendering context changes for another reason.
  if (zoomSdk) {
    zoomSdk.onRunningContextChange((event) => {
      console.log("onRunningContextChange", event);
    });
  }

  // ---- status / environment messages ----
  if (!zoomSdk) {
    showStatus(
      "warn",
      "Browser preview: the Zoom Apps SDK is not available here. Install the app and open it from a Zoom meeting."
    );
    btnStart.textContent = "Available inside a Zoom meeting";
  } else if (outsideMeeting) {
    showStatus("warn", "Join a meeting, then open this app from the Apps panel to show your clock on your video.");
    btnStart.disabled = true;
  } else if (config?.unsupportedApis?.length) {
    showStatus(
      "err",
      `This Zoom client does not support: ${config.unsupportedApis.join(", ")}. Update Zoom to 5.10.6 or newer.`
    );
  }

  $("footer").textContent = config
    ? `Zoom ${config.clientVersion} · ${config.product || "desktop"} · ${config.runningContext}`
    : "Not running inside Zoom";

  function showStatus(kind, text) {
    const el = $("status");
    el.dataset.kind = kind;
    el.textContent = text;
  }
}

function describe(err) {
  if (!err) return "unknown error";
  if (typeof err === "string") return err;
  return err.message || (err.code ? `error ${err.code}` : JSON.stringify(err));
}
