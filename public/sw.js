// Service Worker барои Binosoz.tj
// 1. Кэшкунии тасвирҳо, нақшаҳои ошёнаҳо (схемаҳо), моделҳои 3D, шрифтҳо ва тарҳи барнома
// 2. Огоҳиномаҳои фаврӣ (Push Notifications) ва PWA

const CACHE_VERSION = 'v2';
const STATIC_CACHE = `binosoz-static-${CACHE_VERSION}`;
const IMAGE_CACHE = `binosoz-images-${CACHE_VERSION}`;
const FONT_CACHE = `binosoz-fonts-${CACHE_VERSION}`;

// Рӯйхати захираҳои асосии барнома барои кэши фаврӣ ҳангоми насб
const PRECACHE_ASSETS = [
  '/',
  '/favicon.png',
  '/icon-192.png',
  '/icon-512.png',
  '/manifest.webmanifest',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => {
        return cache.addAll(PRECACHE_ASSETS).catch((err) => {
          console.warn('[SW] Precache partial error:', err);
        });
      })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  const allowedCaches = [STATIC_CACHE, IMAGE_CACHE, FONT_CACHE];
  event.waitUntil(
    caches
      .keys()
      .then((keys) => {
        return Promise.all(
          keys.map((key) => {
            if (!allowedCaches.includes(key) && key.startsWith('binosoz-')) {
              console.log('[SW] Deleting obsolete cache:', key);
              return caches.delete(key);
            }
          })
        );
      })
      .then(() => self.clients.claim())
  );
});

// Тафтиши навъи дархостҳо
function isImageRequest(request, url) {
  if (request.destination === 'image') return true;
  const path = url.pathname.toLowerCase();
  return (
    /\.(png|jpe?g|webp|svg|ico|gif|avif)$/i.test(path) ||
    path.includes('/storage/v1/object/') ||
    path.includes('/contract-templates/') ||
    url.hostname.includes('googleusercontent.com')
  );
}

function isFontRequest(request, url) {
  if (request.destination === 'font') return true;
  const path = url.pathname.toLowerCase();
  return (
    /\.(woff2?|ttf|otf|eot)$/i.test(path) ||
    url.hostname === 'fonts.googleapis.com' ||
    url.hostname === 'fonts.gstatic.com'
  );
}

function is3dModelRequest(request, url) {
  const path = url.pathname.toLowerCase();
  return /\.(glb|gltf|bin|hdr|obj)$/i.test(path);
}

function isStaticAssetRequest(request, url) {
  if (request.destination === 'style' || request.destination === 'script') return true;
  const path = url.pathname.toLowerCase();
  return path.startsWith('/_assets/') || path.startsWith('/assets/') || /\.(css|js|mjs)$/i.test(path);
}

self.addEventListener('fetch', (event) => {
  const request = event.request;

  // Танҳо дархостҳои GET кэш мешаванд
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Дархостҳои ғайри-веб (chrome-extension ва ғайра)-ро сарфи назар мекунем
  if (!url.protocol.startsWith('http')) return;

  // Дархостҳои муҳими динамикӣ (API, Server Functions, Auth, Realtime) мустақим аз шабака мераванд
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/_serverFn') ||
    url.pathname.startsWith('/rest/v1') ||
    url.pathname.startsWith('/auth/v1') ||
    url.pathname.startsWith('/realtime/v1')
  ) {
    return;
  }

  // 1. ТАСВИРҲО ВА СХЕМАҲО (Stale-While-Revalidate: аз кэши маҳаллии Chrome фавран бароварда, дар пасманзар нав мекунад)
  if (isImageRequest(request, url)) {
    event.respondWith(
      caches.open(IMAGE_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const fetchPromise = fetch(request)
          .then((networkResponse) => {
            if (networkResponse && (networkResponse.status === 200 || networkResponse.type === 'opaque')) {
              cache.put(request, networkResponse.clone());
            }
            return networkResponse;
          })
          .catch(() => cached);

        // Агар дар кэш мавҷуд бошад, фавран (0 сония) нишон дода мешавад
        return cached || fetchPromise;
      })
    );
    return;
  }

  // 2. ШРИФТҲОИ GOOGLE ВА ШРИФТҲОИ МАҲАЛЛӢ (Cache-First)
  if (isFontRequest(request, url)) {
    event.respondWith(
      caches.open(FONT_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        try {
          const networkResponse = await fetch(request);
          if (networkResponse && (networkResponse.status === 200 || networkResponse.type === 'opaque')) {
            cache.put(request, networkResponse.clone());
          }
          return networkResponse;
        } catch (e) {
          return cached;
        }
      })
    );
    return;
  }

  // 3. МОДЕЛҲОИ 3D БАРОИ ФАСАД (glb, gltf)
  if (is3dModelRequest(request, url)) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        try {
          const res = await fetch(request);
          if (res && res.status === 200) {
            cache.put(request, res.clone());
          }
          return res;
        } catch (e) {
          return cached;
        }
      })
    );
    return;
  }

  // 4. ДИЗАЙН, CSS ВА SCRIPTS (Stale-While-Revalidate)
  if (isStaticAssetRequest(request, url)) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const fetchPromise = fetch(request)
          .then((networkResponse) => {
            if (networkResponse && networkResponse.status === 200) {
              cache.put(request, networkResponse.clone());
            }
            return networkResponse;
          })
          .catch(() => cached);
        return cached || fetchPromise;
      })
    );
    return;
  }

  // 5. САҲИФАҲОИ HTML (Network-First: аввал саҳифаи нав аз сервер, дар сурати қатъи интернет аз кэш)
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(STATIC_CACHE).then((c) => c.put(request, clone));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;
          return caches.match('/');
        })
    );
    return;
  }
});

// Огоҳиномаҳои Push дар экрани телефони корбар ва PWA
self.addEventListener('push', (event) => {
  let data = { title: 'Огоҳиномаи нав — Binosoz.tj', body: 'Шумо огоҳиномаи нав доред.', url: '/crm-funnel' };
  try {
    if (event.data) {
      data = Object.assign(data, event.data.json());
    }
  } catch (e) {
    if (event.data) {
      data.body = event.data.text();
    }
  }

  const options = {
    body: data.body,
    icon: data.icon || '/icon-192.png',
    badge: '/icon-192.png',
    vibrate: [200, 100, 200],
    data: { url: data.url || '/crm-funnel' },
    tag: data.tag || 'binosoz-lead-' + Date.now(),
    renotify: true,
  };

  event.waitUntil(self.registration.showNotification(data.title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const urlToOpen = event.notification.data?.url || '/crm-funnel';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url.includes(urlToOpen) && 'focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(urlToOpen);
      }
    })
  );
});
