// Anonymous usage counters, stored in Workers Analytics Engine.
// A data point holds the event name and Cloudflare's timestamp, nothing about the user.
// Query them with the Analytics Engine SQL API (see README, "Install counts").
//
// Events written by /auth/callback:
//   install          the code exchange succeeded
//   install_denied   the user declined on Zoom's consent screen (or Zoom reported an error)
//   install_failed   the code exchange failed (reused or expired code, Zoom down)
//   install_no_code  the callback was opened without a code (includes bots and stray visits)
//   deeplink_failed  installed, but the redirect into the Zoom client could not be built

/** Counts one event. Never throws: statistics must not break the request they describe. */
export function countEvent(env, name) {
  try {
    env.EVENTS?.writeDataPoint({ indexes: [name], blobs: [name], doubles: [1] });
  } catch (err) {
    console.error(`Could not count "${name}":`, err);
  }
}
