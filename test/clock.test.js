import { test, mock } from "node:test";
import assert from "node:assert/strict";
import {
  formatTime,
  formatLabel,
  utcOffsetFor,
  cityFromTimeZone,
  abbreviationFor,
  startTicker,
} from "../public/clock.js";

const summer = new Date("2026-07-15T12:34:56Z"); // CEST, PDT
const winter = new Date("2026-01-15T00:04:56Z");

test("24-hour format", () => {
  assert.equal(formatTime(summer, { timeZone: "Europe/Paris", hour12: "false" }), "14:34");
  assert.equal(formatTime(summer, { timeZone: "Europe/Paris", hour12: "false", seconds: true }), "14:34:56");
  assert.equal(formatTime(winter, { timeZone: "UTC", hour12: "false" }), "00:04");
});

test("12-hour format", () => {
  assert.match(formatTime(summer, { timeZone: "America/Los_Angeles", hour12: "true", locale: "en-US" }), /^5:34\sAM$/);
  assert.match(formatTime(summer, { timeZone: "Asia/Kolkata", hour12: "true", locale: "en-US" }), /^6:04\sPM$/);
});

test("UTC offsets", () => {
  assert.equal(utcOffsetFor(summer, "Europe/Paris"), "UTC+2");
  assert.equal(utcOffsetFor(winter, "Europe/Paris"), "UTC+1");
  assert.equal(utcOffsetFor(summer, "America/Los_Angeles"), "UTC-7");
  assert.equal(utcOffsetFor(summer, "Asia/Kolkata"), "UTC+5:30");
  assert.equal(utcOffsetFor(summer, "UTC"), "UTC");
});

test("city names", () => {
  assert.equal(cityFromTimeZone("Europe/Paris"), "Paris");
  assert.equal(cityFromTimeZone("America/Argentina/Buenos_Aires"), "Buenos Aires");
  assert.equal(cityFromTimeZone("UTC"), "UTC");
});

test("labels", () => {
  assert.equal(formatLabel(summer, { timeZone: "Europe/Paris", label: "none" }), "");
  assert.equal(formatLabel(summer, { timeZone: "Europe/Paris", label: "city" }), "Paris");
  assert.equal(formatLabel(summer, { timeZone: "Europe/Paris", label: "city-offset" }), "Paris · UTC+2");
  assert.equal(abbreviationFor(summer, "America/Los_Angeles", "en-US"), "PDT");
});

test("turning seconds on starts ticking right away, not at the next minute", () => {
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: new Date("2026-07-15T12:34:10Z") });
  try {
    const settings = { hour12: "false", seconds: false, label: "none" };
    const timeEl = { textContent: "" };
    const ticker = startTicker({ timeEl, labelEl: { textContent: "" }, getSettings: () => settings, timeZone: "UTC" });
    assert.equal(timeEl.textContent, "12:34");

    settings.seconds = true;
    ticker.refresh();
    assert.equal(timeEl.textContent, "12:34:10");
    mock.timers.tick(1020);
    assert.equal(timeEl.textContent, "12:34:11");
    mock.timers.tick(1000);
    assert.equal(timeEl.textContent, "12:34:12");

    ticker.stop();
  } finally {
    mock.timers.reset();
  }
});
