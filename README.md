# QuickWatchPiP browser extension

![QuickWatchPiP](store/promo-marquee-1400x560.png)

Built for **livestreams**: see at a glance which of your favourite Twitch and YouTube streams are live, and pop one into Picture-in-Picture with one click while you keep working. YouTube videos and Spotify music work too. Everything runs and is stored in your own browser: no server, no account. Works in Chrome, Edge and Brave.

QuickWatchPiP is not affiliated with or endorsed by YouTube, Google, Twitch or Spotify.

- **Live**: Twitch channels and YouTube streams that are live right now get a red **Live** badge, and Twitch cards show a recent frame of the stream and "Live now" or "Offline". The **Live** filter shows only who's live. Checked when you open the popup (at most every 3 minutes), without API keys or an account.
- **Click the icon**: the popup with your favourites as cards. **Click a card** and the stream opens in Picture-in-Picture, while you stay on the tab you were on.
- **Add** a favourite by pasting a link, or from the **On this tab** card when you're on a Twitch channel, YouTube video or Spotify page. Filter on Twitch, YouTube or Spotify.
- **Reorder** by dragging cards. **Remove** with the × on a card; it asks first.
- **Now playing**: while a favourite plays, a bar at the top of the popup shows it, with **Show tab** and **Stop**, its card gets a purple Playing badge, and the play triangle in the toolbar icon turns into three dancing bars, standing still while the tab is silent (hover it to see what's playing). Starting another favourite closes the previous one (only one Picture-in-Picture window can be open).
- **Spotify**: add tracks, playlists, albums, artists, podcasts and episodes from open.spotify.com. Each card shows its title and cover (from Spotify's link preview) and a label saying what it is (Track, Playlist, Album, Artist, Podcast, Episode). Clicking one opens it in Spotify's own **Miniplayer**, a small always-on-top window; it plays with your Spotify account in that tab (you need to be logged in to Spotify in this browser). If Spotify doesn't offer its Miniplayer, QuickWatchPiP opens its own mini player with the title, cover, play/pause and previous/next, which press Spotify's buttons.

## Screenshots

<p>
  <img src="store/screenshot-1-live.png" width="49%" alt="The popup: who's live, and what's playing">
  <img src="store/screenshot-2-pip.png" width="49%" alt="A stream floating in Picture-in-Picture over your work">
  <img src="store/screenshot-3-spotify.png" width="49%" alt="Spotify playlists, tracks and episodes, and the mini player">
  <img src="store/screenshot-4-dark.png" width="49%" alt="All favourites, dark theme">
</p>

The images in `store/` are the Chrome Web Store graphics (the streams, videos and covers in them are made up); the listing texts are in [STORE.md](STORE.md), the privacy policy in [PRIVACY.md](PRIVACY.md).

## Install (developer mode)

1. Open `brave://extensions` (or `chrome://extensions`) and turn on **Developer mode**.
2. **Load unpacked** → choose this folder.
3. Pin the PiP icon (a purple-pink window popping out of a screen) to the toolbar.

It asks to read data on youtube.com, twitch.tv and open.spotify.com: it needs that to start Picture-in-Picture in the stream's tab, to read the tab you're on when you add it, and to see who's live.

## How Picture-in-Picture starts

Browsers only allow Picture-in-Picture right after a click, and the popup closes as soon as you leave it, so the popup can't hold the video itself. Clicking a card:

1. opens the stream in a new tab at the end of the tab strip, out of the way of your own tabs,
2. injects [`pip.js`](pip.js) while your click still counts as recent (about 5 seconds); it waits for the video and asks for Picture-in-Picture,
3. shows that tab briefly (Chrome doesn't load video in tabs you haven't seen), then switches back to your tab once Picture-in-Picture is on.

For Spotify, step 2 presses Spotify's Miniplayer button instead, because Spotify plays sound without a picture.

Closing the Picture-in-Picture window closes that tab too; "back to tab" keeps it. If the page was too slow (or Twitch shows a mature-content warning), a purple **⧉ Pop out** button appears on the stream's tab instead.

## Your data

- Your favourites are stored in this browser only (`chrome.storage.local`). **Removing the extension deletes them.**
- Live status is cached for 3 minutes in the browser session.

## Code

```
manifest.json   permissions: storage, scripting; hosts: youtube.com, twitch.tv, Twitch preview images, open.spotify.com
background.js   the service worker: switches back to your tab once Picture-in-Picture is on, keeps "Now playing", closes the stream's tab when it ends
popup.html      the popup (markup)
popup.css       its styles, light and dark following the system
popup.js        favourites (add, remove, reorder, filter), live status and starting a stream
pip.js          injected into the stream's tab: finds the video and starts Picture-in-Picture, or Spotify's Miniplayer or our own mini player
video.js        plain logic without chrome.* calls, tested in node: recognises YouTube/Twitch/Spotify links
icons/          logo.svg is the logo (icon-48/128.png); toolbar.svg, with a bigger pop-out window that reads at 16 px, gives icon-16/32.png
store/          Chrome Web Store screenshots and promo tiles
test/           node --test test/*.test.js
```

Live status uses no API keys: Twitch redirects the preview image of an offline channel to a placeholder, and the YouTube page of a running stream says `"isLiveNow":true`. Either can stop working if Twitch or YouTube change that.

## Tests

```bash
node --test test/*.test.js
```

They cover which links are recognised (YouTube watch/short/live/youtu.be, Twitch channels and videos, Spotify tracks, playlists, albums, artists, podcasts and episodes), and which are refused (Apple Podcasts, SoundCloud, YouTube playlists, Spotify search and profile pages).

## Not done yet

- Picture-in-Picture starting is untested on slow connections; see the ⧉ Pop out fallback above.
