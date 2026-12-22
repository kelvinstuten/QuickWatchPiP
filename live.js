// Live status of Twitch channels and YouTube streams, shared by the popup and the
// background worker, and which favourites went live since you last opened the popup.
import { parseVideo } from './video.js';

const CACHE_MS = 3 * 60 * 1000;

export const canBeLive = (video) => video?.kind === 'youtube' || video?.channel === true;

// No official APIs (they need keys), so:
// - Twitch redirects the preview of an offline channel to a "404_preview" image.
// - YouTube says it in the watch page, see readYouTubePage().
// Throws when the site doesn't give a real answer, so an outage never looks like "live" or "offline".
async function fetchLive(video) {
  if (video.kind === 'twitch') {
    const response = await fetch(video.thumb, { method: 'HEAD' });
    if (!response.ok) throw new Error(`Twitch answered ${response.status}`);
    return { live: !response.url.includes('404_preview') };
  }
  // With your cookies, so EU visitors get the page instead of the consent screen.
  const response = await fetch(video.url, { credentials: 'include' });
  if (!response.ok) throw new Error(`YouTube answered ${response.status}`);
  return readYouTubePage(await response.text());
}

/**
 * Live status from a YouTube watch page. `neverLive`: an ordinary video, a stream that
 * has ended or a deleted video can't go live (again), so it isn't fetched again.
 * @param {string} html
 */
export function readYouTubePage(html, now = Date.now()) {
  if (html.includes('"isLiveNow":true')) return { live: true, neverLive: false };
  if (html.includes('"playabilityStatus":{"status":"ERROR"')) return { live: false, neverLive: true };
  if (!html.includes('"isLiveContent":')) throw new Error('Not a video page'); // e.g. a consent or "are you a robot" page
  const ended = Date.parse(html.match(/"endTimestamp":"([^"]+)"/)?.[1]) <= now;
  return { live: false, neverLive: ended || html.includes('"isLiveContent":false') };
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
