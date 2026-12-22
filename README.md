# QuickWatchPiP browser extension

![QuickWatchPiP](store/promo-marquee-1400x560.png)

**Browser tools that run on your device. No account. No server. No tracking.**

Keep watching while you work. QuickWatchPiP floats your favourite Twitch streams, YouTube videos and Spotify music on top of everything, one click from your toolbar. And when one of your streamers goes live, a number on the icon tells you, so you don't need to keep tabs open to check. Everything runs and is stored in your own browser, and nothing is sent to the developer. Works in Chrome, Edge and Brave.

QuickWatchPiP is not affiliated with or endorsed by YouTube, Google, Twitch or Spotify.

- **Click the icon**: the popup with your favourites as cards. **Click a card** and it opens in Picture-in-Picture, while you stay on the tab you were on.
- **Add** a favourite by pasting a link, or from the **On this tab** card when you're on a Twitch or YouTube channel, YouTube video or Spotify page. On a YouTube video, **Add channel** adds its channel instead, so you also see that maker's next livestreams. Filter on Twitch, YouTube or Spotify.
- **Live**: Twitch channels, YouTube channels and YouTube streams that are live right now get a red **Live** badge, and Twitch cards show a recent frame of the stream and "Live now" or "Offline". The **Live** filter shows only who's live. Checked when you open the popup, without API keys or an account.
- **Went live**: the extension checks your streams in the background, Twitch every 5 minutes and YouTube every 15 (a YouTube page is a few hundred KB). When one goes live, a red number on the toolbar icon says how many went live (hover it to see who). Opening the popup clears it, until the next one goes live, and marks who it was about with **New** until you close the popup. Ordinary YouTube videos and ended streams, which can't go live, are only checked once per browser session.
- **Reorder** by dragging cards. **Remove** with the × on a card; it asks first.
- **On your other computers**: your favourites are kept in the browser's sync storage, so with the browser's sync on (e.g. Chrome or Edge signed in to the same account on two computers) they follow you. To move them to another browser, press **Copy all links** at the bottom of the popup and paste them into the add field of QuickWatchPiP there: several links at once are all added.
- **Now playing**: while a favourite plays, a bar at the top of the popup shows it, with **Show tab** and **Stop**, its card gets a purple Playing badge, and the play triangle in the toolbar icon turns into three dancing bars, standing still while the tab is silent (hover it to see what's playing). Starting another favourite closes the previous one (only one Picture-in-Picture window can be open).
- **Spotify**: add tracks, playlists, albums, artists, podcasts and episodes from open.spotify.com. Each card shows its title and cover (from Spotify's link preview) and a label saying what it is (Track, Playlist, Album, Artist, Podcast, Episode). Clicking one opens it in Spotify's own **Miniplayer**, a small always-on-top window; it plays with your Spotify account in that tab (you need to be logged in to Spotify in this browser). If Spotify doesn't offer its Miniplayer, QuickWatchPiP opens its own mini player with the title, cover, play/pause and previous/next, which press Spotify's buttons.

## Screenshots

<p>
  <img src="store/screenshot-1-popup.png" width="49%" alt="The popup: your favourites, who's live and what's playing">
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

- Your favourites are stored in the browser's sync storage (`chrome.storage.sync`). With the browser's sync on, the browser keeps them in sync between your computers through your browser account; without it, they stay in this browser. **Removing the extension deletes them** from that browser, so use **Copy all links** if you want a copy. In Brave this depends on Brave Sync, which isn't confirmed to sync extension data: use Copy all links there.
- Live status is cached for 3 minutes in the browser session; who's live and who went live since you opened the popup is kept in this browser only (`chrome.storage.local`).

## Code

```
manifest.json   permissions: storage, scripting, alarms; hosts: youtube.com, twitch.tv, Twitch preview images, open.spotify.com
background.js   the service worker: switches back to your tab once Picture-in-Picture is on, keeps "Now playing", closes the stream's tab when it ends, checks every 5 minutes who went live and shows the number on the icon
popup.html      the popup (markup)
popup.css       its styles, light and dark following the system
popup.js        favourites (add, remove, reorder, filter), live status and starting a stream
live.js         live status (shared by popup and service worker) and who went live since you last looked
favorites.js    favourites in chrome.storage.sync: one item per favourite plus their order
pip.js          injected into the stream's tab: finds the video and starts Picture-in-Picture, or Spotify's Miniplayer or our own mini player
video.js        plain logic without chrome.* calls, tested in node: recognises YouTube/Twitch/Spotify links
icons/          logo.svg is the logo (icon-48/128.png); toolbar.svg, with a bigger pop-out window that reads at 16 px, gives icon-16/32.png
store/          Chrome Web Store screenshots and promo tiles
test/           node --test test/*.test.js
                node test/browser.mjs runs the extension itself in Brave or Chrome
LICENSE         source-available, all rights reserved; contributions through pull requests
```

Live status uses no API keys: Twitch redirects the preview image of an offline channel to a placeholder, and the YouTube page of a running stream says `"isLive":true` or `"isLiveNow":true` (for a channel, the page `/live`). Either can stop working if Twitch or YouTube change that.

## Tests

```bash
node --test test/*.test.js
```

They cover which links are recognised (YouTube watch/short/live/youtu.be and channels, Twitch channels and videos, Spotify tracks, playlists, albums, artists, podcasts and episodes), and which are refused (Apple Podcasts, SoundCloud, YouTube playlists, Spotify search and profile pages).

The browser test loads the extension in Brave or Chrome with an empty throwaway profile, and checks adding, reordering, live status, the number on the icon, Picture-in-Picture, the Spotify mini player, going offline, 300 favourites, both themes and more:

```bash
node test/browser.mjs
```

It takes about half a minute and uses the real sites, so it can fail when a channel it counts on isn't live: set `LIVE_TWITCH` or `LIVE_YOUTUBE` to another one.

## More tools

Also by Kelvin, made the same way: they run in your own browser, with no account, no server and no tracking.

- [**Auto Tab Groups**](https://github.com/kelvinstuten/AutoTabGroups): no more 40-tab chaos. Your tabs sort themselves into groups by site.
- [**PriceWatchy**](https://github.com/kelvinstuten/PriceWatchy): know when the products you want get cheaper, in any webshop.

## Not done yet

- Picture-in-Picture starting is untested on slow connections; see the ⧉ Pop out fallback above.
- An "Also by Kelvin: Auto Tab Groups · PriceWatchy" line at the bottom of the popup, once all three have a Chrome Web Store link.

## License

Source-available, all rights reserved. You can use QuickWatchPiP and contribute through pull requests; you can't reuse or redistribute its code. See [LICENSE](LICENSE).
