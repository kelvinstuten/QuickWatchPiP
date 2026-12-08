import { parseVideo, cleanTitle } from './video.js';
import { enterPictureInPicture } from './pip.js';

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
const LIVE_CACHE_MS = 3 * 60 * 1000;

/** @type {{ url: string, title: string, author?: string }[]} */
let { favorites } = await chrome.storage.local.get({ favorites: [] });
const [currentTab] = await chrome.tabs.query({ active: true, currentWindow: true });
let filter = 'all';
let dragged = null;
let confirming = null; // URL of the card asking "Remove?"
const live = new Map(); // URL -> is live (only for videos/channels that can be live)
// Favourites are stored by their canonical link. Older ones may be a shared link
// (?si=…, /intl-nl/) or a page from the former Labs option: tidy those up once.
{
  const seen = new Set();
  const tidy = favorites
    .filter((f) => parseVideo(f.url))
    .map((f) => ({ ...f, url: parseVideo(f.url).url }))
    .filter((f) => !seen.has(f.url) && seen.add(f.url));
  if (JSON.stringify(tidy) !== JSON.stringify(favorites)) await chrome.storage.local.set({ favorites: (favorites = tidy) });
  chrome.storage.local.remove('labs');
}

// What's playing in Picture-in-Picture (or in its tab): { url, tabId }, kept by background.js.
let { nowPlaying } = await chrome.storage.session.get('nowPlaying');
if (nowPlaying && !(await chrome.tabs.get(nowPlaying.tabId).catch(() => null))) nowPlaying = null;

// ---------- Rendering ----------

const matches = (video, which) => which === 'all' || (which === 'live' ? live.get(video.url) === true : video.kind === which);

function render() {
  const videos = favorites.map((favorite) => ({ favorite, video: parseVideo(favorite.url) }));
  const shown = videos.filter(({ video }) => matches(video, filter));

  grid.replaceChildren(...shown.map(renderCard));
  $('count').textContent = `${favorites.length} favourite${favorites.length === 1 ? '' : 's'}`;
  $('empty').hidden = favorites.length > 0;
  $('filters').hidden = favorites.length === 0;
  $('none').hidden = shown.length > 0 || favorites.length === 0;
  $('none').textContent = filter === 'live' ? 'Nobody is live right now.' : `No ${KIND_LABEL[filter]} favourites yet.`;
  for (const button of $('filters').children) {
    const which = button.dataset.filter;
    button.setAttribute('aria-pressed', String(which === filter));
    button.querySelector('span').textContent = videos.filter(({ video }) => matches(video, which)).length;
  }
  renderSuggestion();
  renderNowPlaying();
  grid.querySelector('.confirm:not([hidden]) .danger')?.focus();
}

function renderCard({ favorite, video }) {
  const card = $('card').content.firstElementChild.cloneNode(true);
  setThumb(card.querySelector('.thumb'), video, favorite);
  const badge = card.querySelector('.badge');
  badge.textContent = video.type ?? KIND_LABEL[video.kind];
  badge.dataset.kind = video.kind;
  card.querySelector('.live').hidden = !live.get(video.url);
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
  card.addEventListener('dragend', () => card.classList.remove('dragging'));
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
  if (!video.channel) return favorite.author ?? (video.kind === 'twitch' ? 'Twitch video' : 'YouTube');
  if (!live.has(video.url)) return 'Twitch channel';
  return live.get(video.url) ? 'Live now' : 'Offline';
}

// Spotify favourites keep the cover they got when added (favorite.thumb).
function setThumb(element, video, favorite) {
  const thumb = video.thumb ?? favorite?.thumb;
  if (!thumb) return;
  // Twitch previews update every few minutes; bust the cache per minute.
  const src = video.channel ? `${thumb}?t=${Math.floor(Date.now() / 6e4)}` : thumb;
  element.style.backgroundImage = `url("${src}")`;
  // Spotify covers are square: show them whole.
  element.classList.toggle('cover', video.kind === 'spotify');
}

// Offers the current tab when it's a YouTube/Twitch/Spotify page that isn't saved yet
// (tab.url is only visible on those hosts, see host_permissions).
function renderSuggestion() {
  const video = currentTab?.url && parseVideo(currentTab.url);
  suggest.hidden = !video || isSaved(video.url);
  if (suggest.hidden) return;
  setThumb(suggest.querySelector('.thumb'), video);
  suggest.querySelector('.title').textContent = cleanTitle(currentTab.title) || video.name;
}

// ---------- Data ----------

const isSaved = (url) => favorites.some((f) => f.url === url);

async function save(next) {
  favorites = next;
  render();
  await chrome.storage.local.set({ favorites });
}

