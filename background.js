// Messages from the script pip.js injects into a stream tab, "Now playing", and
// the number on the icon of favourites that went live.
// chrome.storage.session holds { nowPlaying: { url, tabId } } while a stream's tab is open.
import { parseVideo, isOnSite } from './video.js';
import { canBeLive, checkLive, recordLive, YOUTUBE_BACKGROUND_MS } from './live.js';
import { loadFavorites, onFavoritesChanged } from './favorites.js';

chrome.runtime.onMessage.addListener((message, sender) => {
  if (!sender.tab) return;
  if (message.type === 'pip-entered') onPipEntered(message, sender.tab.id);
  else if (message.type === 'close') chrome.tabs.remove(sender.tab.id).catch(() => {});
  else if (message.type === 'show') {
    // "Back to tab" in the mini player.
    chrome.tabs.update(sender.tab.id, { active: true }).catch(() => {});
    chrome.windows.update(sender.tab.windowId, { focused: true }).catch(() => {});
  }
});

async function onPipEntered({ url, returnTabId }, tabId) {
  // Only one Picture-in-Picture window can be open, so the previous stream would
  // keep playing unseen in its tab: close it.
  const { nowPlaying } = await chrome.storage.session.get('nowPlaying');
  await chrome.storage.session.set({ nowPlaying: { url, tabId } });
  if (nowPlaying && nowPlaying.tabId !== tabId) chrome.tabs.remove(nowPlaying.tabId).catch(() => {});
  chrome.tabs.update(returnTabId, { active: true }).catch(() => {}); // that tab may be gone
}

// The stream's tab is gone (PiP closed, or you closed the tab): nothing is playing.
chrome.tabs.onRemoved.addListener(async (tabId) => {
  const { nowPlaying } = await chrome.storage.session.get('nowPlaying');
  if (nowPlaying?.tabId === tabId) await chrome.storage.session.remove('nowPlaying');
});

// You went to another site in the stream's tab: nothing is playing, and the tab is yours
// again ("Stop" must not close it).
chrome.tabs.onUpdated.addListener(async (tabId, change, tab) => {
  if (change.status !== 'loading' && !change.url) return;
  const { nowPlaying } = await chrome.storage.session.get('nowPlaying');
  if (nowPlaying?.tabId === tabId && !isOnSite(nowPlaying.url, tab.url)) await chrome.storage.session.remove('nowPlaying');
});

// While something plays: the play triangle in the toolbar icon becomes three dancing
// bars (still while the tab is silent). The tooltip is set by showStatus() below.
const ICON_PATHS = { 16: 'icons/icon-16.png', 32: 'icons/icon-32.png' };
const FRAME_MS = 120; // The calls below also keep this service worker awake while it plays.
let animation = null;

async function showIndicator(nowPlaying) {
  clearInterval(animation);
  animation = null;
  if (!nowPlaying) return chrome.action.setIcon({ path: ICON_PATHS });

  let tick = 0;
  let audible = true;
  let drawn = null;
  const timer = (animation = setInterval(async () => {
    tick++;
    // About once a second: is the tab making sound? (Paused → the bars stand still.)
    if (tick % 8 === 0) {
      audible = (await chrome.tabs.get(nowPlaying.tabId).catch(() => null))?.audible ?? false;
      if (animation !== timer) return; // stopped in the meantime: leave the normal icon alone
    }
    const frame = audible ? tick : -1;
    if (frame === drawn) return; // standing still: nothing to redraw
    drawn = frame;
    chrome.action.setIcon({ imageData: { 16: drawBars(16, frame), 32: drawBars(32, frame) } }).catch(() => {});
  }, FRAME_MS));
}

/**
 * The toolbar logo (icons/toolbar.svg, drawn on its 64×64 grid) with three dancing bars
 * instead of the play triangle, and whooshing speed lines.
 * Frame -1 draws everything still.
 */
