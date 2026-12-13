const CACHE_PREFIX = "song-ngu:" + self.registration.scope + ":";
const CACHE_NAME = CACHE_PREFIX + "2.1.0";
const FILES = [
  "./index.html", "./app.css", "./app.js", "./storage.js", "./offline.js", "./speech.js",
  "./manifest.json", "./roadmap.json", "./icon-192.png", "./icon-512.png",
  "./hangul.js", "./hangul.json", "./review.js", "./plan.js",
  "./widget-guide.html", "./SongNgu-Widget.js", "./topik.js",
  "./topik-sample.json", "./topik-template.json", "./sejong-1a-ch1.json", "./sejong-1a-ch2.json",
  "./sejong-1a-ch3.json", "./sejong-books.json",
  "./sejong-1b.json", "./sejong-2a.json", "./sejong-2b.json", "./sejong-3a.json", "./sejong-3b.json",
  "./topik-level3.json", "./topik-writing.json"
];
const URLS = new Set(FILES.map(path => new URL(path, self.registration.scope).href));

self.addEventListener("install", event => {
  // Giữ bản đang dùng nếu một tệp của bản mới chưa tải được.
  event.waitUntil(caches.open(CACHE_NAME).then(cache =>
    cache.addAll(FILES.map(path => new Request(path, { cache: "reload" })))
  ));
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("message", event => {
  if (event.data?.type === "ACTIVATE") {
    event.waitUntil(self.skipWaiting());
  }
  if (event.data?.type === "CACHE_STATUS" && event.ports[0]) {
    event.waitUntil((async () => {
      let ready = false;
      try {
        const cache = await caches.open(CACHE_NAME);
        const files = await Promise.all(FILES.map(path => cache.match(path)));
        ready = files.every(Boolean);
      } finally {
        event.ports[0].postMessage({ ready });
      }
    })());
  }
});

self.addEventListener("fetch", event => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const root = new URL(self.registration.scope);
  const index = new URL("./index.html", root);
  const shell = request.mode === "navigate" && [root.pathname, index.pathname].includes(url.pathname);
  if (!shell && !URLS.has(url.href)) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(shell ? index.href : request);
    if (cached) return cached;
    const response = await fetch(request);
    // Khôi phục tệp còn thiếu nếu bộ nhớ và kết nối cho phép.
    if (response.ok) {
      try {
        await cache.put(shell ? index.href : request, response.clone());
      } catch {
        // Vẫn trả nội dung đã tải nếu trình duyệt từ chối ghi cache.
      }
    }
    return response;
  })());
});
