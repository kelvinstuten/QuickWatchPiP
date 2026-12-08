# Chrome Web Store listing

Step by step through the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole), with the texts to copy-paste. The dashboard's tabs come in this order: Package, Store listing, Privacy, Distribution, Test instructions.

## 0. Before you start

- **Developer account:** sign in at the dashboard with the Google account you want to publish with. A new account pays a one-time registration fee of US$5 and needs 2-Step Verification. Under **Account**, fill in a contact email and verify it; you can't publish before that.
- **Public GitHub repo:** create `github.com/kelvinstuten/QuickWatchPiP` (public) and push this repo, so the privacy policy link below works. Optional: upload `store/social-preview-1280x640.png` under the repo's Settings → Social preview.
- **Zip:** `dist/QuickWatchPiP-<version>.zip` holds only the extension files. Make it again after every change (and raise `version` in `manifest.json` for an update):

```bash
rm -f dist/QuickWatchPiP-0.4.0.zip && zip -X -r dist/QuickWatchPiP-0.4.0.zip manifest.json background.js pip.js popup.html popup.css popup.js video.js icons -x '*.DS_Store'
```

## 1. Package

Click **New item** and upload `dist/QuickWatchPiP-0.4.0.zip`. Name, summary, version and icon are read from `manifest.json`.

## 2. Store listing

**Title:** QuickWatchPiP (from `manifest.json`)

**Summary** (from `manifest.json`): Your favourite Twitch and YouTube livestreams in Picture-in-Picture with one click, and see who's live. Videos and Spotify too.

**Description:**

```
Who's live right now? QuickWatchPiP shows at a glance which of your favourite Twitch and YouTube livestreams are live, and opens one straight into Picture-in-Picture with a single click, so you can keep watching while you work, browse or game.

HOW IT WORKS
• Add a favourite by pasting a link, or add the YouTube video, Twitch channel or Spotify page you're on
• Click the icon and pick a favourite
• It opens in a floating Picture-in-Picture window (Spotify in its Miniplayer), and you stay on the tab you were on

BUILT FOR LIVESTREAMS
• See who's live: a red Live badge on Twitch and YouTube streams that are live right now
• Live Twitch cards show a recent frame of the stream
• A Live filter that shows only who's live
• One click and the stream floats in Picture-in-Picture, on top of everything

ALSO
• YouTube videos and Twitch videos (VODs)
• Spotify tracks, playlists, albums, artists, podcasts and episodes, with their cover and a label saying which it is
• Filter on Twitch, YouTube or Spotify
• Now playing: the icon's play button turns into dancing bars while something plays; see what, jump to its tab or stop it
• Drag to reorder; removing asks first
• Light and dark theme, following your system

PRIVACY
No account and no server. Your favourites stay in your own browser. QuickWatchPiP doesn't collect, sell or send any data.

Works in Chrome, Brave, Edge and other Chromium-based browsers.

QuickWatchPiP is not affiliated with or endorsed by YouTube, Google, Twitch or Spotify.
```

**Category:** Entertainment

**Language:** English

**Graphics** (in `store/`; the streams, videos and covers in them are made up):
- Store icon (128×128): `icons/icon-128.png`
- Screenshots (1280×800), in this order: `store/screenshot-1-live.png`, `store/screenshot-2-pip.png`, `store/screenshot-3-spotify.png`, `store/screenshot-4-dark.png`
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
Keeps a list of the user's favourite Twitch and YouTube livestreams (and videos and Spotify music), shows which are live, and opens them in Picture-in-Picture.
```

**Permission justification — storage:**

```
Stores the user's favourites locally in the browser, remembers for a few minutes which of them are live, and remembers which favourite is playing until its tab closes.
```

**Permission justification — scripting:**

```
When the user clicks a favourite, injects the extension's own script into that YouTube, Twitch or Spotify tab to start Picture-in-Picture on its video, or Spotify's Miniplayer for music.
```

**Host permission justification:**

```
youtube.com and twitch.tv: to start Picture-in-Picture in the stream's tab, to read the tab the user is on when they add it, to fetch a YouTube video's title, and to see whether a favourite is live. static-cdn.jtvnw.net: Twitch's preview images, which show whether a channel is live. open.spotify.com: to open Spotify's Miniplayer in that tab, to read the Spotify page the user is on when they add it, and to fetch a favourite's title and cover from Spotify's public oEmbed service. Everything happens locally in the browser; nothing is sent to the developer or any other server.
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
1. Open https://www.twitch.tv/ and go to any live channel, or open any YouTube video.
2. Click the QuickWatchPiP icon and press Add on the "On this tab" card.
3. Go to another tab, click the icon again and click the card. The stream opens in Picture-in-Picture and you're switched back to your tab.
4. The Live filter shows only favourites that are live right now.
Spotify favourites (paste an open.spotify.com link) need a Spotify login in the browser to play; the rest of the extension works without one.
```

## 6. Submit

Click **Submit for review**. Leave "publish automatically after review" on, or turn it off to publish by hand once it's approved. The first review usually takes from a few days to a few weeks; host permissions add to the review time. Questions from the review team arrive at the contact email.
