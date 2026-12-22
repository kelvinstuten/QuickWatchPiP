import { parseVideo, cleanTitle, safeImage } from './video.js';
import { enterPictureInPicture } from './pip.js';
import { canBeLive, checkLive, recordLive, mapLimit } from './live.js';
import { loadFavorites, saveFavorites, onFavoritesChanged } from './favorites.js';

const $ = (id) => document.getElementById(id);
const form = $('add');
const input = $('url');
const status = $('status');
const grid = $('grid');
const suggest = $('suggest');

// Chrome keeps the user activation of a click for ~5 s. The PiP request
// inherits it, so the stream tab gets until then to finish loading.
const ACTIVATION_BUDGET_MS = 4000;
const KIND_LABEL = { youtube: 'YouTube', twitch: 'Twitch', spotify: 'Spotify' };

let favorites = await loadFavorites();
const [currentTab] = await chrome.tabs.query({ active: true, currentWindow: true });
let filter = 'all';
let dragged = null;
let confirming = null; // URL of the card asking "Remove?"
let starting = null; // URL of the card you just clicked, until its tab shows
const live = new Map(); // URL -> is live (only for videos/channels that can be live)
// Favourites are stored by their canonical link. Older ones may be a shared link
// (?si=…, /intl-nl/): tidy those up once. Links this version doesn't know are kept (but not
// shown): they may come from a newer version on another computer, and removing them here
// would remove them there too.
{
  const seen = new Set();
  const tidy = favorites
    .map((f) => ({ ...f, url: parseVideo(f.url)?.url ?? f.url }))
    .filter((f) => !seen.has(f.url) && seen.add(f.url));
  if (JSON.stringify(tidy) !== JSON.stringify(favorites)) await saveFavorites((favorites = tidy)).catch(console.error);
  chrome.storage.local.remove('labs');
}

// What's playing in Picture-in-Picture (or in its tab): { url, tabId }, kept by background.js.
let { nowPlaying } = await chrome.storage.session.get('nowPlaying');
if (nowPlaying && !(await chrome.tabs.get(nowPlaying.tabId).catch(() => null))) nowPlaying = null;

// Who went live since you last opened the popup: the number on the icon. Opening clears the number
// (right away, not after the live check), and these cards say "New" until you close the popup.
const { liveAlerts } = await chrome.storage.local.get('liveAlerts');
const justLive = new Set(liveAlerts?.fresh);
if (justLive.size) await chrome.storage.local.set({ liveAlerts: { ...liveAlerts, fresh: [] } });

// ---------- Rendering ----------

const matches = (video, which) => which === 'all' || (which === 'live' ? live.get(video.url) === true : video.kind === which);

function render() {
  const videos = favorites.map((favorite) => ({ favorite, video: parseVideo(favorite.url) })).filter(({ video }) => video);
  const shown = videos.filter(({ video }) => matches(video, filter));

  // The cards are rebuilt: remember which button had the keyboard focus.
  const focused = document.activeElement.closest('#grid .card') && document.activeElement;
  const focusedUrl = focused?.closest('.card').dataset.url;

  grid.replaceChildren(...shown.map(renderCard));
  $('count').textContent = `${videos.length} favourite${videos.length === 1 ? '' : 's'}`;
  $('empty').hidden = videos.length > 0;
  $('copy-links').hidden = videos.length === 0;
  $('filters').hidden = videos.length === 0;
  $('none').hidden = shown.length > 0 || videos.length === 0;
  $('none').textContent = filter === 'live' ? 'Nobody is live right now.' : `No ${KIND_LABEL[filter]} favourites yet.`;
  for (const button of $('filters').children) {
    const which = button.dataset.filter;
    button.setAttribute('aria-pressed', String(which === filter));
    button.querySelector('span').textContent = videos.filter(({ video }) => matches(video, which)).length;
  }
  renderSuggestion();
  renderNowPlaying();
  if (focused) {
    const card = [...grid.children].find((c) => c.dataset.url === focusedUrl);
    const button = card?.querySelector(`.${focused.className}`);
    // Cancel is gone after cancelling: go to the card itself.
    (button?.closest('[hidden]') ? card.querySelector('.watch') : button)?.focus({ preventScroll: true });
  }
  if (!focused?.matches('.cancel')) grid.querySelector('.confirm:not([hidden]) .danger')?.focus();
}

// For changes that can come in quick succession (live results, sync): at most ten times a second,
// and not while you're dragging a card.
let renderTimer = null;
function renderSoon() {
  renderTimer ??= setTimeout(() => {
    renderTimer = null;
    if (grid.querySelector('.dragging')) renderSoon();
    else render();
  }, 100);
}

