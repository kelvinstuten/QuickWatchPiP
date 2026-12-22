const YOUTUBE_ID = /^[\w-]{11}$/;
const YOUTUBE_HANDLE = /^@[\p{L}\p{N}._·-]{3,30}$/u;
const YOUTUBE_CHANNEL_ID = /^UC[\w-]{22}$/;
const TWITCH_CHANNEL = /^\w{3,25}$/;
const SPOTIFY_TYPES = { track: 'Track', playlist: 'Playlist', album: 'Album', episode: 'Episode', show: 'Podcast', artist: 'Artist' };
const SPOTIFY_ID = /^[A-Za-z0-9]{22}$/;
const TWITCH_NON_CHANNELS = new Set([
  'directory', 'downloads', 'drops', 'friends', 'inventory', 'jobs', 'login', 'moderator', 'popout', 'prime', 'privacy',
  'search', 'settings', 'signup', 'store', 'subscriptions', 'team', 'turbo', 'user', 'videos', 'wallet',
]);

/**
 * @typedef {object} Video
 * @property {string} url  canonical watch page URL (used as the favourite's id)
 * @property {'youtube' | 'twitch' | 'spotify'} kind
 * @property {boolean} channel  true for a Twitch or YouTube channel (can be live)
 * @property {string} name  fallback title
 * @property {string | null} thumb  thumbnail URL
 * @property {string} [liveUrl]  YouTube channel: the page that plays its current livestream
 * @property {string} [type]  Spotify: what the link is, e.g. 'Track' or 'Playlist'
 */

/**
 * Recognises a YouTube video or channel, a Twitch channel/VOD or a Spotify track, playlist,
 * album, artist, podcast or episode URL.
 * @param {string} input  URL as pasted by the user (scheme optional)
 * @returns {Video | null}
 */
export function parseVideo(input) {
  const url = toUrl(input);
  if (!url) return null;

  const host = url.hostname.replace(/^(www|m|music)\./, '');
  const [first, second] = url.pathname.split('/').filter(Boolean);

  if (host === 'youtube.com' && (first?.startsWith('@') || first?.startsWith('%40') || ['channel', 'c', 'user'].includes(first))) return youTubeChannel(first, second);

  if (host === 'youtube.com' || host === 'youtu.be') {
    const id =
      host === 'youtu.be' ? first
      : ['shorts', 'live', 'embed'].includes(first) ? second
      : url.searchParams.get('v');
    if (!id || !YOUTUBE_ID.test(id)) return null;
    return {
      url: `https://www.youtube.com/watch?v=${id}`,
      kind: 'youtube',
      channel: false,
      name: 'YouTube video',
      thumb: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
    };
  }

  if (host === 'twitch.tv' && first) {
    if (first === 'videos') {
      return /^\d+$/.test(second ?? '')
        ? { url: `https://www.twitch.tv/videos/${second}`, kind: 'twitch', channel: false, name: 'Twitch video', thumb: null }
        : null;
    }
    if (!TWITCH_CHANNEL.test(first) || TWITCH_NON_CHANNELS.has(first)) return null;
    const login = first.toLowerCase();
    return {
      url: `https://www.twitch.tv/${login}`,
      kind: 'twitch',
      channel: true,
      name: first,
      // Redirects to a "404_preview" image while the channel is offline.
      thumb: `https://static-cdn.jtvnw.net/previews-ttv/live_user_${login}-440x248.jpg`,
    };
  }

  if (host === 'open.spotify.com') {
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts[0]?.startsWith('intl-')) parts.shift(); // open.spotify.com/intl-nl/track/…
    const [what, id] = parts;
    const type = SPOTIFY_TYPES[what];
    if (!type || !SPOTIFY_ID.test(id ?? '')) return null;
    // Title and cover come from Spotify's oEmbed when it's added (popup.js).
    return { url: `https://open.spotify.com/${what}/${id}`, kind: 'spotify', channel: false, name: `Spotify ${type.toLowerCase()}`, thumb: null, type };
  }

  return null;
}

// youtube.com/@handle, /channel/UC… or an older /c/name or /user/name, whichever tab of the channel it is.
function youTubeChannel(first, second) {
  let path, name;
  if (first === 'channel') {
    if (!YOUTUBE_CHANNEL_ID.test(second ?? '')) return null;
    path = `channel/${second}`;
    name = 'YouTube channel';
  } else {
    const old = first === 'c' || first === 'user';
    try {
      name = decodeURIComponent((old ? second : first) ?? '');
    } catch {
      return null;
    }
    if (!YOUTUBE_HANDLE.test(old ? `@${name}` : name)) return null;
    path = (old ? `${first}/` : '') + encodeURI(name.toLowerCase()); // these names ignore case
  }
  const url = `https://www.youtube.com/${path}`;
  // Name and picture come from the channel page when it's added (popup.js).
  return { url, kind: 'youtube', channel: true, name, thumb: null, liveUrl: `${url}/live` };
}

const SITES = { youtube: 'youtube.com', twitch: 'twitch.tv', spotify: 'spotify.com' };

/**
 * Is a tab still on the site of the favourite that plays in it? (Another page of that
 * site counts: YouTube goes on to the next video by itself.)
 * @param {string} favoriteUrl
 * @param {string | undefined} tabUrl  undefined on sites the extension has no access to
 */
export function isOnSite(favoriteUrl, tabUrl) {
  const site = SITES[parseVideo(favoriteUrl)?.kind];
  const host = tabUrl && toUrl(tabUrl)?.hostname;
  return Boolean(site && host) && (host === site || host.endsWith(`.${site}`));
}

/** Parses a pasted URL (scheme optional); only http(s). */
function toUrl(input) {
  const text = input.trim();
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
    return /^https?:$/.test(url.protocol) ? url : null;
  } catch {
    return null;
  }
}

// Where Spotify covers and YouTube channel pictures come from (also in the manifest's content_security_policy).
const IMAGE_HOSTS = ['scdn.co', 'spotifycdn.com', 'googleusercontent.com', 'ggpht.com'];

/** The picture's URL when it's https and from a known host, safe inside CSS url("…"); else undefined. */
export function safeImage(src) {
  try {
    const url = new URL(src);
    const known = IMAGE_HOSTS.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`));
    return url.protocol === 'https:' && known ? url.href.replace(/["\\]/g, (c) => encodeURIComponent(c)) : undefined;
  } catch {
    return undefined;
  }
}

/** Strips notification counts and the site suffix from a tab title. */
export function cleanTitle(title = '') {
  return title.replace(/^\(\d+\+?\)\s*/, '').replace(/\s*[-–|]\s*(YouTube|Twitch|Spotify)\s*$/i, '').trim();
}
