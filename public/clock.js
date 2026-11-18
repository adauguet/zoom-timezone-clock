// Time formatting helpers. Pure functions so they can be unit-tested in Node.

export function detectTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

/** "Europe/Paris" -> "Paris", "America/Argentina/Buenos_Aires" -> "Buenos Aires" */
export function cityFromTimeZone(timeZone) {
  const last = timeZone.split("/").pop() || timeZone;
  return last.replace(/_/g, " ");
}

/** e.g. "CEST", "GMT+5:30", "PDT" */
export function abbreviationFor(date, timeZone, locale = undefined) {
  const parts = new Intl.DateTimeFormat(locale, { timeZone, timeZoneName: "short" }).formatToParts(date);
  return parts.find((p) => p.type === "timeZoneName")?.value || "";
}

/** e.g. "UTC+2", "UTC-7", "UTC+5:30", "UTC" */
export function utcOffsetFor(date, timeZone) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" }).formatToParts(date);
  const raw = parts.find((p) => p.type === "timeZoneName")?.value || "GMT";
  const m = /^GMT([+-])(\d{2}):(\d{2})$/.exec(raw);
  if (!m) return "UTC";
  const [, sign, hh, mm] = m;
  if (hh === "00" && mm === "00") return "UTC";
  const hours = String(Number(hh));
  return mm === "00" ? `UTC${sign}${hours}` : `UTC${sign}${hours}:${mm}`;
}

export function formatTime(date, { timeZone, hour12 = "auto", seconds = false, locale = undefined } = {}) {
  const options = { timeZone, hour: "numeric", minute: "2-digit" };
  if (seconds) options.second = "2-digit";
  if (hour12 === "true") options.hour12 = true;
  if (hour12 === "false") {
    options.hour12 = false;
    options.hour = "2-digit";
  }
  let text = new Intl.DateTimeFormat(locale, options).format(date);
  // Some engines render midnight as "24:00" with hour12=false; normalise to "00:00".
  if (hour12 === "false") text = text.replace(/^24:/, "00:");
  return text;
}

export function formatLabel(date, { timeZone, label = "city" } = {}) {
  switch (label) {
    case "none":
      return "";
    case "abbr":
      return abbreviationFor(date, timeZone);
    case "offset":
      return utcOffsetFor(date, timeZone);
    case "city-offset":
      return `${cityFromTimeZone(timeZone)} · ${utcOffsetFor(date, timeZone)}`;
    case "city":
    default:
      return cityFromTimeZone(timeZone);
  }
}

/**
 * Keeps a badge element's time and label up to date.
 * Returns a function that stops the ticker.
 */
export function startTicker({ timeEl, labelEl, badgeEl, getSettings, timeZone }) {
  let timer = null;

  function render() {
    const settings = getSettings();
    const now = new Date();
    timeEl.textContent = formatTime(now, { timeZone, hour12: settings.hour12, seconds: settings.seconds });
    labelEl.textContent = formatLabel(now, { timeZone, label: settings.label });
    if (badgeEl) {
      badgeEl.dataset.position = settings.position;
      badgeEl.dataset.size = settings.size;
    }
  }

  function schedule() {
    const settings = getSettings();
    const now = Date.now();
    // Wake exactly on the next second (or minute) boundary so the display never lags.
    const period = settings.seconds ? 1000 : 60_000;
    const delay = period - (now % period) + 20;
    timer = setTimeout(() => {
      render();
      schedule();
    }, delay);
  }

  // Also used when settings change: the pending wake-up may be a minute away while
  // the new settings ask for seconds, so it has to be rescheduled.
  function refresh() {
    clearTimeout(timer);
    render();
    schedule();
  }

  refresh();

  return {
    refresh,
    stop() {
      clearTimeout(timer);
    },
  };
}
