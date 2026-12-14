import test from 'node:test';
import assert from 'node:assert/strict';
import { nextAlerts, canBeLive } from '../live.js';
import { parseVideo } from '../video.js';

const A = 'https://www.twitch.tv/alpha';
const B = 'https://www.twitch.tv/bravo';
const C = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
const results = (entries) => new Map(Object.entries(entries));

test('the very first check only notes who is live', () => {
  assert.deepEqual(nextAlerts(undefined, [A, B], results({ [A]: true, [B]: false }), false), { live: [A], fresh: [] });
});

test('a favourite that goes live counts as new until the popup is opened', () => {
  let state = { live: [A], fresh: [] };
  state = nextAlerts(state, [A, B, C], results({ [A]: true, [B]: true, [C]: false }), false);
  assert.deepEqual(state, { live: [A, B], fresh: [B] });
  // Still live at the next check: still new, and C joins.
  state = nextAlerts(state, [A, B, C], results({ [A]: true, [B]: true, [C]: true }), false);
  assert.deepEqual(state, { live: [A, B, C], fresh: [B, C] });
  // Opening the popup: seen.
  state = nextAlerts(state, [A, B, C], results({ [A]: true, [B]: true, [C]: true }), true);
  assert.deepEqual(state, { live: [A, B, C], fresh: [] });
  // Nobody new: no number.
  state = nextAlerts(state, [A, B, C], results({ [A]: true, [B]: true, [C]: true }), false);
  assert.deepEqual(state.fresh, []);
});

test('going offline drops a favourite from the number', () => {
  const state = nextAlerts({ live: [A, B], fresh: [B] }, [A, B], results({ [A]: true, [B]: false }), false);
  assert.deepEqual(state, { live: [A], fresh: [] });
});

test('a failed check keeps the previous status instead of counting it as new again', () => {
  const state = nextAlerts({ live: [A], fresh: [] }, [A, B], results({ [B]: false }), false);
  assert.deepEqual(state, { live: [A], fresh: [] });
});

test('removed favourites disappear from the state', () => {
  const state = nextAlerts({ live: [A, B], fresh: [B] }, [A], results({ [A]: true }), false);
  assert.deepEqual(state, { live: [A], fresh: [] });
});

test('only Twitch channels and YouTube videos can be live', () => {
  assert.equal(canBeLive(parseVideo(A)), true);
  assert.equal(canBeLive(parseVideo(C)), true);
  assert.equal(canBeLive(parseVideo('https://www.twitch.tv/videos/123456')), false);
  assert.equal(canBeLive(parseVideo('https://open.spotify.com/track/5UqCQaDshqbIk3pkhy4Pjg')), false);
});