function renderCard({ favorite, video }) {
  const card = $('card').content.firstElementChild.cloneNode(true);
  card.dataset.url = favorite.url;
  card.classList.toggle('starting', starting === video.url);
  setThumb(card.querySelector('.thumb'), video, favorite);
  const badge = card.querySelector('.badge');
  badge.textContent = video.type ?? KIND_LABEL[video.kind];
  badge.dataset.kind = video.kind;
  card.querySelector('.live').hidden = !live.get(video.url);
  card.querySelector('.new').hidden = !justLive.has(video.url) || live.get(video.url) === false; // it may have ended already
  card.querySelector('.title').textContent = favorite.title;
  card.querySelector('.meta').textContent = metaFor(favorite, video);
  const playing = nowPlaying?.url === video.url;
  card.classList.toggle('playing', playing);
  card.querySelector('.now').hidden = !playing;
  card.querySelector('.watch').addEventListener('click', () => (playing ? showPlayingTab() : watch(video.url)));
  card.querySelector('.confirm').hidden = confirming !== favorite.url;
  card.querySelector('.remove').addEventListener('click', () => askToRemove(favorite.url));
  card.querySelector('.cancel').addEventListener('click', () => askToRemove(null));
  card.querySelector('.danger').addEventListener('click', () => {
    confirming = null;
    remove(favorite.url);
  });

  // Drag and drop to reorder.
  card.addEventListener('dragstart', () => { dragged = favorite.url; card.classList.add('dragging'); });
  card.addEventListener('dragend', () => { dragged = null; card.classList.remove('dragging'); });
  card.addEventListener('dragover', (event) => { event.preventDefault(); card.classList.add('over'); });
  card.addEventListener('dragleave', () => card.classList.remove('over'));
  card.addEventListener('drop', (event) => { event.preventDefault(); move(dragged, favorite.url); });
  return card;
}

function renderNowPlaying() {
  const section = $('now');
  section.hidden = !nowPlaying;
  if (!nowPlaying) return;
  const video = parseVideo(nowPlaying.url);
  const favorite = favorites.find((f) => f.url === nowPlaying.url);
  setThumb(section.querySelector('.thumb'), video, favorite);
  section.querySelector('.title').textContent = favorite?.title ?? video.name;
}

async function showPlayingTab() {
  const tab = await chrome.tabs.update(nowPlaying.tabId, { active: true });
  await chrome.windows.update(tab.windowId, { focused: true });
}

function askToRemove(url) {
  confirming = url;
  render();
}

function metaFor(favorite, video) {
  if (starting === video.url) return 'Starting…';
  if (!video.channel) return favorite.author ?? (video.kind === 'twitch' ? 'Twitch video' : KIND_LABEL[video.kind]);
  if (!live.has(video.url)) return `${KIND_LABEL[video.kind]} channel`;
  return live.get(video.url) ? 'Live now' : 'Offline';
}

// Spotify favourites and YouTube channels keep the picture they got when added (favorite.thumb).
const keepsPicture = (video) => video?.kind === 'spotify' || (video?.kind === 'youtube' && video.channel);

function setThumb(element, video, favorite) {
  // Checked again here: a stored picture may come from another computer.
  const thumb = video.thumb ?? safeImage(favorite?.thumb);
  element.style.backgroundImage = '';
  if (!thumb) return;
  // Twitch previews update every few minutes; bust the cache per minute.
  const src = video.kind === 'twitch' ? `${thumb}?t=${Math.floor(Date.now() / 6e4)}` : thumb;
  element.style.backgroundImage = `url("${src}")`;
  // Covers and channel pictures are square: show them whole.
  element.classList.toggle('cover', keepsPicture(video));
}

// Offers the current tab when it's a YouTube/Twitch/Spotify page that isn't saved yet
// (tab.url is only visible on those hosts, see host_permissions).
function renderSuggestion() {
  const video = currentTab?.url && parseVideo(currentTab.url);
  suggest.hidden = !video || isSaved(video.url);
  if (suggest.hidden) return;
  setThumb(suggest.querySelector('.thumb'), video);
  suggest.querySelector('.title').textContent = cleanTitle(currentTab.title) || video.name;
  $('add-channel').hidden = video.kind !== 'youtube' || video.channel;
}

// ---------- Data ----------

const isSaved = (url) => favorites.some((f) => f.url === url);