function drawBars(size, frame) {
  const ctx = new OffscreenCanvas(size, size).getContext('2d');
  ctx.scale(size / 64, size / 64);
  const wave = (offset) => (frame < 0 ? 0 : Math.sin(frame * 0.7 + offset)); // -1 … 1

  ctx.fillStyle = '#17132B';
  ctx.beginPath();
  ctx.roundRect(0, 0, 64, 64, 15);
  ctx.fill();

  ctx.lineWidth = 3.5;
  ctx.strokeStyle = 'rgb(255 255 255 / .35)';
  ctx.beginPath();
  ctx.roundRect(6, 6, 30, 22, 5);
  ctx.stroke();

  ctx.lineCap = 'round';
  ctx.strokeStyle = '#FF4D9A';
  ctx.beginPath();
  ctx.moveTo(6 - 1.5 * wave(0.5), 45);
  ctx.lineTo(10, 45);
  ctx.moveTo(6 - 1.5 * wave(2), 52);
  ctx.lineTo(10, 52);
  ctx.stroke();

  const gradient = ctx.createLinearGradient(15, 16, 60, 59);
  gradient.addColorStop(0, '#7C5CFF');
  gradient.addColorStop(1, '#FF4D9A');
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.roundRect(15, 16, 45, 43, 10);
  ctx.fill();

  ctx.fillStyle = '#fff';
  for (let i = 0; i < 3; i++) {
    const height = frame < 0 ? 9 : 19 + 10 * wave(i * 2.1); // 9 … 29
    ctx.beginPath();
    ctx.roundRect(22.5 + i * 11, 53 - height, 8, height, 2.5);
    ctx.fill();
  }
  return ctx.getImageData(0, 0, size, size);
}

chrome.storage.session.onChanged.addListener((changes) => {
  if (!changes.nowPlaying) return;
  showIndicator(changes.nowPlaying.newValue).catch(console.error);
  showStatus().catch(console.error);
});

// The service worker restarted while something plays: pick the animation back up.
chrome.storage.session.get('nowPlaying').then(({ nowPlaying }) => nowPlaying && showIndicator(nowPlaying)).catch(console.error);

// ---------- Went live ----------

// Every few minutes: which favourites went live? Their number shows on the icon
// until you open the popup (popup.js clears it).
const CHECK_EVERY_MINUTES = 5;

async function checkForNewLive() {
  const favorites = await loadFavorites();
  const urls = favorites.map((f) => f.url).filter((url) => canBeLive(parseVideo(url)));
  await recordLive(urls, await checkLive(urls, undefined, YOUTUBE_BACKGROUND_MS), false);
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'live') checkForNewLive().catch(console.error);
});
// Alarms can be cleared when the browser restarts: make sure it's there.
chrome.alarms.get('live').then((alarm) => alarm || chrome.alarms.create('live', { delayInMinutes: 1, periodInMinutes: CHECK_EVERY_MINUTES }));

// The red number on the icon, and a tooltip saying what's playing and who went live.
async function showStatus() {
  const [favorites, { liveAlerts }, { nowPlaying }] = await Promise.all([
    loadFavorites(),
    chrome.storage.local.get('liveAlerts'),
    chrome.storage.session.get('nowPlaying'),
  ]);
  const titleOf = (url) => favorites.find((f) => f.url === url)?.title;
  const fresh = (liveAlerts?.fresh ?? []).map(titleOf).filter(Boolean); // only current favourites
  await chrome.action.setBadgeBackgroundColor({ color: '#E5304F' });
  await chrome.action.setBadgeTextColor({ color: '#FFFFFF' });
  await chrome.action.setBadgeText({ text: fresh.length ? String(fresh.length) : '' });
  let title = 'QuickWatchPiP';
  if (nowPlaying) title += ` – playing: ${titleOf(nowPlaying.url) ?? nowPlaying.url}`;
  if (fresh.length) title += `\nWent live: ${fresh.join(', ')}`;
  await chrome.action.setTitle({ title });
}

chrome.storage.local.onChanged.addListener((changes) => {
  if (changes.liveAlerts) showStatus().catch(console.error);
});
onFavoritesChanged(() => showStatus().catch(console.error));
showStatus().catch(console.error); // the badge doesn't survive a browser restart
