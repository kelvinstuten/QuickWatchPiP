import test from 'node:test';
import assert from 'node:assert/strict';
import { keyOf, toItems, fromItems, diffItems, loadFavorites, saveFavorites } from '../favorites.js';

const A = { url: 'https://www.twitch.tv/alpha', title: 'alpha' };
const B = { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', title: 'A video', author: 'Someone' };
const C = { url: 'https://open.spotify.com/track/5UqCQaDshqbIk3pkhy4Pjg', title: 'Levels', author: 'Spotify', thumb: 'https://i.scdn.co/image/x' };

test('each URL gets its own short, stable key', () => {
  assert.equal(keyOf(A.url), keyOf(A.url));
  assert.notEqual(keyOf(A.url), keyOf(B.url));
  assert.match(keyOf(A.url), /^f:[0-9a-z]+$/);
  assert.ok(keyOf(B.url).length < 16);
});

test('favourites survive the trip through sync items, in order', () => {
  assert.deepEqual(fromItems(toItems([C, A, B])), [C, A, B]);
  assert.deepEqual(fromItems({}), []);
});

test('favourites added elsewhere come after the known order; stale keys in the order are ignored', () => {
  const items = { ...toItems([A, B]), [keyOf(C.url)]: C };
  assert.deepEqual(fromItems(items), [A, B, C]);
  assert.deepEqual(fromItems({ ...toItems([A]), order: ['f:gone', keyOf(A.url)] }), [A]);
  assert.deepEqual(fromItems({ [keyOf(A.url)]: A, 'f:junk': null, other: 1 }), [A]);
});

test('only changed items are written, removed favourites are removed', () => {
  const current = toItems([A, B]);
  assert.deepEqual(diffItems(current, toItems([A, B])), { set: {}, remove: [] });
  const renamed = { ...B, title: 'Renamed' };
  assert.deepEqual(diffItems(current, toItems([renamed, A])), {
    set: { order: [keyOf(B.url), keyOf(A.url)], [keyOf(B.url)]: renamed },
    remove: [],
  });
  assert.deepEqual(diffItems(current, toItems([A])), { set: { order: [keyOf(A.url)] }, remove: [keyOf(B.url)] });
});

// A fake chrome.storage with local and sync areas.
function fakeChrome(local = {}, sync = {}) {
  const area = (data) => ({
    get: async (keys) => (keys === null ? { ...data } : Object.fromEntries([keys].flat().filter((k) => k in data).map((k) => [k, data[k]]))),
    set: async (items) => Object.assign(data, structuredClone(items)),
    remove: async (keys) => [keys].flat().forEach((k) => delete data[k]),
  });
  globalThis.chrome = { storage: { local: area(local), sync: area(sync) } };
  return { local, sync };
}

test('favourites from local storage (before 0.6) move to sync once, keeping ones already there', async () => {
  const { local, sync } = fakeChrome({ favorites: [A, B], liveAlerts: { live: [], fresh: [] } }, toItems([C, A]));
  assert.deepEqual(await loadFavorites(), [C, A, B]);
  assert.equal(local.favorites, undefined);
  assert.ok(local.liveAlerts, 'other local data stays');
  assert.deepEqual(fromItems(sync), [C, A, B]);
  assert.deepEqual(await loadFavorites(), [C, A, B]); // second time: nothing to move
});

test('saving writes the list to sync', async () => {
  const { sync } = fakeChrome();
  await saveFavorites([B, A]);
  assert.deepEqual(await loadFavorites(), [B, A]);
  await saveFavorites([A]);
  assert.deepEqual(Object.keys(sync).sort(), ['order', keyOf(A.url)].sort());
});

test('favourites that do not fit in sync stay in local storage', async () => {
  const { local } = fakeChrome({ favorites: [A, B] });
  chrome.storage.sync.set = async () => { throw new Error('QUOTA_BYTES quota exceeded'); };
  assert.deepEqual(await loadFavorites(), [A, B]);
  assert.deepEqual(local.favorites, [A, B]);
});
