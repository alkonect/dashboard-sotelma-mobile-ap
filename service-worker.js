/**
 * SOTELMA SEE — Service Worker
 * Strategy: Cache First for static assets, Network First for pages.
 * Update the CACHE_VERSION string whenever you deploy new files.
 */

const CACHE_VERSION  = 'sotelma-see-v1';
const CACHE_STATIC   = CACHE_VERSION + '-static';

// All files that must be available offline
const STATIC_ASSETS = [
    './',
    './index.html',
    './dashboard.html',
    './alerts.html',
    './sensors.html',
    './sites.html',
    './users.html',
    './reports.html',
    './audit.html',
    './sotelma.css',
    './sotelma-auth.js',
    './logo.png',
    './engineer1.png',
    './engineer2.png',
];

// ─── INSTALL — pre-cache all static assets ───────────────────────────────────
self.addEventListener('install', event => {
    console.log('[SW] Installing SOTELMA SEE service worker...');
    event.waitUntil(
        caches.open(CACHE_STATIC)
            .then(cache => {
                console.log('[SW] Pre-caching static assets');
                return cache.addAll(STATIC_ASSETS);
            })
            .then(() => self.skipWaiting())   // activate immediately
    );
});

// ─── ACTIVATE — clean up old caches ──────────────────────────────────────────
self.addEventListener('activate', event => {
    console.log('[SW] Activating...');
    event.waitUntil(
        caches.keys().then(keys =>
            Promise.all(
                keys
                    .filter(key => key !== CACHE_STATIC)
                    .map(key => {
                        console.log('[SW] Deleting old cache:', key);
                        return caches.delete(key);
                    })
            )
        ).then(() => self.clients.claim())   // take control of all open tabs
    );
});

// ─── FETCH — serve from cache, fall back to network ──────────────────────────
self.addEventListener('fetch', event => {
    const { request } = event;
    const url = new URL(request.url);

    // Let Socket.io & external CDN requests go straight to network
    if (
        url.hostname !== self.location.hostname ||
        request.url.includes('socket.io') ||
        request.url.includes('cdn.') ||
        request.url.includes('unpkg.') ||
        request.url.includes('fonts.')
    ) {
        return; // browser handles it normally
    }

    // HTML pages — Network First (so users always get fresh content when online)
    if (request.headers.get('accept')?.includes('text/html')) {
        event.respondWith(
            fetch(request)
                .then(response => {
                    // Update cache with fresh response
                    const copy = response.clone();
                    caches.open(CACHE_STATIC).then(cache => cache.put(request, copy));
                    return response;
                })
                .catch(() => {
                    // Offline fallback — serve cached version
                    return caches.match(request)
                        .then(cached => cached || caches.match('./index.html'));
                })
        );
        return;
    }

    // Static assets (CSS, JS, images) — Cache First
    event.respondWith(
        caches.match(request).then(cached => {
            if (cached) return cached;
            // Not in cache — fetch and store
            return fetch(request).then(response => {
                if (response.ok) {
                    const copy = response.clone();
                    caches.open(CACHE_STATIC).then(cache => cache.put(request, copy));
                }
                return response;
            });
        })
    );
});

// ─── MESSAGE — force update from app ─────────────────────────────────────────
self.addEventListener('message', event => {
    if (event.data === 'SKIP_WAITING') self.skipWaiting();
});
