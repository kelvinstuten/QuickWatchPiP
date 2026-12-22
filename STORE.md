# Chrome Web Store listing

Step by step through the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole), with the texts to copy-paste. The dashboard's tabs come in this order: Package, Store listing, Privacy, Distribution, Test instructions. After publishing, section 7 has a launch post.

## 0. Before you start

- **Developer account:** sign in at the dashboard with the Google account you want to publish with. A new account pays a one-time registration fee of US$5 and needs 2-Step Verification. Under **Account**, fill in a contact email and verify it; you can't publish before that.
- **Public GitHub repo:** create `github.com/kelvinstuten/QuickWatchPiP` (public) and push this repo, so the privacy policy link below works. Optional: upload `store/social-preview-1280x640.png` under the repo's Settings → Social preview.
- **Zip:** `dist/QuickWatchPiP-<version>.zip` holds only the extension files. Make it again after every change (and raise `version` in `manifest.json` for an update):

```bash
rm -f dist/QuickWatchPiP-0.8.0.zip && zip -X -r dist/QuickWatchPiP-0.8.0.zip manifest.json background.js favorites.js live.js pip.js popup.html popup.css popup.js video.js icons -x '*.DS_Store'
```

## 1. Package

Click **New item** and upload `dist/QuickWatchPiP-0.8.0.zip`. Name, summary, version and icon are read from `manifest.json`.

## 2. Store listing

**Title** (from `manifest.json`, max. 75 characters): QuickWatchPiP – Picture-in-Picture for your favourite streams

No other brands' names in the title: Google can reject that as misleading. They're fine in the description.

**Summary** (from `manifest.json`, max. 132 characters): Watch streams, videos and music in a floating window while you work, and know when they go live. No account, no tracking.

**Description:**

```
Keep watching while you work. QuickWatchPiP floats your favourite Twitch streams, YouTube videos and Spotify music on top of everything, one click from your toolbar. And when one of your streamers goes live, a number on the icon tells you, so you don't need to keep tabs open to check.

HOW IT WORKS
• Add a favourite by pasting a link, or add the Twitch or YouTube channel, video or Spotify page you're on
• Click the icon and pick a favourite
• It opens in a floating Picture-in-Picture window (Spotify in its Miniplayer), and you stay on the tab you were on

FEATURES
• Twitch channels and videos, YouTube channels, videos and livestreams
• Spotify tracks, playlists, albums, artists, podcasts and episodes, with their cover and a label saying which it is
• See who's live: a red Live badge on Twitch and YouTube streams that are live right now, and a Live filter
• A red number on the icon when your streams go live, until you open the popup, where they are marked New
• Filter on Twitch, YouTube or Spotify
• Now playing: the icon's play button turns into dancing bars while something plays; see what, jump to its tab or stop it
• Drag to reorder; removing asks first
• Your favourites follow you to your other computers with your browser's sync, and Copy all links moves them to another browser
• Light and dark theme, following your system

LOCAL BY DESIGN
No account. No server. No tracking. Your favourites stay in your own browser, and nothing is sent to the developer. QuickWatchPiP doesn't collect, sell or share any data.

Works in Chrome, Brave, Edge and other Chromium-based browsers.

QuickWatchPiP is not affiliated with or endorsed by YouTube, Google, Twitch or Spotify.
```

**Category:** Entertainment

**Language:** English

**Graphics** (in `store/`; the streams, videos and covers in them are made up):
- Store icon (128×128): `icons/icon-128.png`
- Screenshots (1280×800), in this order: `store/screenshot-1-popup.png`, `store/screenshot-2-pip.png`, `store/screenshot-3-spotify.png`, `store/screenshot-4-dark.png`
- Small promo tile (440×280): `store/promo-small-440x280.png`
- Marquee promo tile (1400×560): `store/promo-marquee-1400x560.png`
- Global promo video: leave empty.

