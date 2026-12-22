// Live status of Twitch channels and YouTube streams, shared by the popup and the
// background worker, and which favourites went live since you last opened the popup.
import { parseVideo } from './video.js';

const CACHE_MS = 3 * 60 * 1000;
const CHECKS_AT_ONCE = 8;
/** For the background check: YouTube pages are a few hundred KB, so those only every 15 minutes (a bit less, as alarms aren't exact). */
export const YOUTUBE_BACKGROUND_MS = 14 * 60 * 1000;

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
  const response = await fetch(video.liveUrl ?? video.url, { credentials: 'include' });
  if (!response.ok) throw new Error(`YouTube answered ${response.status}`);
  return readYouTubePage(await response.text(), video.channel);
}

/**
 * Live status from a YouTube watch page, or from a channel's /live page: that is the watch
 * page of its current (or next) livestream, or else the channel page.
 * `neverLive`: an ordinary video, a stream that has ended or a deleted video can't go live
 * (again), so it isn't fetched again. A channel always can.
 * @param {string} html
 * @param {boolean} channel
 */
export function readYouTubePage(html, channel, now = Date.now()) {
  // YouTube uses either one, not always both.
  if (html.includes('"isLiveNow":true') || html.includes('"isLive":true')) return { live: true, neverLive: false };
  const isVideo = html.includes('"isLiveContent":');
  if (channel && (isVideo || html.includes('<link rel="canonical" href="https://www.youtube.com/channel/'))) return { live: false, neverLive: false };
  if (!channel && html.includes('"playabilityStatus":{"status":"ERROR"')) return { live: false, neverLive: true };
  if (!isVideo) throw new Error('Not a video or channel page'); // e.g. a consent or "are you a robot" page
  const ended = Date.parse(html.match(/"endTimestamp":"([^"]+)"/)?.[1]) <= now;
  return { live: false, neverLive: ended || html.includes('"isLiveContent":false') };
}

/** Runs `task` for every item, at most `limit` at the same time. Results in the order of the items. */
export async function mapLimit(items, limit, task) {
  const results = [];
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await task(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/**
 * Checks favourites, a few at a time and Twitch first (YouTube pages are large). Results are
 * cached for a few minutes in the browser session.
 * @param {string[]} urls
 * @param {(url: string, live: boolean) => void} [onResult]  called per favourite as soon as it's known
 * @param {number} [youTubeMaxAge]  how old a cached YouTube result may be
 * @returns {Promise<Map<string, boolean>>} live per URL; favourites that couldn't be checked are left out
 */
export async function checkLive(urls, onResult = () => {}, youTubeMaxAge = CACHE_MS) {
  const { liveCache = {} } = await chrome.storage.session.get('liveCache');
  const results = new Map();
  const videos = urls.map(parseVideo).filter(canBeLive).sort((a, b) => (a.kind === 'youtube') - (b.kind === 'youtube'));

  // Saved while checking, not only at the end: closing the popup halfway keeps what's done.
  let unsaved = {};
  let timer = null;
  const saveCache = async () => {
    timer = null;
    const done = unsaved;
    unsaved = {};
    // Read again: the popup and the background worker may both be checking.
    const { liveCache: stored = {} } = await chrome.storage.session.get('liveCache');
    await chrome.storage.session.set({ liveCache: { ...stored, ...done } });
  };

  await mapLimit(videos, CHECKS_AT_ONCE, async (video) => {
    const maxAge = video.kind === 'youtube' ? youTubeMaxAge : CACHE_MS;
    let entry = liveCache[video.url];
    if (!entry || (!entry.neverLive && Date.now() - entry.at >= maxAge)) {
      try {
        entry = unsaved[video.url] = { ...(await fetchLive(video)), at: Date.now() };
      } catch {
        return; // unknown for now
      }
      timer ??= setTimeout(() => saveCache().catch(console.error), 250);
    }
    results.set(video.url, entry.live);
    onResult(video.url, entry.live);
  });
  if (timer) {
    clearTimeout(timer);
    await saveCache();
  }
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
