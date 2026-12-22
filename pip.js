/**
 * Injected into the stream tab with chrome.scripting.executeScript, so it must be
 * self-contained. It runs with the user activation of the popup click, which
 * Picture-in-Picture needs.
 * @param {number} returnTabId  tab to switch back to once PiP is on
 * @param {string} url  the favourite being played, for "Now playing"
 * @param {boolean} music  Spotify: if it has no picture (music, podcasts), open a mini player instead
 */
export function enterPictureInPicture(returnTabId, url, music = false) {
  const TIMEOUT_MS = music ? 2500 : 20000; // music must leave time for the mini player while the click still counts
  const started = Date.now();
  const entered = () => chrome.runtime.sendMessage({ type: 'pip-entered', returnTabId, url });
  // Closing the PiP window (rather than "back to tab") leaves this tab hidden: close it too.
  const closeIfHidden = () => setTimeout(() => document.hidden && chrome.runtime.sendMessage({ type: 'close' }), 500);

  const timer = setInterval(() => {
    // Music: only a video with an actual picture counts; a music player may use a <video> for sound.
    // And not a muted one: Spotify shows silent clips as decoration on track pages.
    const video = [...document.querySelectorAll('video')].find((v) => v.readyState >= 1 && (!music || (v.videoWidth > 0 && !v.muted)));
    if (!video && Date.now() - started < TIMEOUT_MS) return;
    clearInterval(timer);
    if (video) pop(video);
    else if (music) openMiniPlayer();
  }, 250);

  function pop(video) {
    video.addEventListener('enterpictureinpicture', entered, { once: true });
    video.addEventListener('leavepictureinpicture', closeIfHidden, { once: true });
    video.play().catch(() => {});
    video.requestPictureInPicture().catch(() => showButton('⧉ Pop out', () => video.requestPictureInPicture()));
  }

  // A page without a picture (music, podcasts): its own miniplayer if it has
  // one (Spotify's "Open Miniplayer"), else ours.
  function openMiniPlayer() {
    const button = document.querySelector('[data-testid="pip-toggle-button"]') ??
      [...document.querySelectorAll('button[aria-label]')].find((b) => /mini ?player/i.test(b.getAttribute('aria-label')));
    if (!button) {
      miniPlayer().catch(() => showButton('⧉ Mini player', openMiniPlayer));
      return;
    }
    // The site opens it in its own click handler, which still has the popup click's activation.
    documentPictureInPicture.addEventListener('enter', (event) => {
      entered();
      event.window.addEventListener('pagehide', closeIfHidden, { once: true });
    }, { once: true });
    button.click();
    setTimeout(() => {
      if (!documentPictureInPicture.window) miniPlayer().catch(() => showButton('⧉ Mini player', openMiniPlayer));
    }, 1000);
  }

  // Our mini player: a small always-on-top window (Document Picture-in-Picture) with
  // what the page says is playing (Media Session) and its controls. Many music
  // players keep their <audio> out of the page, so it clicks the site's own
  // buttons when it finds them, else plays/pauses the page's media.
  async function miniPlayer() {
    const pip = await documentPictureInPicture.requestWindow({ width: 360, height: 120 });
    entered();
    const doc = pip.document;
    const $ = (selector) => doc.querySelector(selector);

    // The window belongs to the page, so the site can draw into it too (Spotify does on a
    // track change). render() puts ours back when that happens.
    function render() {
      doc.head.innerHTML = `<style>
        body { margin: 0; background: #17132b; color: #fff; font: 13px/1.35 system-ui, sans-serif; }
        .qwp { display: flex; align-items: center; gap: 12px; height: 100vh; padding: 12px; box-sizing: border-box; }
        .qwp img { width: 72px; height: 72px; flex: none; border-radius: 8px; object-fit: cover; background: #2a2342; }
        .qwp .text { flex: 1; min-width: 0; }
        .qwp .title { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .qwp .artist, .qwp .note { color: #a9a3c4; font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .qwp .note { color: #ff9db0; }
        .qwp .buttons { display: flex; align-items: center; gap: 6px; margin-top: 8px; }
        .qwp button { border: 0; border-radius: 99px; padding: 6px 11px; background: #ffffff1f; color: #fff; font: inherit; font-weight: 600; cursor: pointer; }
        .qwp button:hover { background: #ffffff33; }
        .qwp button.toggle { background: linear-gradient(135deg, #7c5cff, #ff4d9a); min-width: 46px; }
        .qwp button.back { margin-left: auto; }
        .qwp button:disabled { opacity: .35; cursor: default; }
      </style>`;
      doc.body.innerHTML = `
        <main class="qwp">
          <img alt="">
          <div class="text">
            <div class="title"></div><div class="artist"></div><div class="note" hidden>No player found on this page: use Back to tab.</div>
            <div class="buttons">
              <button class="prev" title="Previous" disabled>⏮</button><button class="toggle" title="Play/pause">▶</button><button class="next" title="Next" disabled>⏭</button>
              <button class="back">Back to tab</button>
            </div>
          </div>
        </main>`;
      $('.toggle').addEventListener('click', () => {
        const button = siteButton('toggle');
        if (button) button.click();
        else {
          const pause = isPlaying();
          for (const m of media()) pause ? m.pause() : m.play().catch(() => {});
        }
        setTimeout(update, 300);
      });
      for (const action of ['prev', 'next']) {
        $(`.${action}`).addEventListener('click', () => {
          siteButton(action)?.click();
          setTimeout(update, 600);
        });
      }
      $('.back').addEventListener('click', () => chrome.runtime.sendMessage({ type: 'show' }));
    }

    // The site's own player buttons, for sites that keep their media out of the page
    // (Spotify). Looked up again every time: players re-render them,
    // e.g. when the track changes.
    const SITE_BUTTONS = {
      toggle: ['[data-testid="control-button-playpause"]'],
      prev: ['[data-testid="control-button-skip-back"]'],
      next: ['[data-testid="control-button-skip-forward"]'],
    };
    // Fallback: a button in the player bar with a matching label (English, Dutch, German).
    const LABELS = {
      toggle: /^(play|pause|afspelen|pauzeren|pauze|wiedergabe|pausieren|abspielen)$/i,
      prev: /^(previous|vorige|zurück)/i,
      next: /^(next|volgende|weiter)/i,
    };
    const PLAYER_BAR = '[data-testid="now-playing-bar"], [aria-label="Now playing bar"], footer';
    const siteButton = (action) =>
      SITE_BUTTONS[action].map((s) => document.querySelector(s)).find(Boolean) ??
      [...document.querySelectorAll(PLAYER_BAR)].flatMap((bar) => [...bar.querySelectorAll('button[aria-label]')])
        .find((b) => LABELS[action].test(b.getAttribute('aria-label').trim()));
    const media = () => [...document.querySelectorAll('audio, video')];
    const isPlaying = () => navigator.mediaSession?.playbackState === 'playing' || media().some((m) => !m.paused);

    // Page text goes in with textContent only.
    function update() {
      if (!$('.qwp')) render();
      const meta = navigator.mediaSession?.metadata;
      $('.title').textContent = meta?.title || document.title;
      $('.artist').textContent = meta?.artist || location.hostname;
      const art = meta?.artwork?.at(-1)?.src;
      $('img').hidden = !art;
      if (art && $('img').src !== art) $('img').src = art;
      const canToggle = Boolean(siteButton('toggle')) || media().length > 0;
      $('.toggle').textContent = isPlaying() ? '❚❚' : '▶';
      $('.toggle').disabled = !canToggle;
      $('.note').hidden = canToggle;
      // Disabled rather than hidden: the site's button can be gone for a moment
      // (re-render, or an ad on Spotify Free, which blocks skipping).
      for (const action of ['prev', 'next']) {
        const button = siteButton(action);
        $(`.${action}`).disabled = !button || button.disabled;
      }
    }

    render();
    update();
    const ticker = setInterval(update, 1000);
    pip.addEventListener('pagehide', () => {
      clearInterval(ticker);
      closeIfHidden();
    }, { once: true });
  }

  // Fallback when the page took too long and the click's activation expired.
  function showButton(label, action) {
    const button = document.createElement('button');
    button.textContent = label;
    button.style.cssText = `
      position: fixed; z-index: 2147483647; top: 16px; right: 16px; padding: 10px 16px;
      border: 0; border-radius: 99px; background: #8b5cf6; color: #fff; cursor: pointer;
      font: 600 14px system-ui, sans-serif; box-shadow: 0 6px 24px #0008;`;
    button.addEventListener('click', () => {
      button.remove();
      Promise.resolve(action()).catch(console.error);
    });
    document.body.append(button);
  }
}
