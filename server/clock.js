// Central clock. All "now" values go through here so that the server - never the
// client - decides what day it is (anti-cheat), and so dev tools can time-travel.
let offsetMs = 0;
module.exports = {
  now: () => new Date(Date.now() + offsetMs),
  advance: (ms) => { offsetMs += ms; return offsetMs; },
  reset: () => { offsetMs = 0; },
  offset: () => offsetMs,
};
