/* Shows the planner's alerts (at the end), and keeps a copy of the app's own files on the phone, so it opens with no internet. It holds no planner data.
   The saved page opens at once, with no waiting for the internet. Each opening also looks for a newer page, saves it with
   every file it needs, and tells the app, which moves to it the next time it is reopened. Opening with ?safe asks the
   internet first. Raise V to throw every old copy away. */
const V = '1',
  FILES = 'planner-files-' + V,
  FONTS = 'planner-fonts-' + V,
  HOME = self.registration.scope;
const used = (html) => [...html.matchAll(/(?:src|href)="([\w-]+\.(?:js|png)(?:\?\w*)?)"/g)].map((m) => new URL(m[1], HOME).href);
self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(
    fresh()
      .then((r) => r.saved)
      .catch(() => {}),
  );
});
self.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (/^planner-/.test(k) && k !== FILES && k !== FONTS) await caches.delete(k);
      await self.clients.claim();
    })(),
  ),
);
/* the newest page; it is saved only once every file it needs is saved too, so the copy always opens */
async function fresh() {
  const r = await fetch(HOME, { cache: 'no-cache' });
  if (!r.ok || r.redirected) throw Error('no page');
  return { r: r.clone(), saved: save(r) };
}
async function save(r) {
  const html = await r.clone().text(),
    need = used(html),
    c = await caches.open(FILES);
  if (!need.some((u) => /\/link\.js/.test(u))) return;
  await Promise.all(
    need.map(async (u) => {
      if (/\?\w{6,}$/.test(u) && (await c.match(u))) return;
      const f = await fetch(u, { cache: 'no-cache' });
      if (!f.ok) throw Error('missing ' + u);
      await c.put(u, f);
    }),
  );
  const old = await c.match(HOME),
    was = old && (await old.text());
  if (was === html) return;
  await c.put(HOME, r);
  /* the page that is open now may still ask for its own scripts, so those stay until the next change */
  const keep = new Set([HOME, ...need, ...(was ? used(was) : [])]);
  for (const q of await c.keys()) if (!keep.has(q.url)) await c.delete(q);
  if (was) for (const w of await self.clients.matchAll({ type: 'window' })) w.postMessage('newer');
}
async function page(e) {
  const mine = await (await caches.open(FILES)).match(HOME),
    net = fresh();
  e.waitUntil(net.then((x) => x.saved).catch(() => {}));
  if (mine && !/[?&]safe\b/.test(e.request.url)) return mine;
  return net.then((x) => x.r).catch(() => mine || fetch(e.request));
}
async function file(q) {
  const m = await (await caches.open(FILES)).match(q.url);
  return m || fetch(q);
}
async function font(q) {
  const c = await caches.open(FONTS),
    m = await c.match(q.url);
  if (m) return m;
  const r = await fetch(q);
  if (r.ok || r.type === 'opaque') c.put(q.url, r.clone()).catch(() => {});
  return r;
}
self.addEventListener('fetch', (e) => {
  const q = e.request,
    u = new URL(q.url);
  if (q.method !== 'GET') return;
  if (/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) return e.respondWith(font(q));
  if (!q.url.startsWith(HOME)) return;
  const p = q.url.slice(HOME.length).replace(/[?#].*/, '');
  if (q.mode === 'navigate') {
    if (p === '' || p === 'index.html') e.respondWith(page(e));
    return;
  }
  if (/^[\w-]+\.(js|png)$/.test(p) && p !== 'sw.js') e.respondWith(file(q));
});

/* An alert from the planner. Newer iPhones show it by themselves; everywhere else this does. */
self.addEventListener('push', (e) => {
  let n = {};
  try {
    n = e.data.json().notification || {};
  } catch (x) {}
  e.waitUntil(self.registration.showNotification(n.title || 'Planner', { body: n.body || '', icon: 'icon.png' }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((L) => (L.length ? L[0].focus() : self.clients.openWindow(HOME))));
});