/** Shows and saves the list. When saving fails: says why, shows what is really stored, and returns false. */
async function save(next) {
  favorites = next;
  render();
  try {
    await saveFavorites(favorites);
    return true;
  } catch (error) {
    // The browser's sync limits: 512 items and about 100 KB in all, 120 writes a minute.
    const reason = String(error.message ?? error);
    say(/MAX_WRITE/.test(reason) ? 'Too many changes at once: try again in a minute.'
      : /quota/i.test(reason) ? 'Not saved: there is no room for that many favourites (about 500 at most).'
      : `Not saved: ${reason}`);
    favorites = await loadFavorites();
    render();
    return false;
  }
}

/** A message under the add field: an error (red), or with ok a plain note. */
function say(text, ok = false) {
  status.textContent = text;
  status.classList.toggle('ok', ok);
}

function move(fromUrl, toUrl) {
  dragged = null;
  if (!fromUrl || fromUrl === toUrl) return render();
  const from = favorites.findIndex((f) => f.url === fromUrl);
  const next = favorites.filter((f) => f.url !== fromUrl);
  const to = next.findIndex((f) => f.url === toUrl);
  next.splice(from <= to ? to + 1 : to, 0, favorites[from]);
  save(next);
}

async function add(url, fallbackTitle) {
  const video = parseVideo(url);
  if (!video) return void say("That's not a YouTube, Twitch or Spotify link.");
  if (isSaved(video.url)) return void say('That one is already in your favourites.');
  say('');
  input.value = '';
  if (!(await save([unfinished(video, fallbackTitle), ...favorites]))) return;
  refreshLive();
  await fillIn();
}

// A favourite is saved right away, so closing the popup can't lose it, and gets its title and
// picture after that (or the next time the popup opens).
const unfinished = (video, title = video.name) => ({ url: video.url, title, unfinished: true });

// Several links at once, e.g. pasted from "Copy all links" in another browser.
// Added in the order they were pasted; links already saved or not supported are skipped.
async function addMany(links) {
  const videos = [...new Map(links.map(parseVideo).filter((v) => v && !isSaved(v.url)).map((v) => [v.url, v])).values()];
  const skipped = links.length - videos.length;
  if (!videos.length) return void say('Nothing to add: those links are already in your favourites, or not YouTube, Twitch or Spotify links.');
  input.value = '';
  if (!(await save([...videos.map((video) => unfinished(video)), ...favorites]))) return;
  say(`Added ${videos.length} favourite${videos.length === 1 ? '' : 's'}${skipped ? `; skipped ${skipped} (already saved or not supported)` : ''}.`, true);
  refreshLive();
  await fillIn();
}

// Title, channel/artist and (for Spotify) cover, from the sites' public oEmbed
// service, the same link preview chat apps show. Twitch has none without an API key.
const OEMBED = {
  youtube: 'https://www.youtube.com/oembed?format=json&url=',
  spotify: 'https://open.spotify.com/oembed?url=',
};

// The link of the channel a YouTube video belongs to.
async function channelOf(videoUrl) {
  try {
    const response = await fetch(OEMBED.youtube + encodeURIComponent(videoUrl));
    return response.ok ? (await response.json()).author_url : undefined;
  } catch {
    return undefined;
  }
}

// Name and picture of a YouTube channel, from the link preview tags in its page.
async function fetchChannel(video) {
  const response = await fetch(video.url, { credentials: 'include' }); // see live.js
  if (!response.ok) return {};
  const page = new DOMParser().parseFromString(await response.text(), 'text/html');
  const tag = (name) => page.querySelector(`meta[property="og:${name}"]`)?.content;
  if (tag('type') !== 'profile') throw new Error('Not the channel page'); // e.g. the consent screen
  return { title: tag('title'), thumb: safeImage(tag('image')) };
}

/** Throws when there's no answer (offline): worth another try later. */
async function fetchDetails(video) {
  if (video.kind === 'youtube' && video.channel) return fetchChannel(video);
  const endpoint = OEMBED[video.kind];
  if (!endpoint) return {};
  const response = await fetch(endpoint + encodeURIComponent(video.url));
  if (!response.ok) return {};
  const data = await response.json();
  // Spotify has no author_name, only provider_name ("Spotify").
  return { title: data.title, author: data.author_name || data.provider_name, thumb: video.kind === 'spotify' ? safeImage(data.thumbnail_url) : undefined };
}

