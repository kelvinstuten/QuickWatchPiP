// Favourites live in chrome.storage.sync. With the browser's own sync on (e.g. Chrome
// on two computers with the same Google account) they follow you to your other
// computers; without it, sync storage simply stays in this browser. No server of ours.
//
// Each favourite is its own item (sync allows 8 KB per item, about 100 KB in all),
// keyed by a hash of its URL, plus one 'order' item with the keys in order. So two
// browsers editing different favourites don't overwrite each other, and a favourite
// removed in one browser is removed in the other.

/** @typedef {{ url: string, title: string, author?: string, thumb?: string }} Favorite */

const PREFIX = 'f:';

/** Short stable key per URL (FNV-1a hash). */
export function keyOf(url) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < url.length; i++) {
    hash ^= url.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `${PREFIX}${hash.toString(36)}${url.length.toString(36)}`;
}

/** The sync items for a list of favourites. */
export function toItems(favorites) {
  const items = { order: favorites.map((f) => keyOf(f.url)) };
  for (const f of favorites) items[keyOf(f.url)] = f;
  return items;
}

/** The list back from sync items: in 'order', then any favourite missing from it (added elsewhere). */
export function fromItems(items) {
  const byKey = new Map(Object.entries(items).filter(([key, f]) => key.startsWith(PREFIX) && typeof f?.url === 'string'));
  const order = Array.isArray(items.order) ? items.order : [];
  const keys = new Set([...order.filter((key) => byKey.has(key)), ...byKey.keys()]);
  return [...keys].map((key) => byKey.get(key));
}

/** The writes that turn sync storage `current` into `wanted`. */
export function diffItems(current, wanted) {
  const set = {};
  for (const [key, value] of Object.entries(wanted)) {
    if (JSON.stringify(current[key]) !== JSON.stringify(value)) set[key] = value;
  }
  const remove = Object.keys(current).filter((key) => key.startsWith(PREFIX) && !(key in wanted));
  return { set, remove };
}

/** @returns {Promise<Favorite[]>} */
export async function loadFavorites() {
  // Before 0.6 favourites were in local storage: move them over once, keeping any already in sync.
  const { favorites: old } = await chrome.storage.local.get('favorites');
  if (old) {
    const synced = fromItems(await chrome.storage.sync.get(null));
    const all = [...synced, ...old.filter((f) => !synced.some((s) => s.url === f.url))];
    try {
      await saveFavorites(all);
    } catch {
      return all; // doesn't fit in sync storage: keep the local copy, and try again next time
    }
  }
  return fromItems(await chrome.storage.sync.get(null));
}

/** Saves the list, writing only what changed. Throws when sync storage is full. */
export async function saveFavorites(favorites) {
  const { set, remove } = diffItems(await chrome.storage.sync.get(null), toItems(favorites));
  if (Object.keys(set).length) await chrome.storage.sync.set(set);
  if (remove.length) await chrome.storage.sync.remove(remove);
  await chrome.storage.local.remove('favorites'); // the list from before 0.6 is in sync now
}

/** Calls back with the new list when favourites change (here, or synced from another computer). */
export function onFavoritesChanged(callback) {
  chrome.storage.sync.onChanged.addListener((changes) => {
    if (Object.keys(changes).some((key) => key === 'order' || key.startsWith(PREFIX))) loadFavorites().then(callback, console.error);
  });
}