function move(fromUrl, toUrl) {
  if (!fromUrl || fromUrl === toUrl) return render();
  const from = favorites.findIndex((f) => f.url === fromUrl);
  const next = favorites.filter((f) => f.url !== fromUrl);
  const to = next.findIndex((f) => f.url === toUrl);
  next.splice(from <= to ? to + 1 : to, 0, favorites[from]);
  save(next);
}

async function add(url, fallbackTitle) {
  const video = parseVideo(url);
  if (!video) return void (status.textContent = "That's not a YouTube, Twitch or Spotify link.");
  if (isSaved(video.url)) return void (status.textContent = 'That one is already in your favourites.');
  status.textContent = '';
  input.value = '';
  const details = await fetchDetails(video);
  await save([{ url: video.url, title: details.title ?? fallbackTitle ?? video.name, author: details.author, thumb: details.thumb }, ...favorites]);
  refreshLive([video.url]);
}

// Title, channel/artist and (for Spotify) cover, from the sites' public oEmbed
// service, the same link preview chat apps show. Twitch has none without an API key.
const OEMBED = {
  youtube: 'https://www.youtube.com/oembed?format=json&url=',
  spotify: 'https://open.spotify.com/oembed?url=',
};

async function fetchDetails(video) {
  const endpoint = OEMBED[video.kind];
  if (!endpoint) return { title: video.name };
  try {
    const response = await fetch(endpoint + encodeURIComponent(video.url));
    if (!response.ok) return {};
    const data = await response.json();
    // Spotify has no author_name, only provider_name ("Spotify").
    return { title: data.title, author: data.author_name || data.provider_name, thumb: video.kind === 'spotify' ? safeImage(data.thumbnail_url) : undefined };
  } catch {
    return {};
  }
}

// Only an absolute http(s) image URL, safe inside url("…").
function safeImage(src) {
  try {
    const url = new URL(src);
    return /^https?:$/.test(url.protocol) ? url.href.replace(/["\\]/g, encodeURIComponent) : undefined;
  } catch {
    return undefined;
  }
}

// Spotify favourites without a cover (added before covers were fetched): fill them in once.
async function backfillCovers() {
  const missing = favorites.filter((f) => parseVideo(f.url).kind === 'spotify' && !f.thumb);
  if (!missing.length) return;
  const details = new Map(await Promise.all(missing.map(async (f) => [f.url, await fetchDetails(parseVideo(f.url))])));
  await save(favorites.map((f) => {
    const found = details.get(f.url);
    return found?.title ? { ...f, title: found.title, author: found.author, thumb: found.thumb } : f;
  }));
}

async function remove(url) {
  await save(favorites.filter((f) => f.url !== url));
}

// ---------- Live status ----------

// No official APIs (they need keys), so:
// - Twitch redirects the preview of an offline channel to a "404_preview" image.
// - A YouTube watch page of a running stream contains "isLiveNow":true.
async function isLive(video) {
  if (video.kind === 'twitch') {
    const response = await fetch(video.thumb, { method: 'HEAD' });
    return !response.url.includes('404_preview');
  }
  // With your cookies, so EU visitors get the page instead of the consent screen.
  const response = await fetch(video.url, { credentials: 'include' });
  return (await response.text()).includes('"isLiveNow":true');
}

const canBeLive = (video) => video.kind === 'youtube' || video.channel;

// Checks favourites in parallel; results are cached for a few minutes because
// YouTube pages are large.
async function refreshLive(urls) {
  const { liveCache = {} } = await chrome.storage.session.get('liveCache');
  await Promise.all(urls.map(async (url) => {
    const video = parseVideo(url);
    if (!canBeLive(video)) return;
    const cached = liveCache[url];
    if (cached && Date.now() - cached.at < LIVE_CACHE_MS) {
      live.set(url, cached.live);
    } else {
      try {
        live.set(url, await isLive(video));
        liveCache[url] = { live: live.get(url), at: Date.now() };
      } catch {
        return; // unknown: leave the card as is
      }
    }
    render();
  }));
  await chrome.storage.session.set({ liveCache });
}

// ---------- Watching ----------

// Opens the stream in a background tab at the end of the tab strip (out of the
// way of your own tabs), starts PiP in it, then shows the tab so its video loads
// (Chrome doesn't load media in unseen tabs). Once PiP is on, the background
// worker switches back to the tab you came from.
async function watch(url) {
  const deadline = Date.now() + ACTIVATION_BUDGET_MS;
  const tab = await chrome.tabs.create({ url, active: false });
  await loaded(tab.id, deadline);
  await chrome.scripting
    .executeScript({ target: { tabId: tab.id }, func: enterPictureInPicture, args: [currentTab.id, url, parseVideo(url).kind === 'spotify'] })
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
  add(input.value);
});
input.addEventListener('input', () => { status.textContent = ''; });
$('add-tab').addEventListener('click', () => add(currentTab.url, cleanTitle(currentTab.title)));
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
  render();
});

render();
input.focus();
refreshLive(favorites.map((f) => f.url));
backfillCovers();
