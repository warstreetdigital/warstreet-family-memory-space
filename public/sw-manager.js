/* Warstreet Memories — Scoped Manager Service Worker
 * Security & Privacy Rules:
 *  - NEVER cache Cloudflare Worker API responses, uploads, or authenticated requests.
 *  - NEVER cache private family photographs, videos, or audio files (/api/media/*).
 *  - NEVER store credentials, passwords, or session tokens.
 *  - Cache only public static manager branding assets & Google Fonts stylesheets.
 */
const SW_VERSION = 'warstreet-memories-static-v1';
const STATIC_ASSETS = [
  '/manager-manifest.json',
  '/manager-icon.svg',
  '/manager-icon-192.png',
  '/manager-icon-512.png',
  '/manager-icon-maskable-512.png',
  '/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SW_VERSION)
      .then((cache) => cache.addAll(STATIC_ASSETS))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key.startsWith('warstreet-memories-') && key !== SW_VERSION)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  // Never intercept authenticated requests
  if (req.headers && req.headers.get('Authorization')) return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  // Strictly bypass Cloudflare Worker API & private media storage
  if (
    url.hostname.endsWith('.workers.dev') ||
    url.pathname.startsWith('/api/') ||
    url.pathname.includes('/api/media/')
  ) {
    return;
  }

  // Cache-first only for static manager icon & manifest assets
  const isStaticBrandAsset =
    url.origin === self.location.origin &&
    STATIC_ASSETS.includes(url.pathname);

  if (isStaticBrandAsset) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res && res.status === 200 && res.type === 'basic') {
            const copy = res.clone();
            caches.open(SW_VERSION).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        });
      })
    );
    return;
  }

  // Cache-first for Google Fonts stylesheets & font files only
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res && (res.status === 200 || res.type === 'opaque')) {
            const copy = res.clone();
            caches.open(SW_VERSION).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        }).catch(() => cached);
      })
    );
    return;
  }

  // Navigation requests always go to network so auth/session/frame status is always fresh.
  // If completely offline, show a calm Warm Stone offline notice rather than faking functionality.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(() => new Response(
        '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline | Warstreet Memories</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;background:#B9AA99;color:#34241F;font-family:-apple-system,BlinkMacSystemFont,sans-serif}.card{max-width:420px;width:100%;background:#251C19;color:#F5F0E7;border:1px solid rgba(233,220,197,.22);border-radius:4px;padding:32px 26px;text-align:center}h1{font-family:Georgia,serif;font-weight:500;font-size:28px;margin:0 0 10px;color:#F5F0E7}p{margin:0 0 22px;color:#C9BBA9;font-size:14.5px;line-height:1.55}button{border:1px solid #E9DCC5;background:#E9DCC5;color:#251C19;border-radius:4px;padding:11px 22px;font-size:13px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;cursor:pointer}</style></head><body><div class="card"><h1>You are offline</h1><p>Warstreet Memories needs an internet connection to load and manage your family archive. Reconnect and try again.</p><button onclick="location.reload()">Try Again</button></div></body></html>',
        { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
      ))
    );
  }
});
