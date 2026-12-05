import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";

const WORKER_FILE = "sw.js";

/** Writes a service worker that precaches every built file, versioned by a hash of their contents. */
export function writeServiceWorker(outputDirectory) {
  const files = readdirSync(outputDirectory, {
    recursive: true,
    withFileTypes: true,
  })
    .filter((entry) => entry.isFile())
    .map((entry) =>
      relative(outputDirectory, join(entry.parentPath, entry.name))
        .split(sep)
        .join("/"),
    )
    .filter((file) => file !== WORKER_FILE && !file.endsWith(".map"))
    .sort();

  const hash = createHash("sha256");
  for (const file of files)
    hash.update(file).update(readFileSync(join(outputDirectory, file)));
  const version = hash.digest("hex").slice(0, 12);
  const urls = ["./", ...files.map((file) => `./${file}`)];

  writeFileSync(
    join(outputDirectory, WORKER_FILE),
    `const CACHE_PREFIX = "bld-trainer-";
const CACHE_NAME = CACHE_PREFIX + "${version}";
const PRECACHE_URLS = ${JSON.stringify(urls)};

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS.map((url) => new Request(url, { cache: "reload" })))),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => n.startsWith(CACHE_PREFIX) && n !== CACHE_NAME).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "skip-waiting") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(request, { ignoreVary: true });
      if (cached) return cached;
      if (request.mode === "navigate") return (await cache.match("./index.html")) ?? fetch(request);
      return fetch(request);
    }),
  );
});
`,
  );
}

export function serviceWorkerPlugin() {
  let outputDirectory = "dist";
  return {
    name: "bld-trainer-service-worker",
    apply: "build",
    configResolved(config) {
      outputDirectory = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      writeServiceWorker(outputDirectory);
    },
  };
}
