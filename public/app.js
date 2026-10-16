import zoomSdk from "/vendor/zoom-sdk.js";
import { runSidebar } from "/sidebar.js";
import { runCamera } from "/camera.js";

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
];

async function main() {
  let config;
  try {
    config = await zoomSdk.config({ capabilities: CAPABILITIES, timeout: 10_000 });
  } catch (err) {
    // Not inside the Zoom client (plain browser): show the panel in preview mode.
    console.warn("zoomSdk.config failed, running in browser preview mode", err);
    if (new URLSearchParams(location.search).get("view") === "camera") {
      // `/?view=camera` previews the on-video overlay on a placeholder background.
      document.body.dataset.context = "preview-camera";
      runCamera({ zoomSdk: null, config: null });
    } else {
      document.body.dataset.context = "preview";
      runSidebar({ zoomSdk: null, config: null });
    }
    return;
  }

  document.body.dataset.context = config.runningContext;
  console.log("Zoom Apps SDK configured", config);

  switch (config.runningContext) {
    case "inCamera":
      runCamera({ zoomSdk, config });
      break;
    case "inMeeting":
    case "inWebinar":
    case "inCollaborate":
      runSidebar({ zoomSdk, config });
      break;
    default:
      // e.g. inMainClient (opened outside a meeting)
      runSidebar({ zoomSdk, config, outsideMeeting: true });
  }
}

window.addEventListener("load", main);
