import test from 'node:test';
import assert from 'node:assert/strict';
import { nextAlerts, canBeLive, readYouTubePage, checkLive, YOUTUBE_BACKGROUND_MS, mapLimit } from '../live.js';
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
  assert.deepEqual(readYouTubePage(page('"isLiveContent":true,"isLiveNow":true'), false, NOW), { live: true, neverLive: false });
  assert.deepEqual(readYouTubePage(page('"isLiveContent":true,"isLiveNow":false'), false, NOW), { live: false, neverLive: false });
  assert.deepEqual(readYouTubePage(page('"isLiveContent":false'), false, NOW), { live: false, neverLive: true });
  const until = (end) => page(`"isLiveContent":true,"isLiveNow":false,"endTimestamp":"${end}"`);
  assert.equal(readYouTubePage(until('2026-05-20T02:11:23+00:00'), false, NOW).neverLive, true);
  assert.equal(readYouTubePage(until('2027-01-01T00:00:00+00:00'), false, NOW).neverLive, false);
  assert.deepEqual(readYouTubePage('{"playabilityStatus":{"status":"ERROR"}}', false, NOW), { live: false, neverLive: true });
});

test('a page that is not a video page gives no answer', () => {
  assert.throws(() => readYouTubePage('<title>Before you continue to YouTube</title>', false, NOW));
});

test('a server error is unknown: not live, not offline, not cached', async (t) => {
  let cached;
  globalThis.chrome = { storage: { session: { get: async () => ({}), set: async (items) => { cached = items.liveCache; } } } };
  t.mock.method(globalThis, 'fetch', async (url) => ({ ok: false, status: 503, url, text: async () => '' }));
  const results = await checkLive(['https://www.twitch.tv/alpha', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ']);
  assert.equal(results.size, 0);
  assert.equal(cached, undefined);
});

test('a live page that only says "isLive"', () => {
  assert.equal(readYouTubePage(page('"isLive":true,"isLiveContent":true'), false, NOW).live, true);
});

test("a channel's /live page: live, a planned or ended stream, the channel page, or no answer", () => {
  const offline = { live: false, neverLive: false };
  assert.deepEqual(readYouTubePage(page('"isLive":true,"isLiveContent":true'), true, NOW), { live: true, neverLive: false });
  assert.deepEqual(readYouTubePage(page('"isLiveContent":true,"isUpcoming":true'), true, NOW), offline);
  assert.deepEqual(readYouTubePage(page('"isLiveContent":true,"endTimestamp":"2026-05-20T02:11:23+00:00"'), true, NOW), offline);
  assert.deepEqual(readYouTubePage('<link rel="canonical" href="https://www.youtube.com/channel/UCSJ4gkVC6NrvII8umztf0Ow">', true, NOW), offline);
  assert.throws(() => readYouTubePage('<title>Before you continue to YouTube</title>', true, NOW));
});

test('the background check fetches YouTube less often than Twitch', async (t) => {
  const twitch = 'https://www.twitch.tv/alpha', channel = 'https://www.youtube.com/@lofigirl';
  const at = Date.now() - 6 * 60 * 1000;
  globalThis.chrome = { storage: { session: { get: async () => ({ liveCache: { [twitch]: { live: false, at }, [channel]: { live: false, at } } }), set: async () => {} } } };
  const fetched = [];
  t.mock.method(globalThis, 'fetch', async (url) => { fetched.push(url); return { ok: true, url, text: async () => '"isLive":true' }; });
  await checkLive([twitch, channel], undefined, YOUTUBE_BACKGROUND_MS);
  assert.equal(fetched.length, 1);
  assert.match(fetched[0], /jtvnw/);
  assert.equal((await checkLive([channel])).get(channel), true); // the popup wants it fresher
  assert.equal(fetched[1], `${channel}/live`);
});

test('mapLimit runs a few at a time and keeps the order', async () => {
  let now = 0, most = 0;
  const results = await mapLimit([5, 1, 3, 2, 4], 2, async (n) => {
    most = Math.max(most, ++now);
    await new Promise((done) => setTimeout(done, n));
    now--;
    return n * 10;
  });
  assert.deepEqual(results, [50, 10, 30, 20, 40]);
  assert.equal(most, 2);
  assert.deepEqual(await mapLimit([], 2, async () => 1), []);
});
