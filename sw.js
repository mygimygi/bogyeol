/* 보결 신청 앱 서비스 워커: 앱 설치, 인터넷이 끊겼을 때 첫 화면, 알림 받기 */
importScripts('config.js');

const CACHE = 'bogyeol-v1';
const SHELL = ['./', './index.html', './config.js', './manifest.webmanifest', './icon-192.png', './icon-512.png'];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {}));
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

/* 항상 새 파일을 먼저 받고, 인터넷이 안 될 때만 저장해 둔 화면을 보여 줘요. */
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {}); return r; })
      .catch(() => caches.match(e.request).then(r => r || caches.match('./index.html')))
  );
});

/* 서버는 '소식이 있다'는 신호만 보내요. 내용은 서버에 물어서 가져와 알림으로 띄워요. */
self.addEventListener('push', e => e.waitUntil(onPush(e)));

async function onPush(e) {
  let items = [];
  try { const d = e.data && e.data.json(); if (d && d.title) items = [d]; } catch (err) { /* 빈 신호 */ }
  if (!items.length && typeof BOGYEOL_API === 'string' && BOGYEOL_API) {
    try {
      const sub = await self.registration.pushManager.getSubscription();
      const r = await fetch(BOGYEOL_API, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'inbox', endpoint: sub ? sub.endpoint : '' })
      });
      const j = await r.json();
      if (j && Array.isArray(j.items)) items = j.items;
    } catch (err) { /* 소식을 못 가져오면 아래에서 기본 알림을 띄워요 */ }
  }
  const opts = it => ({ body: String(it.body || ''), tag: String(it.tag || 'bogyeol'), renotify: true, icon: 'icon-192.png', badge: 'badge-96.png', data: { url: './' } });
  if (items.length) {
    await Promise.all(items.slice(-5).map(it => self.registration.showNotification(String(it.title || '보결 신청'), opts(it))));
  } else {
    // 소식을 이미 다른 신호에서 가져갔으면 마지막 알림을 다시 띄워요 (같은 알림이 겹치지 않아요)
    const shown = await self.registration.getNotifications();
    const last = shown[shown.length - 1];
    if (last) await self.registration.showNotification(last.title, opts({ body: last.body, tag: last.tag }));
    else await self.registration.showNotification('보결 신청', opts({ body: '새 소식이 있어요. 눌러서 확인해 주세요.' }));
  }
  for (const c of await self.clients.matchAll({ type: 'window' })) c.postMessage('refresh');
}

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil((async () => {
    const cs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of cs) { c.postMessage('refresh'); if ('focus' in c) return c.focus(); }
    return self.clients.openWindow('./');
  })());
});
