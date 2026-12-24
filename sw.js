// Service Worker: legt alle App-Dateien im Gerät ab, damit die App ohne Internet startet.
// Er lädt nur die eigenen App-Dateien und sendet keine Daten.
const CACHE = "dienstplan-v1.5.6";
const FILES = [
    "./",
    "./css/app.css",
    "./icons/icon-180.png",
    "./icons/icon-192.png",
    "./icons/icon-512.png",
    "./index.html",
    "./js/app.js",
    "./js/gehalt-ui.js",
    "./js/gehalt.js",
    "./js/tarif.js",
    "./js/parser.js",
    "./lib/LICENSE-pdfjs.txt",
    "./lib/pdf.min.mjs",
    "./lib/pdf.worker.min.mjs",
    "./lib/standard_fonts/FoxitDingbats.pfb",
    "./lib/standard_fonts/FoxitFixed.pfb",
    "./lib/standard_fonts/FoxitFixedBold.pfb",
    "./lib/standard_fonts/FoxitFixedBoldItalic.pfb",
    "./lib/standard_fonts/FoxitFixedItalic.pfb",
    "./lib/standard_fonts/FoxitSerif.pfb",
    "./lib/standard_fonts/FoxitSerifBold.pfb",
    "./lib/standard_fonts/FoxitSerifBoldItalic.pfb",
    "./lib/standard_fonts/FoxitSerifItalic.pfb",
    "./lib/standard_fonts/FoxitSymbol.pfb",
    "./lib/standard_fonts/LICENSE_FOXIT",
    "./lib/standard_fonts/LICENSE_LIBERATION",
    "./lib/standard_fonts/LiberationSans-Bold.ttf",
    "./lib/standard_fonts/LiberationSans-BoldItalic.ttf",
    "./lib/standard_fonts/LiberationSans-Italic.ttf",
    "./lib/standard_fonts/LiberationSans-Regular.ttf",
    "./manifest.webmanifest",
];
self.addEventListener("install", (e) => {
  // cache: "reload" umgeht den Browser-Zwischenspeicher, damit wirklich die neuen Dateien geladen werden
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request).catch(() =>
    e.request.mode === "navigate" ? caches.match("./index.html") : Response.error())));
});
