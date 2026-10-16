import { test } from "node:test";
import assert from "node:assert/strict";
import { readClock } from "../public/clockReading.js";

const summer = new Date("2026-07-15T12:34:56Z"); // CEST, PDT
const winter = new Date("2026-01-15T00:04:56Z");

test("wall-clock time in the time zone", () => {
  const paris = readClock(summer, "Europe/Paris", "en-US");
  assert.deepEqual([paris.hour, paris.minute, paris.second], [14, 34, 56]);
  const kolkata = readClock(summer, "Asia/Kolkata", "en-US");
  assert.deepEqual([kolkata.hour, kolkata.minute], [18, 4]);
});

test("midnight is hour 0, not 24", () => {
  assert.equal(readClock(winter, "UTC", "en-US").hour, 0);
});

test("UTC offsets in minutes", () => {
  assert.equal(readClock(summer, "Europe/Paris").offsetMinutes, 120);
  assert.equal(readClock(winter, "Europe/Paris").offsetMinutes, 60);
  assert.equal(readClock(summer, "America/Los_Angeles").offsetMinutes, -420);
  assert.equal(readClock(summer, "Asia/Kolkata").offsetMinutes, 330);
  assert.equal(readClock(summer, "UTC").offsetMinutes, 0);
});

test("abbreviation and hour cycle follow the locale", () => {
  assert.equal(readClock(summer, "America/Los_Angeles", "en-US").abbreviation, "PDT");
  assert.equal(readClock(summer, "Europe/Paris", "en-US").prefers12Hour, true);
  assert.equal(readClock(summer, "Europe/Paris", "fr-FR").prefers12Hour, false);
});