**Additional fields:**
- **Official URL:** none (that's for a verified website of your own).
- **Homepage URL:** https://github.com/kelvinstuten/QuickWatchPiP
- **Support URL:** https://github.com/kelvinstuten/QuickWatchPiP/issues
- **Mature content:** No.

## 3. Privacy

**Single purpose description:**

```
Keeps a list of the user's favourite Twitch streams, YouTube videos and Spotify music and opens them in Picture-in-Picture, showing which streams are live.
```

**Permission justification — storage:**

```
Stores the user's favourites in the browser's extension storage (in sync storage, so the browser's own sync can bring them to the user's other computers), remembers which of them are live (and which went live since the user last opened the popup), and remembers which favourite is playing until its tab closes.
```

**Permission justification — alarms:**

```
Every few minutes, checks whether any of the user's favourite Twitch and YouTube channels and streams went live, to show their number on the toolbar icon until the user opens the popup.
```

**Permission justification — scripting:**

```
When the user clicks a favourite, injects the extension's own script into that YouTube, Twitch or Spotify tab to start Picture-in-Picture on its video, or Spotify's Miniplayer for music.
```

**Host permission justification:**

```
youtube.com and twitch.tv: to start Picture-in-Picture in the stream's tab, to read the tab the user is on when they add it, to fetch a YouTube video's title or a channel's name and picture, and to see whether a favourite is live. static-cdn.jtvnw.net: Twitch's preview images, which show whether a channel is live. open.spotify.com: to open Spotify's Miniplayer in that tab, to read the Spotify page the user is on when they add it, and to fetch a favourite's title and cover from Spotify's public oEmbed service. Everything happens locally in the browser; nothing is sent to the developer or any other server.
```

**Are you using remote code?** No, I am not using remote code.

**Data usage:** tick none of the data types (nothing leaves the browser). Tick all three certifications (no selling, no unrelated use, no creditworthiness use).

**Privacy policy URL:** https://github.com/kelvinstuten/QuickWatchPiP/blob/main/PRIVACY.md

## 4. Distribution

- **Payments:** Free
- **Visibility:** Public (or Unlisted to share by link only)
- **Regions:** All regions

## 5. Test instructions

**Username / password:** leave empty.

**Additional instructions:**

```
No account or login needed for Twitch and YouTube.
1. Open any YouTube video, or go to a live channel on https://www.twitch.tv/.
2. Click the QuickWatchPiP icon and press Add on the "On this tab" card.
3. Go to another tab, click the icon again and click the card. The stream opens in Picture-in-Picture and you're switched back to your tab.
4. The Live filter shows only favourites that are live right now.
Spotify favourites (paste an open.spotify.com link) need a Spotify login in the browser to play; the rest of the extension works without one.
```

## 6. Submit

Click **Submit for review**. Leave "publish automatically after review" on, or turn it off to publish by hand once it's approved. The first review usually takes from a few days to a few weeks; host permissions add to the review time. Questions from the review team arrive at the contact email.

## 7. After publishing: one launch post

Post once per community, with the story of why you built it; no repeated posts. Read each community's rules on self-promotion first (some allow it only in a weekly thread). Good fits: r/SideProject, r/chrome_extensions, r/Twitch, Tweakers forum (Software). Add a 10-second GIF: open the popup, click a card, the window pops out.

**English (Reddit):**

```
Title: I built a browser extension that floats your favourite streams on top of your work, and tells you when they go live

I kept a Twitch stream open in a tab while working and constantly switched back to it. Browsers can already do Picture-in-Picture, but getting there takes too many clicks.

So I made QuickWatchPiP: a list of your favourite Twitch channels, YouTube videos and Spotify playlists in your toolbar. Click one and it floats in Picture-in-Picture while you stay where you were. A small red number shows when someone you follow goes live.

It runs entirely in your browser: no account, no server, no tracking. Free, and the source is on GitHub:
<Chrome Web Store link>
https://github.com/kelvinstuten/QuickWatchPiP

I'd love feedback on what's missing.
```

**Nederlands (Tweakers):**

```
Titel: QuickWatchPiP: je favoriete streams zwevend boven je werk, en een seintje als ze live gaan

Ik had tijdens het werken altijd een Twitch-stream open in een tab en wisselde daar steeds naartoe. Browsers kunnen al Picture-in-Picture, maar daar kom je pas na te veel klikken.

Daarom heb ik QuickWatchPiP gemaakt: een lijstje met je favoriete Twitch-kanalen, YouTube-video's en Spotify-afspeellijsten onder je extensieknop. Eén klik en het zweeft in Picture-in-Picture, terwijl jij blijft waar je was. Een rood nummertje laat zien wanneer iemand die je volgt live gaat.

Browsertools die lokaal draaien. Geen account. Geen server. Geen tracking. Gratis, en de broncode staat op GitHub:
<Chrome Web Store-link>
https://github.com/kelvinstuten/QuickWatchPiP

Ik hoor graag wat jullie missen.
```
