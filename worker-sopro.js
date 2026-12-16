/* Voix Sopro v2 Turbo (Apache-2.0, 120 M de paramètres), générée sur l'appareil. Remplace les deux workers de Pocket
   (worker-lm.js + worker-mimi.js) avec le même protocole pour voice.js :
   init {base, voice, threads} → bytes…, ready ; speak {id, text} → start, audio…, end ; stop {id} ; error.
   Mode « flux » de la librairie : la voix de référence est traitée une seule fois (prepareStreaming), puis chaque ligne
   arrive par morceaux d'environ 0,5 s. Hors flux, elle était retraitée à chaque ligne : « Inspire. » prenait 3,7 s au lieu de 0,8 s.
   Réglages mesurés sur la voix « Nuit » (2026-12-04, voir README) : température 0,8 ; empreinte de 10 s de l'original
   (20 s épuisaient la mémoire du moteur iPhone) ; graine fixe, sans quoi l'état de la référence serait recalculé à chaque ligne
   (une même phrase redonne donc le même son).
   Moteur et modèle : python3 outils/prep_sopro.py ; empreinte de la voix : node outils/ref_sopro.js. */
const realFetch = self.fetch.bind(self);
let report = null;  // compte les octets téléchargés, jusqu'à « ready »

// Le modèle est servi en morceaux de 8 Mo, comme celui de Pocket (le cache de Safari garde mal les très gros fichiers) :
// on les recolle ici en un seul flux, la librairie ne voit qu'un fichier.
self.fetch = async (input, init) => {
  const url = new URL(typeof input === "string" ? input : input.url, self.location.href);
  if (url.origin !== self.location.origin || !url.pathname.endsWith(".bin")) return realFetch(input, init);
  const m = await realFetch(url.pathname + ".parts.json");
  if (!m.ok) return realFetch(input, init);
  const meta = await m.json(); let i = 0;
  const body = new ReadableStream({ async pull(c) {
    if (i === meta.parts.length) return c.close();
    const r = await realFetch(new URL(meta.parts[i++], url));
    if (!r.ok) return c.error(new Error("morceau du modèle manquant : " + r.url));
    const b = new Uint8Array(await r.arrayBuffer()); if (report) report(b.length); c.enqueue(b);
  } });
  return new Response(body, { headers: { "content-length": String(meta.size) } });
};

const OPTIONS = { language: "fr", temperature: 0.8, seed: 1 };
let tts = null, voix = null, ready = null, busy = false;
const queue = [], stopped = new Set();
const b64 = (s, T) => new T(Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer);

async function init({ base, voice, threads }) {
  report = n => postMessage({ type: "bytes", n });
  const { SoproTTS } = await import("./sopro/src/index.js");
  tts = await SoproTTS.create({ modelBaseUrl: new URL("sopro-model", self.location.href).href, backend: "wasm", threads });
  const j = await (await realFetch(new URL(base + voice, self.location.href))).json();
  voix = { key: j.key, levelDb: j.levelDb, melFrames: j.melFrames, condVec: b64(j.condVec, Float32Array), semanticTokens: b64(j.semanticTokens, Uint32Array), mel: b64(j.mel, Float32Array) };
  await tts.prepareStreaming(voix, OPTIONS);  // traite la référence et charge tout le modèle avant de se dire prête
  report = null;
}

// une ligne à la fois ; une ligne arrêtée reçoit quand même « end » (sans son), comme avec Pocket, pour que voice.js la termine
async function pump() {
  if (busy) return; busy = true;
  await ready;
  while (queue.length) {
    const m = queue.shift();
    if (tts && voix && !stopped.has(m.id)) {
      postMessage({ type: "start", id: m.id });
      try {
        for await (const audio of tts.stream(m.text, voix, OPTIONS)) {
          if (stopped.has(m.id)) break;
          postMessage({ type: "audio", id: m.id, audio });
        }
      } catch (err) { postMessage({ type: "error", message: String(err && err.message || err) }); }
    }
    stopped.delete(m.id); postMessage({ type: "end", id: m.id });
  }
  busy = false;
}

self.onmessage = e => {
  const m = e.data;
  if (m.type === "init") ready = init(m).then(() => postMessage({ type: "ready" }), err => postMessage({ type: "error", message: String(err && err.message || err) }));
  if (m.type === "speak") { queue.push(m); pump(); }
  if (m.type === "stop") stopped.add(m.id);
};
