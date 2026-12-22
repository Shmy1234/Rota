const shell = __SHELL__;
const prefix = "rota-shell-";
const version = prefix + "__VERSION__";

self.addEventListener("install", (event) => {
  const requests = Object.entries(shell).map(([path, integrity]) =>
    new Request(path, { credentials: "omit", cache: "no-store", redirect: "error", integrity }),
  );
  event.waitUntil(caches.open(version).then((cache) => cache.addAll(requests)));
});

async function activate() {
  const stale = (await caches.keys()).filter((name) => name.startsWith(prefix) && name !== version);
  await Promise.all(stale.map((name) => caches.delete(name)));
  await self.clients.claim();
}

self.addEventListener("activate", (event) => event.waitUntil(activate()));

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || request.headers.has("authorization")) return;
  if (url.origin !== self.location.origin || url.search) return;
  const path = url.pathname === "/" ? "/index.html" : url.pathname;
  if (!Object.hasOwn(shell, path)) return;
  event.respondWith(caches.open(version).then(async (cache) => (await cache.match(path)) ?? fetch(request)));
});
