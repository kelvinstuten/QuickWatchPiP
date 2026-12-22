# QuickWatchPiP privacy policy

QuickWatchPiP doesn't collect, sell or share any data. It has no server and no account.

## What is stored, and where

- Your favourites (link, title, channel or artist name and, for Spotify, the cover image link) are stored in your browser's extension sync storage. If you turned on your browser's own sync (for example Chrome signed in to your Google account), your browser keeps them in sync between your computers through your browser account, as it does with your bookmarks. Without that, they stay in this browser. The developer never receives them.
- Whether a favourite is live is remembered for 3 minutes, and which favourite is playing until you close it, in the browser's session storage.
- Which favourites are live, and which went live since you last opened the popup (the number on the icon), is stored in this browser only.
- Removing the extension deletes this data from that browser.
- **Copy all links** copies the links of your favourites to your clipboard, only when you press it.

## What the extension reads

- When the popup is open, it reads the address and title of the tab you're on, only to offer adding it when it's a YouTube video or channel, Twitch channel or Spotify page.
- When you click a favourite, it opens that page in a new tab and runs a small script there to start Picture-in-Picture.
- To show who's live, your browser downloads the YouTube page of each YouTube favourite and the preview image of each Twitch channel, in the same way as when you visit them yourself. It does this when you open the popup, and in the background to see who went live: every 5 minutes for Twitch and every 15 minutes for YouTube. YouTube receives your YouTube cookies with these requests, as on any visit. YouTube videos that can't go live are only checked once per browser session.
- When you add a YouTube video, its title and channel name are fetched from YouTube. When you add a YouTube channel, its name and picture are.
- When you add a Spotify link, its title and cover are fetched from Spotify's public link-preview service (open.spotify.com/oembed). Playing it uses your own Spotify login in that tab, as when you open Spotify yourself.

## Third parties

QuickWatchPiP sends nothing to the developer or any other party. The only websites it contacts are youtube.com, twitch.tv, open.spotify.com, the servers their thumbnails and covers come from (such as i.ytimg.com, static-cdn.jtvnw.net and Spotify's image servers).

## Contact

Questions: open an issue at https://github.com/kelvinstuten/QuickWatchPiP/issues
