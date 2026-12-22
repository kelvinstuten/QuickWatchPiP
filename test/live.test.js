import test from 'node:test';
import assert from 'node:assert/strict';
import { nextAlerts, canBeLive, readYouTubePage, checkLive } from '../live.js';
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

const NOW = Date.parse('2026-12-22T12:00:00Z');
const page = (details) => `<script>{"playabilityStatus":{"status":"OK"},${details}}</script>`;

test('a YouTube page: live, upcoming, ordinary, ended and deleted', () => {
  assert.deepEqual(readYouTubePage(page('"isLiveContent":true,"isLiveNow":true'), NOW), { live: true, neverLive: false });
  assert.deepEqual(readYouTubePage(page('"isLiveContent":true,"isLiveNow":false'), NOW), { live: false, neverLive: false });
  assert.deepEqual(readYouTubePage(page('"isLiveContent":false'), NOW), { live: false, neverLive: true });
  const until = (end) => page(`"isLiveContent":true,"isLiveNow":false,"endTimestamp":"${end}"`);
  assert.equal(readYouTubePage(until('2026-05-20T02:11:23+00:00'), NOW).neverLive, true);
  assert.equal(readYouTubePage(until('2027-01-01T00:00:00+00:00'), NOW).neverLive, false);
  assert.deepEqual(readYouTubePage('{"playabilityStatus":{"status":"ERROR"}}', NOW), { live: false, neverLive: true });
});

test('a page that is not a video page gives no answer', () => {
  assert.throws(() => readYouTubePage('<title>Before you continue to YouTube</title>', NOW));
});

test('a server error is unknown: not live, not offline, not cached', async (t) => {
  let cached;
  globalThis.chrome = { storage: { session: { get: async () => ({}), set: async (items) => { cached = items.liveCache; } } } };
  t.mock.method(globalThis, 'fetch', async (url) => ({ ok: false, status: 503, url, text: async () => '' }));
  const results = await checkLive(['https://www.twitch.tv/alpha', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ']);
  assert.equal(results.size, 0);
  assert.deepEqual(cached, {});
});
