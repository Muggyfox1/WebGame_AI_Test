const CACHE_NAME = 'emberfall-static-v1';
const ASSETS = [
  './',
  './index.html',
  './style.css',
  './manifest.webmanifest',
  './ReadMe.md',
  './engine/index.html',
  './engine/app.js',
  './engine/style.css',
  './engine/engine.js',
  './engine/interactions.js',
  './engine/mapProgression.js',
  './engine/saveState.js',
  './engine/platform/touchInput.js',
  './engine/platform/fullscreen.js',
  './engine/rendering/canvasViewport.js',
  './engine/rendering/runtimeRenderer.js',
  './engine/controllers/keyboardTopDownController.js',
  './engine/controllers/platformerController.js',
  './editor/index.html',
  './editor/app.js',
  './editor/editor.js',
  './editor/canvasRenderer.js',
  './editor/objectProperties.js',
  './editor/style.css',
  './editor/toolConfig.js',
  './editor/worldGraph.js',
  './editor/worldGraphRenderer.js',
  './shared/gamepadInput.js',
  './shared/keyBindings.js',
  './shared/levelSchema.js',
  './shared/projectSchema.js',
  './shared/sampleGameData.js',
  './shared/utilities.js',
  './pwa/icon.svg',
  './pwa/icon-maskable.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
    ))
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request).then((cached) => cached || fetch(event.request).then((response) => {
      if (new URL(event.request.url).origin !== self.location.origin) return response;
      const copy = response.clone();
      caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
      return response;
    }).catch(() => {
      if (event.request.mode === 'navigate') return caches.match('./index.html');
      return Response.error();
    }))
  );
});
