/* GitHub Pages n'envoie pas les en-têtes qui « isolent » la page (COOP/COEP). Sans eux, la voix tourne sur un seul cœur.
   Ce fichier sert deux fois :
   - dans la page, il installe ce même fichier comme service worker, puis recharge la page une fois ;
   - comme service worker, il ajoute ces en-têtes aux fichiers du site, et garde en cache le modèle de la voix (230 Mo),
     téléchargé une seule fois par appareil. */
if (typeof window === "undefined") {
  const CACHE = "voix-nuit-sopro-1";   // à changer quand le modèle change
  self.addEventListener("install", () => self.skipWaiting());
  self.addEventListener("activate", e => e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })()));
  self.addEventListener("fetch", e => {
    const r = e.request, u = new URL(r.url);
    if (u.origin !== self.location.origin || r.method !== "GET") return;   // polices et API GitHub : passent en CORS, sans aide
    e.respondWith((async () => {
      const lourd = /\/(sopro|sopro-model|model)\//.test(u.pathname);
      let res = lourd ? await caches.match(r) : null;
      if (!res) {
        // GitHub Pages fait garder les pages 10 min par le navigateur : on redemande toujours (léger, grâce à l'ETag), sauf le modèle
        res = lourd ? await fetch(r) : await fetch(r, { cache: "no-cache" });
        if (lourd && res.status === 200) { const c = await caches.open(CACHE); await c.put(r, res.clone()); }
      }
      if (!res.status) return res;
      const h = new Headers(res.headers);
      h.set("Cross-Origin-Embedder-Policy", "require-corp");
      h.set("Cross-Origin-Opener-Policy", "same-origin");
      h.set("Cross-Origin-Resource-Policy", "cross-origin");
      return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
    })());
  });
} else (() => {
  if (!window.isSecureContext || !navigator.serviceWorker) return;
  const K = "coi-recharge", recharge = () => { if (sessionStorage.getItem(K)) return; sessionStorage.setItem(K, "1"); location.reload(); };
  navigator.serviceWorker.register(document.currentScript.src).then(reg => {
    if (window.crossOriginIsolated) return;
    if (reg.active && !navigator.serviceWorker.controller) return recharge();   // installé, mais pas encore aux commandes
    navigator.serviceWorker.addEventListener("controllerchange", recharge);
  }).catch(e => console.warn("service worker :", e));
})();
