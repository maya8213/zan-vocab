/* 赞赞背单词 PWA Service Worker（瘦身网站版）
 * 策略：安装时预缓存应用外壳（轻量 index.html ~1MB + 图标 + manifest）；
 * 同源 GET 采用 stale-while-revalidate。audio/*.json 音频分包不预缓存，
 * 首次用到某册发音时由页面 fetch、再由本 SW 运行时缓存，之后离线可播已听过的册。
 * 更新：修改 APP_VERSION（构建脚本会自动注入构建号），新 SW 进入 waiting，页面提示刷新。
 */
var APP_VERSION = 'vocab-all-pwa-v20261227052535';
var SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(APP_VERSION).then(function (cache) {
      // 逐个缓存，任一文件缺失也不致整体失败
      return Promise.all(SHELL.map(function (url) {
        return cache.add(url).catch(function () {});
      }));
    }).then(function () {
      // 不在安装后立即 skipWaiting：新版本先进入 waiting，
      // 等页面提示、用户点“立即更新”后通过 SKIP_WAITING 消息触发，避免答题中被强制刷新。
      return null;
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        if (key !== APP_VERSION) { return caches.delete(key); }
        return null;
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('message', function (event) {
  if (event.data && event.data.type === 'SKIP_WAITING') { self.skipWaiting(); }
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // 只处理同源，绝不拦截第三方

  // 导航请求：网络优先，失败回退缓存的 index.html（保证离线可打开）
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).then(function (res) {
        var copy = res.clone();
        caches.open(APP_VERSION).then(function (c) { c.put('./index.html', copy); });
        return res;
      }).catch(function () {
        return caches.match(req).then(function (hit) {
          return hit || caches.match('./index.html');
        });
      })
    );
    return;
  }

  // 其它同源静态资源：缓存优先，命中后后台更新
  event.respondWith(
    caches.match(req).then(function (hit) {
      var fetchPromise = fetch(req).then(function (res) {
        if (res && res.status === 200) {
          var copy = res.clone();
          caches.open(APP_VERSION).then(function (c) { c.put(req, copy); });
        }
        return res;
      }).catch(function () { return hit; });
      return hit || fetchPromise;
    })
  );
});
