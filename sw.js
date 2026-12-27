// KotakApp service worker 0.64.11
// Страницы: сеть в первую очередь, кэш как запасной вариант (офлайн).
// Файлы текущей версии (?v=) и картинки: сразу из кэша, это ускоряет запуск.
// Supabase, звонки и любые чужие домены не трогаем.
const CACHE = 'kotak-0.64.11';
const VER = CACHE.replace('kotak-', '');
const SHELL = ['./', 'app.html', 'index.html', 'styles.css?v=' + VER, 'app.js?v=' + VER, 'i18n.js?v=' + VER, 'config.js?v=' + VER, 'manifest.webmanifest', 'icon-192.png', 'logo-mark.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;      // Supabase, CDN и т.д.
  if (req.headers.has('range')) return;                  // видео/аудио кусками
  // Файлы этого релиза (?v=версия) и картинки не меняются до следующей версии: берём из кэша мгновенно.
  const fixed = url.searchParams.get('v') === VER || /\.(png|jpe?g|webp|svg|ico|woff2?)$/i.test(url.pathname);
  if (fixed) {
    e.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res && res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {}); }
        return res;
      }))
    );
    return;
  }
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() =>
        caches.match(req, { ignoreSearch: false })
          .then((hit) => hit || caches.match(req, { ignoreSearch: true }))
          .then((hit) => hit || (req.mode === 'navigate' ? caches.match('index.html').then((r) => r || caches.match('./')) : undefined))
          .then((hit) => hit || Response.error())
      )
  );
});

// Нажатие на уведомление: открыть уже запущенное приложение или новое окно.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ('focus' in c) return c.focus();
      }
      return self.clients.openWindow('./');
    })
  );
});
