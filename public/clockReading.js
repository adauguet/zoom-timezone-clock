// Reads the wall-clock time in a time zone with the browser's Intl API.
// Elm can't access IANA time zones, so JS sends it a "reading" every second and Elm
// formats everything shown on screen (see src/Clock.elm).

export function detectTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

const formatters = new Map();

function formatter(key, locale, options) {
  if (!formatters.has(key)) formatters.set(key, new Intl.DateTimeFormat(locale, options));
  return formatters.get(key);
}

function part(parts, type) {
  return parts.find((p) => p.type === type)?.value;
}

/**
 * @returns {{hour: number, minute: number, second: number, offsetMinutes: number,
 *            abbreviation: string, prefers12Hour: boolean}}
 */
export function readClock(date, timeZone, locale = undefined) {
  const time = formatter(`time:${timeZone}`, "en-US", {
    timeZone,
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);

  // "GMT+05:30", "GMT-07:00", or just "GMT" for UTC.
  const longOffset = part(
    formatter(`offset:${timeZone}`, "en-US", { timeZone, timeZoneName: "longOffset" }).formatToParts(date),
    "timeZoneName"
  );
  const m = /^GMT([+-])(\d{2}):(\d{2})$/.exec(longOffset || "");
  const offsetMinutes = m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0;

  const abbreviation =
    part(
      formatter(`abbr:${timeZone}:${locale}`, locale, { timeZone, timeZoneName: "short" }).formatToParts(date),
      "timeZoneName"
    ) || "";

  return {
    hour: Number(part(time, "hour")) % 24, // some engines render midnight as 24
    minute: Number(part(time, "minute")),
    second: Number(part(time, "second")),
    offsetMinutes,
    abbreviation,
    prefers12Hour: formatter(`h12:${locale}`, locale, { hour: "numeric" }).resolvedOptions().hour12 === true,
  };
}

/** Calls `onReading` now and then on every second boundary. Returns a stop function. */
export function startClock(timeZone, onReading) {
  let timer = null;
  const tick = () => {
    onReading(readClock(new Date(), timeZone));
    timer = setTimeout(tick, 1000 - (Date.now() % 1000) + 20);
  };
  tick();
  return () => clearTimeout(timer);
}
