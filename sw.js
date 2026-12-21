// Offline support: fetch fresh when online, fall back to the last copy when not.
const CACHE = 'jacksons-trains-v2';
const FILES = [
  './', 'index.html', 'css/style.css', 'manifest.webmanifest',
  'js/main.js', 'js/pieces.js', 'js/layout.js', 'js/train.js', 'js/draw.js', 'js/sound.js', 'js/cars.js',
  'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// The lettering comes from Google Fonts; keep a copy so it looks right offline too.
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

function worthKeeping(request, res) {
  const url = new URL(request.url);
  if (url.origin === location.origin) return res.ok;
  return FONT_HOSTS.includes(url.hostname) && (res.ok || res.type === 'opaque');
}

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (worthKeeping(e.request, res)) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(async () => {
        const hit = await caches.match(e.request, { ignoreSearch: new URL(e.request.url).origin === location.origin });
        return hit || Response.error();
      }),
  );
});
