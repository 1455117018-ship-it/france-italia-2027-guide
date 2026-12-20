/* sw.js — keeps a copy of the encrypted page on the phone, so that the handbook opens without a network.
 *
 * The unlock page asks for a copy to be kept (message "save"); from then on every visit to the address of the
 * website is answered from that copy, and version.json says whether the copy is still the current one.
 * The page stays encrypted: nothing here needs the password or sees plain text. */
const CACHE = 'guide';
const root = new URL('./', self.location.href);

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(clients.claim()));

/* the address of the website is answered from the saved copy; without one — and for anything else — the network is used */
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== root.origin) return;
  if (url.pathname !== root.pathname && url.pathname !== root.pathname + 'index.html') return;
  event.respondWith(
    caches.open(CACHE)
      .then(cache => cache.match(root.href))
      .then(hit => (hit && !hit.redirected ? hit : fetch(event.request)))
      .catch(() => fetch(event.request))
  );
});

/* "status": is there a saved copy, and of which version.
 * "save": keep the page the website serves now (fresh: download it again even if the network cache has it) */
self.addEventListener('message', event => {
  const data = event.data || {};
  if (data.type === 'status') {
    event.waitUntil((async () => {
      const cache = await caches.open(CACHE);
      const version = await cache.match('version.json');
      const result = { saved: !!(await cache.match(root.href)), built: version ? (await version.json()).built : null };
      if (event.ports[0]) event.ports[0].postMessage(result);
    })());
  }
  if (data.type === 'save') {
    event.waitUntil((async () => {
      const result = { saved: false, built: null, fresh: !!data.fresh };
      try {
        const page = await fetch(root.href, data.fresh ? { cache: 'reload' } : {});
        const version = await fetch('version.json', { cache: 'no-store' });
        if (!page.ok || !version.ok) throw new Error(page.status + ' ' + version.status);
        result.built = (await version.clone().json()).built;
        const cache = await caches.open(CACHE);
        await cache.put(root.href, page);
        await cache.put('version.json', version);
        result.saved = true;
      } catch (error) { /* not saved: the page tells the reader */ }
      if (event.ports[0]) event.ports[0].postMessage(result);
      for (const client of await clients.matchAll({ type: 'window' })) client.postMessage(result);
    })());
  }
});
