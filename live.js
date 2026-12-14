// Live status of Twitch channels and YouTube streams, shared by the popup and the
// background worker, and which favourites went live since you last opened the popup.
import { parseVideo } from './video.js';

const CACHE_MS = 3 * 60 * 1000;

export const canBeLive = (video) => video?.kind === 'youtube' || video?.channel === true;

// No official APIs (they need keys), so:
// - Twitch redirects the preview of an offline channel to a "404_preview" image.
// - A YouTube watch page of a running stream contains "isLiveNow":true. An ordinary
//   video says "isLiveContent":false: it can never go live, so it isn't fetched again.
async function fetchLive(video) {
  if (video.kind === 'twitch') {
    const response = await fetch(video.thumb, { method: 'HEAD' });
    return { live: !response.url.includes('404_preview') };
  }
  // With your cookies, so EU visitors get the page instead of the consent screen.
  const html = await (await fetch(video.url, { credentials: 'include' })).text();
  return { live: html.includes('"isLiveNow":true'), neverLive: html.includes('"isLiveContent":false') };
}

/**
 * Checks favourites in parallel. Results are cached for a few minutes in the
 * browser session, because YouTube pages are large.
 * @param {string[]} urls
 * @param {(url: string, live: boolean) => void} [onResult]  called per favourite as soon as it's known
 * @returns {Promise<Map<string, boolean>>} live per URL; favourites that couldn't be checked are left out
 */
export async function checkLive(urls, onResult = () => {}) {
  const { liveCache = {} } = await chrome.storage.session.get('liveCache');
  const results = new Map();
  await Promise.all(urls.map(async (url) => {
    const video = parseVideo(url);
    if (!canBeLive(video)) return;
    let entry = liveCache[url];
    if (!entry || (!entry.neverLive && Date.now() - entry.at >= CACHE_MS)) {
      try {
        entry = liveCache[url] = { ...(await fetchLive(video)), at: Date.now() };
      } catch {
        return; // unknown for now
      }
    }
    results.set(url, entry.live);
    onResult(url, entry.live);
  }));
  await chrome.storage.session.set({ liveCache });
  return results;
}

/**
 * The next { live, fresh } state: `live` is who's live now, `fresh` who went live
 * since the popup was last opened (the number on the toolbar icon).
 * @param {{ live: string[], fresh: string[] } | undefined} state  undefined on the very first check: nothing counts as new
 * @param {string[]} urls  the favourites that can be live
 * @param {Map<string, boolean>} results  this check; favourites missing from it keep their previous status
 * @param {boolean} seen  the popup is open, so nothing is new
 */
export function nextAlerts(state, urls, results, seen) {
  const before = new Set(state?.live);
  const live = urls.filter((url) => results.get(url) ?? before.has(url));
  if (seen || !state) return { live, fresh: [] };
  const fresh = new Set([...state.fresh, ...live.filter((url) => !before.has(url))]);
  return { live, fresh: live.filter((url) => fresh.has(url)) };
}

export async function recordLive(urls, results, seen) {
  const { liveAlerts } = await chrome.storage.local.get('liveAlerts');
  await chrome.storage.local.set({ liveAlerts: nextAlerts(liveAlerts, urls, results, seen) });
}
