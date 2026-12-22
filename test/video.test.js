import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseVideo, cleanTitle, isOnSite, safeImage } from '../video.js';

const YT = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';

test('YouTube URLs map to one canonical watch URL', () => {
  for (const input of [
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42',
    'youtube.com/watch?v=dQw4w9WgXcQ',
    'https://m.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://music.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://youtu.be/dQw4w9WgXcQ?si=abc',
    'https://www.youtube.com/shorts/dQw4w9WgXcQ',
    'https://www.youtube.com/live/dQw4w9WgXcQ',
    '  https://www.youtube.com/embed/dQw4w9WgXcQ  ',
  ]) {
    assert.equal(parseVideo(input)?.url, YT, input);
  }
  assert.equal(parseVideo(YT).thumb, 'https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg');
});

test('Twitch channels and VODs', () => {
  assert.deepEqual(parseVideo('https://www.twitch.tv/Some_Streamer/videos'), {
    url: 'https://www.twitch.tv/some_streamer',
    name: 'Some_Streamer',
    kind: 'twitch',
    channel: true,
    thumb: 'https://static-cdn.jtvnw.net/previews-ttv/live_user_some_streamer-440x248.jpg',
  });
  assert.equal(parseVideo('twitch.tv/videos/2205843301')?.url, 'https://www.twitch.tv/videos/2205843301');
});

test('rejects everything else', () => {
  for (const input of [
    'https://www.youtube.com/',
    'https://www.youtube.com/watch?v=short',
    'https://www.youtube.com/@x',
    'https://www.twitch.tv/turbo',
    'https://www.twitch.tv/popout/alpha/chat',
    'https://www.youtube.com/channel/nope',
    'https://www.youtube.com/feed/subscriptions',
    'https://www.twitch.tv/',
    'https://www.twitch.tv/directory',
    'https://www.twitch.tv/videos/abc',
    'https://evil.com/watch?v=dQw4w9WgXcQ',
    'https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ',
    'not a url',
    '',
  ]) {
    assert.equal(parseVideo(input), null, input);
  }
});

test('cleanTitle strips counters and site suffixes', () => {
  assert.equal(cleanTitle('(3) Lofi beats to study to - YouTube'), 'Lofi beats to study to');
  assert.equal(cleanTitle('some_streamer - Twitch'), 'some_streamer');
  assert.equal(cleanTitle('Levels - song and lyrics by Avicii | Spotify'), 'Levels - song and lyrics by Avicii');
  assert.equal(cleanTitle(undefined), '');
});

// Music: YouTube Music tracks and podcast episodes are ordinary YouTube videos;
// Spotify has its own test; other music and podcast sites are refused.
test('music and podcast links', () => {
  assert.equal(parseVideo('https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=RDAMVM')?.url, YT);
  assert.equal(parseVideo('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLpodcast')?.url, YT);
  for (const input of [
    'https://music.youtube.com/playlist?list=OLAK5uy_abc',
    'https://www.youtube.com/playlist?list=PLpodcast',
    'https://www.youtube.com/podcasts',
    'https://podcasts.apple.com/nl/podcast/some-show/id123456789',
    'https://soundcloud.com/artist/track',
    'https://www.twitch.tv/directory/category/music',
  ]) {
    assert.equal(parseVideo(input), null, input);
  }
});

test('Spotify tracks, playlists, albums, artists, podcasts and episodes', () => {
  assert.deepEqual(parseVideo('https://open.spotify.com/intl-nl/track/5UqCQaDshqbIk3pkhy4Pjg?si=abc#x'), {
    url: 'https://open.spotify.com/track/5UqCQaDshqbIk3pkhy4Pjg',
    kind: 'spotify',
    channel: false,
    name: 'Spotify track',
    thumb: null,
    type: 'Track',
  });
  const type = (input) => parseVideo(input)?.type;
  assert.equal(type('open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M'), 'Playlist');
  assert.equal(type('https://open.spotify.com/album/1ATL5GLyefJaxhQzSPVrLX'), 'Album');
  assert.equal(type('https://open.spotify.com/artist/1vCWHaC5f2uS3yhpwWbIA6'), 'Artist');
  assert.equal(type('https://open.spotify.com/show/2MAi0BvDc6GTFvKFPXnkCL'), 'Podcast');
  assert.equal(type('https://open.spotify.com/episode/0Q86acNRm6V9GYx55SXKwf'), 'Episode');
  for (const input of [
    'https://open.spotify.com/',
    'https://open.spotify.com/search/avicii',
    'https://open.spotify.com/track/short',
    'https://open.spotify.com/user/spotify',
    'https://spotify.com/track/5UqCQaDshqbIk3pkhy4Pjg',
  ]) {
    assert.equal(parseVideo(input), null, input);
  }
});

test('knows when the playing tab went to another site', () => {
  const twitch = 'https://www.twitch.tv/alpha';
  assert.equal(isOnSite(twitch, 'https://www.twitch.tv/bravo'), true);
  assert.equal(isOnSite('https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://www.youtube.com/watch?v=jfKfPfyJRdk'), true);
  assert.equal(isOnSite(twitch, 'https://www.youtube.com/'), false);
  assert.equal(isOnSite(twitch, 'https://nottwitch.tv/'), false);
  assert.equal(isOnSite(twitch, undefined), false);
});

test('YouTube channels, by handle or id, on any of their tabs', () => {
  const lofi = parseVideo('https://www.youtube.com/@LofiGirl/streams');
  assert.deepEqual(lofi, {
    url: 'https://www.youtube.com/@lofigirl', kind: 'youtube', channel: true, name: '@LofiGirl', thumb: null,
    liveUrl: 'https://www.youtube.com/@lofigirl/live',
  });
  for (const link of ['youtube.com/@lofigirl', 'https://m.youtube.com/@LOFIGIRL/live?si=abc', 'https://www.youtube.com/%40LofiGirl']) {
    assert.equal(parseVideo(link)?.url, lofi.url, link);
  }
  assert.equal(parseVideo(lofi.url).url, lofi.url);
  const id = 'https://www.youtube.com/channel/UCSJ4gkVC6NrvII8umztf0Ow';
  assert.equal(parseVideo(`${id}/videos`)?.url, id);
  assert.equal(parseVideo('https://www.youtube.com/c/LofiGirl/videos')?.liveUrl, 'https://www.youtube.com/c/lofigirl/live');
  assert.equal(parseVideo('https://www.youtube.com/user/NASAtelevision')?.name, 'NASAtelevision');
  assert.equal(parseVideo('https://www.youtube.com/c'), null);
  const accented = parseVideo('https://www.youtube.com/@Café.Müsik');
  assert.equal(accented.name, '@Café.Müsik');
  assert.equal(parseVideo(accented.url).url, accented.url);
});

test('only pictures from known hosts, that cannot break out of CSS url("…")', () => {
  for (const ok of ['https://i.scdn.co/image/ab67', 'https://image-cdn-ak.spotifycdn.com/image/ab', 'https://yt3.googleusercontent.com/x=s900-c-k']) {
    assert.equal(safeImage(ok), ok);
  }
  for (const bad of ['http://i.scdn.co/a', 'https://example.com/a', 'https://i.scdn.co.evil.com/a', 'https://evilscdn.co/a', 'javascript:alert(1)', 'data:image/png;base64,AA', undefined]) {
    assert.equal(safeImage(bad), undefined, String(bad));
  }
  assert.doesNotMatch(safeImage('https://i.scdn.co/a"),url("https://example.com/leak'), /"/);
  assert.doesNotMatch(safeImage('https://i.scdn.co/a#"),url("x\\'), /["\\]/);
});