// Gets the title and picture of favourites that don't have them yet.
async function fillIn() {
  const todo = favorites.filter((f) => f.unfinished || (keepsPicture(parseVideo(f.url)) && !f.thumb));
  if (!todo.length) return;
  const found = new Map();
  await mapLimit(todo, 8, async (f) => {
    try {
      found.set(f.url, await fetchDetails(parseVideo(f.url)));
    } catch { /* next time */ }
  });
  if (!found.size) return;
  await save(favorites.map((f) => {
    if (!found.has(f.url)) return f;
    const { unfinished: _, ...rest } = f;
    const details = Object.entries(found.get(f.url)).filter(([, value]) => value);
    return { ...rest, ...Object.fromEntries(details) };
  }));
}

async function remove(url) {
  await save(favorites.filter((f) => f.url !== url));
}

// ---------- Live status ----------

// Checks all favourites that can be live and updates the cards as results come in.
// The popup is open, so whoever is live now counts as seen (no number on the icon).
async function refreshLive() {
  const urls = favorites.map((f) => f.url).filter((url) => canBeLive(parseVideo(url)));
  const results = await checkLive(urls, (url, isLive) => {
    if (live.get(url) === isLive) return;
    live.set(url, isLive);
    renderSoon();
    // Seen on its card, even if you close the popup before the rest is checked.
    if (isLive) recordLive(urls, live, true).catch(console.error);
  });
  await recordLive(urls, results, true);
}

// ---------- Watching ----------

// Opens the stream in a background tab at the end of the tab strip (out of the
// way of your own tabs), starts PiP in it, then shows the tab so its video loads
// (Chrome doesn't load media in unseen tabs). Once PiP is on, the background
// worker switches back to the tab you came from.
async function watch(url) {
  if (starting) return; // a second click would open a second tab
  starting = url;
  render();
  try {
    await startWatching(url);
  } finally {
    starting = null;
    render();
  }
}

async function startWatching(url) {
  const deadline = Date.now() + ACTIVATION_BUDGET_MS;
  const video = parseVideo(url);
  // A YouTube channel that isn't live has nothing to float: just open it.
  if (video.liveUrl && live.get(url) === false) return void (await chrome.tabs.create({ url }));
  const tab = await chrome.tabs.create({ url: video.liveUrl ?? url, active: false });
  await loaded(tab.id, deadline);
  await chrome.scripting
    .executeScript({ target: { tabId: tab.id }, func: enterPictureInPicture, args: [currentTab.id, url, video.kind === 'spotify'] })
    .catch(console.error);
  await chrome.tabs.update(tab.id, { active: true }); // closes this popup
}

function loaded(tabId, deadline) {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(onUpdated);
      resolve();
    };
    const onUpdated = (id, change) => id === tabId && change.status === 'complete' && done();
    const timer = setTimeout(done, deadline - Date.now());
    chrome.tabs.onUpdated.addListener(onUpdated);
  });
}

// ---------- Events ----------

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const links = input.value.trim().split(/\s+/);
  if (links.length > 1) addMany(links);
  else add(input.value);
});
input.addEventListener('input', () => say(''));
// Pasting several links (one per line) adds them all: a text field would glue the lines together.
input.addEventListener('paste', (event) => {
  const links = event.clipboardData.getData('text').trim().split(/\s+/);
  if (links.length < 2) return;
  event.preventDefault();
  addMany(links);
});
// To move favourites to another browser (or keep a copy): their links, one per line.
$('copy-links').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(favorites.map((f) => f.url).join('\n'));
    say(`Copied ${favorites.length} links. Paste them into QuickWatchPiP in another browser to add them all.`, true);
  } catch {
    say("Couldn't copy to the clipboard.");
  }
});
// Changed elsewhere: synced from another computer (or saved by this popup itself).
onFavoritesChanged((next) => {
  favorites = next;
  renderSoon();
});
$('add-tab').addEventListener('click', () => add(currentTab.url, cleanTitle(currentTab.title)));
$('add-channel').addEventListener('click', async () => {
  const button = $('add-channel');
  button.disabled = true;
  const channel = await channelOf(parseVideo(currentTab.url).url);
  if (channel) await add(channel);
  else say("Couldn't find this video's channel.");
  button.disabled = false;
});
$('filters').addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  filter = button.dataset.filter;
  render();
});

document.addEventListener('keydown', (event) => event.key === 'Escape' && confirming && askToRemove(null));
$('now-show').addEventListener('click', showPlayingTab);
// Closing the tab ends Picture-in-Picture; background.js then clears nowPlaying.
$('now-stop').addEventListener('click', () => chrome.tabs.remove(nowPlaying.tabId).catch(() => {}));
chrome.storage.session.onChanged.addListener((changes) => {
  if (!changes.nowPlaying) return;
  nowPlaying = changes.nowPlaying.newValue ?? null;
  renderSoon();
});

render();
input.focus();
refreshLive();
fillIn();
