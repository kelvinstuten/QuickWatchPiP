// Runs the real extension in a real browser, in throwaway profiles: node test/browser.mjs [group]
// Uses Brave or Chrome (or BROWSER=/path/to/browser) and the live Twitch, YouTube and Spotify sites, so it needs
// a network connection. VERBOSE=1 shows what each check saw, SHOTS=folder saves pictures of the popup. No dependencies: it speaks the DevTools protocol over a pipe.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const EXTENSION = resolve(import.meta.dirname, '..');
const BROWSER = [
  process.env.BROWSER,
  '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find((path) => path && existsSync(path));
const LIVE_TWITCH = process.env.LIVE_TWITCH ?? 'relaxbeats'; // a Twitch channel that streams around the clock
const LIVE_YOUTUBE = process.env.LIVE_YOUTUBE ?? 'https://www.youtube.com/@lofigirl';
const TRACK = 'https://open.spotify.com/track/5UqCQaDshqbIk3pkhy4Pjg';
const VIDEO = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const twitch = (name) => ({ url: `https://www.twitch.tv/${name}`, title: name });
const video = (n) => ({ url: `https://www.youtube.com/watch?v=${String(n).padStart(11, 'a')}`, title: `Video ${n}` });
let failed = 0;

async function launch() {
  const profile = mkdtempSync(join(tmpdir(), 'qwp-'));
  const browser = spawn(BROWSER, ['--headless=new', '--remote-debugging-pipe', '--enable-unsafe-extension-debugging', `--user-data-dir=${profile}`, '--no-first-run', '--mute-audio', '--window-size=900,900', 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  const waiting = new Map();
  const errors = [];
  let lastId = 0;
  let buffer = '';
  browser.stdio[4].on('data', (data) => {
    const parts = (buffer + data).split('\0');
    buffer = parts.pop();
    for (const message of parts.map((part) => JSON.parse(part))) {
      if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
      const [done, fail] = waiting.get(message.id) ?? [];
      if (message.error) fail?.(new Error(message.error.message));
      else done?.(message.result);
    }
  });
  const send = (method, params = {}, sessionId) => new Promise((done, fail) => {
    waiting.set(++lastId, [done, fail]);
    browser.stdio[3].write(`${JSON.stringify({ id: lastId, method, params, sessionId })}\0`);
  });
  /** Runs an async function body in a page, as if the user clicked. */
  const run = async (session, body) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression: `(async () => { ${body} })()`, awaitPromise: true, returnByValue: true, userGesture: true }, session);
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  const attach = async (targetId) => {
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    return sessionId;
  };
  const { id } = await send('Extensions.loadUnpacked', { path: EXTENSION });
  // "Reject all" on YouTube's cookie screen, which a fresh profile would get.
  await send('Storage.setCookies', { cookies: [{ name: 'SOCS', value: 'CAI', domain: '.youtube.com', path: '/', secure: true, expires: Date.now() / 1000 + 86400 }] });

  /** Opens the popup (as a tab); `before` runs in it first. */
  const open = async (before, wait = 1200) => {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const popup = await attach(targetId);
    await send('Page.enable', {}, popup);
    await send('Runtime.enable', {}, popup);
    if (before) await send('Page.addScriptToEvaluateOnNewDocument', { source: before }, popup);
    await send('Page.navigate', { url: `chrome-extension://${id}/popup.html` }, popup);
    await sleep(wait);
    return { popup, targetId };
  };
  const { popup: main } = await open();
  const b = {
    send, run, open, errors, main,
    inMain: (body) => run(main, body),
    seed: (favorites) => run(main, `const m = await import('/favorites.js'); await chrome.storage.sync.clear(); await chrome.storage.session.remove('liveCache'); await m.saveFavorites(${JSON.stringify(favorites)});`),
    playing: () => run(main, `return (await chrome.storage.session.get('nowPlaying')).nowPlaying?.url ?? null`),
    siteTabs: () => run(main, `return (await chrome.tabs.query({})).map((t) => t.url).filter((u) => /youtube|twitch|spotify/.test(u))`),
    click: async (url) => {
      const { popup } = await open();
      await run(popup, `[...document.querySelectorAll('.card')].find((c) => c.dataset.url === ${JSON.stringify(url)}).querySelector('.watch').click()`);
      return popup;
    },
    until: async (body, ms = 12000) => {
      for (const end = Date.now() + ms; Date.now() < end; await sleep(250)) {
        const value = await run(main, body);
        if (value) return value;
      }
      return null;
    },
    siteTab: async (pattern) => {
      const { targetInfos } = await send('Target.getTargets');
      const target = targetInfos.find((t) => t.type === 'page' && pattern.test(t.url));
      return target && attach(target.targetId);
    },
    close: async () => {
      browser.kill();
      await Promise.race([new Promise((done) => browser.on('exit', done)), sleep(3000)]);
      rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    },
  };
  b.play = async (url) => {
    const popup = await b.click(url);
    await b.until(`return (await chrome.storage.session.get('nowPlaying')).nowPlaying?.url === ${JSON.stringify(url)}`);
    return popup;
  };
  return b;
}

/** `test` returns what it saw; `ok` says whether that's right. */
async function check(name, test, ok) {
  let seen;
  let passed = false;
  try {
    seen = await Promise.race([test(), sleep(40000).then(() => { throw new Error('took too long'); })]);
    passed = ok(seen);
  } catch (error) {
    seen = error.message;
  }
  if (!passed) failed++;
  console.log(`${passed ? '✔' : '✖'} ${name}${passed && !process.env.VERBOSE ? '' : `\n    ${JSON.stringify(seen)}`}`);
}

// Stands in for the sites: every request takes `ms`, and is counted.
const fakeSites = (ms, body = '"isLiveContent":true') => `
  globalThis.stat = { requests: 0, now: 0, most: 0 };
  globalThis.fetch = async (url) => {
    stat.requests++; stat.now++; stat.most = Math.max(stat.most, stat.now);
    await new Promise((done) => setTimeout(done, ${ms}));
    stat.now--;
    return new Response(${JSON.stringify(body)});
  };`;

const groups = {
  async list(b) {
    const cards = `[...document.querySelectorAll('#grid .card')].map((c) => [c.querySelector('.title').textContent, c.querySelector('.meta').textContent, Boolean(c.querySelector('.thumb').style.backgroundImage)])`;
    const paste = (links) => `const data = new DataTransfer(); data.setData('text', ${JSON.stringify(links.join('\n'))});
      document.getElementById('url').dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));`;

    await check('adds every kind, with title, picture and live status; nothing blocked', async () => {
      const { popup } = await b.open(`globalThis.blocked = []; document.addEventListener('securitypolicyviolation', (e) => blocked.push(e.blockedURI))`);
      return b.run(popup, `${paste([LIVE_YOUTUBE, twitch(LIVE_TWITCH).url, VIDEO, TRACK])} await new Promise((done) => setTimeout(done, 6000)); return { cards: ${cards}, blocked }`);
    }, ({ cards: c, blocked }) => c.length === 4 && c.every((card) => card[2]) && c[0][1] === 'Live now' && c[1][1] === 'Live now' && !c[0][0].startsWith('@') && !blocked.length);

    await check('reorder, remove, wrong and duplicate links', async () => {
      const { popup } = await b.open();
      return b.run(popup, `const urls = () => [...document.querySelectorAll('.card')].map((c) => c.dataset.url); const pause = () => new Promise((done) => setTimeout(done, 400)); const start = urls();
        document.querySelectorAll('.card')[0].dispatchEvent(new DragEvent('dragstart')); document.querySelectorAll('.card')[2].dispatchEvent(new DragEvent('drop', { cancelable: true })); await pause(); const moved = urls();
        document.querySelector('.remove').click(); document.querySelector('.confirm:not([hidden]) .danger').click(); await pause();
        const say = async (link) => { document.getElementById('url').value = link; document.getElementById('add').requestSubmit(); await pause(); return document.getElementById('status').textContent; };
        return { start, moved, left: urls(), wrong: await say('https://example.com'), duplicate: await say(urls()[0]) }`);
    }, (r) => r.moved.join() === [r.start[1], r.start[2], r.start[0], r.start[3]].join() && r.left.join() === r.moved.slice(1).join() && /not a/.test(r.wrong) && /already/.test(r.duplicate));

    await check('adding survives closing the popup right away', async () => {
      await b.seed([]);
      const { popup, targetId } = await b.open(fakeSites(1500));
      await b.run(popup, `document.getElementById('url').value = 'https://www.youtube.com/@NASA'; document.getElementById('add').requestSubmit();`);
      await sleep(150);
      await b.send('Target.closeTarget', { targetId });
      await sleep(300);
      const { popup: again } = await b.open(undefined, 5000);
      return b.run(again, `return ${cards}`);
    }, (c) => c.length === 1 && c[0][0] === 'NASA' && c[0][2]);

    await check('300 favourites: quick, few rebuilds, no flood of requests', async () => {
      await b.seed(Array.from({ length: 300 }, (_, i) => (i % 2 ? video(i) : twitch(`chan${i}`))));
      const { popup } = await b.open(`${fakeSites(100)} globalThis.busy = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) busy += e.duration; }).observe({ type: 'longtask', buffered: true });
        globalThis.rebuilds = 0; addEventListener('DOMContentLoaded', () => new MutationObserver((m) => { globalThis.first ??= performance.now(); rebuilds += m.length; }).observe(document.getElementById('grid'), { childList: true }));`, 500);
      return b.run(popup, `document.documentElement.scrollTop = document.body.scrollTop = 400; const y = () => document.documentElement.scrollTop + document.body.scrollTop; const before = y();
        for (let i = 0; i < 60 && stat.requests < 300; i++) await new Promise((done) => setTimeout(done, 100)); await new Promise((done) => setTimeout(done, 500)); return { first: Math.round(first), rebuilds, busy: Math.round(busy), ...stat, scrollKept: y() === before }`);
    }, (r) => r.first < 1000 && r.rebuilds < 60 && r.busy < 1500 && r.most <= 12 && r.requests === 300 && r.scrollKept);

    await check('closing the popup halfway keeps the checks that were done', async () => {
      await b.seed(Array.from({ length: 12 }, (_, i) => video(i)));
      const { targetId } = await b.open(`${fakeSites(50)} { const quick = fetch; let n = 0; globalThis.fetch = async (url) => { if (++n > 5) await new Promise(() => {}); return quick(url); }; }`, 1800);
      await b.send('Target.closeTarget', { targetId });
      return b.inMain(`return Object.keys((await chrome.storage.session.get('liveCache')).liveCache ?? {}).length`);
    }, (n) => n >= 5);

    await check('offline: no errors, the favourite is still added', async () => {
      await b.seed([twitch('alpha1')]);
      b.errors.length = 0;
      const { popup } = await b.open(`globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); }`);
      return { cards: await b.run(popup, `document.getElementById('url').value = 'https://www.youtube.com/@NASA'; document.getElementById('add').requestSubmit(); await new Promise((done) => setTimeout(done, 600)); return ${cards}`), errors: [...b.errors] };
    }, (r) => r.cards.length === 2 && !r.errors.length);

    for (const mode of ['light', 'dark']) {
      await check(`${mode} theme: readable, nothing sticks out, every button has a name`, async () => {
        await b.seed([{ ...twitch(LIVE_TWITCH), title: 'Averyveryverylongwordwithoutanyspacesatallwhichmayoverflowthecard' }, { ...video(1), author: 'x'.repeat(90) }]);
        await b.inMain(`await chrome.storage.local.set({ liveAlerts: { live: ['${twitch(LIVE_TWITCH).url}'], fresh: ['${twitch(LIVE_TWITCH).url}'] } })`);
        const { popup } = await b.open();
        await b.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: mode }] }, popup);
        await sleep(1200);
        if (process.env.SHOTS) {
          const { data } = await b.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: 640, height: 340, scale: 1 } }, popup);
          writeFileSync(join(process.env.SHOTS, `popup-${mode}.png`), Buffer.from(data, 'base64'));
        }
        return b.run(popup, `const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
          const light = (color) => { ctx.fillStyle = color; ctx.fillRect(0, 0, 1, 1); const [r, g, bl] = [...ctx.getImageData(0, 0, 1, 1).data].map((v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * bl; };
          const back = (e) => { for (; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (!/, 0\\)$/.test(c)) return c; } return '#fff'; };
          const contrast = (selector) => { const e = document.querySelector(selector); const [x, y] = [light(getComputedStyle(e).color), light(back(e))].sort((p, q) => q - p); return Number(((x + .05) / (y + .05)).toFixed(2)); };
          const box = document.querySelector('.card').getBoundingClientRect();
          return { contrast: Object.fromEntries(['.meta', '.sub', '.tools span', 'button.primary', '.live:not([hidden])', '.new:not([hidden])'].map((s) => [s, contrast(s)])), wide: document.documentElement.scrollWidth > innerWidth, cardSticksOut: document.querySelector('.card .title').scrollWidth > box.width + 1,
            unnamed: [...document.querySelectorAll('button, input')].filter((e) => !e.textContent.trim() && !e.getAttribute('aria-label')).length }`);
      }, (r) => Object.values(r.contrast).every((c) => c >= 4.5) && !r.wide && !r.cardSticksOut && !r.unnamed);
    }
  },

  async play(b) {
    const url = twitch(LIVE_TWITCH).url;
    await b.seed([twitch(LIVE_TWITCH), { url: LIVE_YOUTUBE, title: 'Lofi Girl' }]);

    await check('Twitch floats and plays; closing the window closes its tab', async () => {
      await b.play(url);
      const started = await b.playing();
      const tab = await b.siteTab(/twitch/);
      const floating = await b.run(tab, `const v = document.pictureInPictureElement; const r = Boolean(v) && !v.paused; await document.exitPictureInPicture(); return r`);
      await sleep(1500);
      return { started, floating, tabs: await b.siteTabs(), playing: await b.playing() };
    }, (r) => r.started === url && r.floating && !r.tabs.length && !r.playing);

    await check('"back to tab" keeps the stream open', async () => {
      await b.play(url);
      await b.inMain(`await chrome.tabs.update((await chrome.storage.session.get('nowPlaying')).nowPlaying.tabId, { active: true })`);
      await b.run(await b.siteTab(/twitch/), `await document.exitPictureInPicture()`);
      await sleep(1500);
      return b.siteTabs();
    }, (tabs) => tabs.length === 1);

    await check('starting a YouTube channel closes the previous stream; Stop closes it', async () => {
      const popup = await b.play(LIVE_YOUTUBE);
      const [playing, tabs] = [await b.playing(), await b.siteTabs()];
      await b.run(popup, `document.getElementById('now-stop').click()`);
      await sleep(1000);
      return { playing, tabs, after: await b.siteTabs(), nowPlaying: await b.playing() };
    }, (r) => r.playing === LIVE_YOUTUBE && r.tabs.length === 1 && !r.after.length && !r.nowPlaying);

    await check('two quick clicks open one tab', async () => {
      const { popup } = await b.open();
      await b.run(popup, `document.querySelector('.watch').click(); await new Promise((done) => setTimeout(done, 200)); document.querySelector('.watch').click()`);
      await sleep(5000);
      return b.siteTabs();
    }, (tabs) => tabs.length === 1);

    await check('going to another site in its tab ends "Now playing"', async () => {
      await b.inMain(`await chrome.tabs.update((await chrome.storage.session.get('nowPlaying')).nowPlaying.tabId, { url: 'https://example.com/' })`);
      await sleep(2000);
      return b.playing();
    }, (playing) => playing === null);
  },

  async background(b) {
    await check('the background check counts who went live; the popup clears it and marks them New, once', async () => {
      await b.seed([twitch(LIVE_TWITCH), { url: LIVE_YOUTUBE, title: 'Lofi Girl' }, twitch('monstercat')]);
      await b.inMain(`await chrome.storage.local.set({ liveAlerts: { live: [], fresh: [] } }); await chrome.alarms.create('live', { when: Date.now() + 100, periodInMinutes: 5 })`);
      const badge = await b.until(`return await chrome.action.getBadgeText({})`, 15000);
      const title = await b.inMain(`return await chrome.action.getTitle({})`);
      const marked = `return [...document.querySelectorAll('.card')].filter((c) => !c.querySelector('.new').hidden).map((c) => c.querySelector('.title').textContent)`;
      const isNew = await b.run((await b.open()).popup, marked);
      const later = await b.run((await b.open()).popup, marked);
      return { badge, title, isNew, later, after: await b.inMain(`return await chrome.action.getBadgeText({})`) };
    }, (r) => r.badge === '2' && r.title.includes('Lofi Girl') && r.isNew.join() === `${LIVE_TWITCH},Lofi Girl` && !r.later.length && r.after === '');

    await check('Spotify: a mini player opens; closing it closes the tab', async () => {
      await b.seed([{ url: TRACK, title: 'Levels', thumb: 'https://i.scdn.co/image/x' }]);
      await b.play(TRACK);
      const opened = await b.run(await b.siteTab(/spotify/), `const w = documentPictureInPicture.window; const r = Boolean(w); w?.close(); return r`);
      await sleep(1800);
      return { opened, tabs: await b.siteTabs(), playing: await b.playing() };
    }, (r) => r.opened && !r.tabs.length && !r.playing);

    await check('an unknown favourite from a newer version is kept, hidden, and breaks nothing', async () => {
      await b.seed([twitch('alpha1'), { url: 'https://example.com/new-kind', title: 'new' }]);
      b.errors.length = 0;
      const { popup } = await b.open();
      return { cards: await b.run(popup, `return document.querySelectorAll('.card').length`), stored: await b.inMain(`return (await chrome.storage.sync.get('order')).order.length`), errors: [...b.errors] };
    }, (r) => r.cards === 1 && r.stored === 2 && !r.errors.length);

    await check('more favourites than fit: says so and keeps the old list', async () => {
      await b.seed([twitch('keepme')]);
      const { popup } = await b.open(fakeSites(1));
      return b.run(popup, `const data = new DataTransfer(); data.setData('text', Array.from({ length: 600 }, (_, i) => 'https://www.twitch.tv/chan' + i).join('\\n'));
        document.getElementById('url').dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); await new Promise((done) => setTimeout(done, 2500));
        return { status: document.getElementById('status').textContent, cards: document.querySelectorAll('.card').length }`);
    }, (r) => /Not saved/.test(r.status) && r.cards === 1);

    await check('stored data cannot inject markup or load pictures from elsewhere', async () => {
      await b.seed([{ ...twitch('alpha1'), title: '<img src=x onerror="window.hacked = 1">' }, { url: TRACK, title: 't', thumb: 'https://example.com/leak.png' }]);
      const { popup } = await b.open();
      return b.run(popup, `return { hacked: window.hacked ?? false, tags: document.querySelectorAll('#grid img, #grid script').length, picture: document.querySelectorAll('.thumb')[3]?.style.backgroundImage ?? '' }`);
    }, (r) => !r.hacked && !r.tags && !r.picture.includes('example.com'));
  },
};

if (!BROWSER) throw new Error('No Brave or Chrome found: set BROWSER to its path.');
await Promise.all(Object.entries(groups).filter(([name]) => !process.argv[2] || name === process.argv[2]).map(async ([, group]) => {
  const browser = await launch();
  try {
    await group(browser);
  } finally {
    await browser.close();
  }
}));
console.log(failed ? `\n${failed} failed` : '\nAll passed');
process.exit(failed ? 1 : 0);
