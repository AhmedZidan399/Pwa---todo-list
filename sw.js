const filesToCache = [
  "/index.html",
  "/CSS/main.css",
  "/JS/main.js",
  "/manifest_and_icons/icon192_maskable.png",
  "/manifest_and_icons/icon192_rounded.png",
  "/manifest.json",
];

const cacheDB = "Pages";

self.addEventListener("install", (event) => {
  console.log("installing service worker.....", event);
  // self.skipWaiting()
  event.waitUntil(
    caches.open(cacheDB).then((cache) => {
      return cache.addAll(filesToCache);
    })
  );
});

self.addEventListener("activate", (event) => {
  console.log("activating service worker", event);
});

console.log(this);

self.addEventListener("fetch", (event) => {
  console.log("Fetching request", event.request.url);
  event.respondWith(
    caches
      .match(event.request)
      .then((response) => {
        if (response) {
          console.log("found in cache", event.request.url);
          return response;
        }
        console.log("connect to server");
        return fetch(event.request);
      })
      .catch((err) => {
        console.log(err);
      })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(clients.openWindow("/index.html"));
});
