const CACHE_NAME = 'soleverde-v35';
const ASSETS = ['./', './index.html', './manifest.json'];

// Install: download fresh copies (bypass the browser's HTTP cache)
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache =>
      Promise.all(ASSETS.map(u =>
        fetch(new Request(u, { cache: 'reload' })).then(r => { if (r.ok) return cache.put(u, r); })
      ))
    )
  );
  self.skipWaiting();
});

// Activate: remove old versions and take control immediately
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Network first for the app page (max 3s wait), saved copy when offline or slow.
// So: online users always get the newest version; offline users still open instantly.
function networkFirst(request) {
  return new Promise(resolve => {
    let done = false;
    const fromCache = () => caches.match(request, { ignoreSearch: true }).then(c => c || caches.match('./index.html')).then(c => {
      if (!done && c) { done = true; resolve(c); }
      return c;
    });
    const timer = setTimeout(fromCache, 3000);
    fetch(request.url, { cache: 'no-cache' }).then(res => {
      if (res && res.status === 200) {
        const copy = res.clone();
        caches.open(CACHE_NAME).then(c => c.put(request.url.endsWith('/') ? './' : request, copy));
      }
      if (!done) { done = true; clearTimeout(timer); resolve(res); }
    }).catch(() => {
      clearTimeout(timer);
      fromCache().then(c => {
        if (!done) { done = true; resolve(c || new Response('Offline — please connect to the internet once to install the app.', { status: 503, headers: { 'Content-Type': 'text/plain' } })); }
      });
    });
  });
}

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;   // Google Sheets sync etc. go straight to network
  if (event.request.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname.endsWith('/')) {
    event.respondWith(networkFirst(event.request));
    return;
  }
  event.respondWith(
    fetch(event.request).then(res => {
      if (res.status === 200) { const copy = res.clone(); caches.open(CACHE_NAME).then(c => c.put(event.request, copy)); }
      return res;
    }).catch(() => caches.match(event.request).then(c => c || caches.match('./index.html')))
  );
});
