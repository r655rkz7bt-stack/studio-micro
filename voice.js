/* Voix en direct, générée sur l'appareil, puis lecture par Web Audio. Deux moteurs :
   - Sopro (par défaut depuis le 2026-12-04, worker-sopro.js) : clone de la voix « Nuit » choisi par Etienne à l'écoute ;
     chaque ligne est générée d'un seul tenant, le modèle place lui-même ses pauses (0,56 s en moyenne, 0,59 s dans l'original)
     et garde sa mélodie (dite phrase par phrase, la voix baissait : 91 Hz et 4,5 à 6 demi-tons, contre 104 Hz et 7 demi-tons) ;
   - Pocket (« ?voix=pocket » dans l'adresse) : deux workers en chaîne (texte → latents → son). Comme la voix « expressive »
     choisie par Etienne, chaque ligne est coupée en morceaux aux « … », « . » et « ? », générés un par un, avec une pause
     entendue entre deux morceaux d'environ 0,7 s, comme dans l'original de la voix « Nuit » (0,62 à 0,84 s).
   Pour les deux :
   - un morceau n'est joué qu'une fois entièrement généré : jamais de coupure au milieu d'un mot ;
     si le téléphone est lent, c'est seulement le silence avant le morceau qui s'allonge ;
   - les repères calés sur la respiration (say avec at) sont toujours dits morceau par morceau ;
   - aucun ralentissement : le débit du modèle est déjà proche de l'original ; pour Pocket, égaliseur mesuré sur l'original (voir unlock). */
(function (root) {
  const SR = 24000, TEMPO = 0.8;  // débit choisi par Etienne le 2026-12-06 (artefact d'essai « Débit de la voix ») : 0,8 fois celui du modèle, même hauteur, ponctuation inchangée

  /* Silence après une consigne, d'après des méditations guidées réelles (UCLA Mindful, français et anglais) :
     la voix n'occupe que 31 à 40 % du temps ; après une consigne, silence médian d'environ 3 s, souvent 5 s, parfois 8 s.
     Plus long quand on invite à sentir ou à observer, plus court après une phrase simple. */
  const INVITE = /\b(sens|sentir|ressens|remarque|observe|laisse|relâche|détends|imagine|visualise|écoute|accueille|prends le temps|respire|dépose|pose|s'alourdi|s'adouci|se relâche|se détend)/i;
  function silenceAfter(text) {
    if (!text) return 0;
    const t = text.trim(), base = /\?$/.test(t) ? 4 : INVITE.test(t) ? 4.5 : 2.6;
    let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random();
    const z = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    return Math.min(9, Math.max(1.8, base * Math.exp(0.35 * z)));
  }
  function pieces(text) {
    const parts = text.replace(/\.\.\./g, "…").split(/(…|\.|\?)/), out = [];
    for (let i = 0; i < parts.length; i += 2) {
      const seg = parts[i].replace(/^[\s,]+|[\s,]+$/g, ""); if (!seg) continue;
      const sep = parts[i + 1] || ".";
      out.push({ text: seg[0].toUpperCase() + seg.slice(1) + (sep === "?" ? "?" : "."), after: (sep === "…" ? 0.68 : 0.72) + (Math.random() - .5) * .2, susp: sep === "…" });  // pauses entendues de l'original : 0,62 à 0,84 s
    }
    return out;
  }
  // hors rythme : un bout court (moins de 4 mots) autour d'un « … » reste collé à son voisin ;
  // dits séparément, « Tes épaules. » puis « Se déposent. » prenaient chacun une intonation de fin de phrase
  function joined(text) {
    const ps = pieces(text), out = [], w = p => p.text.split(" ").length;
    for (const p of ps) { const q = out[out.length - 1];
      if (q && q.susp && (w(q) < 4 || w(p) < 4)) { q.text = q.text.replace(/\.$/, "…") + " " + p.text[0].toLowerCase() + p.text.slice(1); q.after = p.after; q.susp = p.susp; }
      else out.push({ ...p }); }
    return out;
  }
  // retire le silence du début et de la fin (comme pour les essais de voix)
  /* Découpe et niveau d'un morceau :
     - début : on garde l'inspiration entière (seuil très bas), avec un fondu de 40 ms ;
     - fin : on coupe 200 ms après le dernier son, même très faible, avec un fondu de 120 ms. Le modèle reprenait
       souvent son souffle après la dernière syllabe et s'arrêtait au milieu : ce souffle coupé est retiré ;
     - niveau : parole ramenée à -20 dB, crête limitée à 0,7 (la voix saturait). */
  function trim(a, sr) {
    const SR = sr || 24000;   // le studio micro passe 44100 (voix ZONOS sans perte d'aigus)
    const h = Math.round(.02 * SR), n = Math.floor(a.length / h), e = new Float32Array(n);
    for (let k = 0; k < n; k++) { let s2 = 0; for (let i = k * h; i < (k + 1) * h; i++) s2 += a[i] * a[i]; e[k] = Math.sqrt(s2 / h); }
    const ref = Float32Array.from(e).sort()[Math.floor(n * .95)] || 0; if (!ref) return a;
    let first = 0; while (first < n && e[first] < ref * .003) first++;
    let last = n - 1; while (last > first && e[last] < ref * .03) last--;  // seuil bas : la fin douce des mots reste entière
    const s0 = Math.max(0, (first - 1) * h), s1 = Math.min(a.length, (last + 1) * h + Math.round(.2 * SR));
    // voix qui s'arrête sur la fin d'un mot (fichier sans silence après) : on garde tout le mot, fondu très court, et un peu de silence après
    const chaud = a.length - (last + 1) * h < Math.round(.2 * SR), b = new Float32Array(s1 - s0 + (chaud ? Math.round(.25 * SR) : 0)); b.set(a.subarray(s0, s1));
    // parties calmes (inspiration au début, fin douce) : elles comptent dans la pause entre deux morceaux
    let on = first; while (on < last && e[on] < ref * .1) on++;
    let off = last; while (off > on && e[off] < ref * .1) off--;
    b.lead = Math.max(0, on * h - s0) / SR; b.tail = Math.max(0, s1 - (off + 1) * h) / SR;
    let sp = 0, cnt = 0; for (let k = first; k <= last; k++) if (e[k] > ref * .1) { sp += e[k] * e[k]; cnt++; }
    let g = .1 / Math.sqrt(sp / Math.max(1, cnt)), pk = 0; for (const v of b) pk = Math.max(pk, Math.abs(v)); g = Math.min(g, .7 / Math.max(pk, 1e-6));
    const fi = Math.round((e[first] > ref * .1 ? .008 : .04) * SR), fo = Math.round((chaud ? .02 : .12) * SR);  // morceau qui commence direct sur un mot : fondu court, pour garder l'attaque
    const fin = s1 - s0; for (let i = 0; i < fin; i++) b[i] *= g * Math.min(1, i / fi, (fin - 1 - i) / fo);
    return b;
  }
  /* Fins de phrase (Sopro). Sopro finissait ses phrases sans redescendre : à la fin d'une réplique, la voix restait à mi-hauteur
     ou remontait, d'où l'impression d'une phrase pas finie (2026-12-04, 17 fins mesurées : 6 descendent, 3 plates, 8 remontent ;
     fins de réplique : 2,4 demi-tons de chute en moyenne, contre 5,5 pour l'original de la voix « Nuit »). Ni une autre empreinte
     (même tirée de phrases qui finissent toutes bas), ni la génération phrase par phrase, ni une température plus basse n'y
     changeaient rien : c'est une habitude du modèle en français. On abaisse donc la dernière syllabe de chaque phrase finie par
     « . » ou « ! » : sur les 350 dernières ms de voix, la hauteur glisse jusqu'à 4,5 demi-tons sous la médiane de la ligne
     (TD-PSOLA : la hauteur change, pas le timbre ni la durée). On ne fait que baisser, de 8 demi-tons au plus : une fin qui descend
     déjà ne bouge pas, et « … », « ? », « , » non plus. Mesure sur les mêmes lignes : fins de réplique 5,1 demi-tons de chute en
     moyenne. Les arrêts de la voix sont rattachés à la ponctuation du texte par leur position (lettres avant le signe, temps de
     parole avant l'arrêt). Test : outils/test_fins.js. */
  function periode(x, n) {  // période locale (échantillons, 60 à 300 Hz), 0 si non voisé
    const L = 480, a = n - L / 2, lo = 80, hi = 400;
    if (a < 0 || a + L + hi > x.length) return 0;
    let e0 = 0; for (let i = 0; i < L; i++) e0 += x[a + i] * x[a + i];
    if (e0 < 1e-6) return 0;
    const r = new Float32Array(hi + 2); let best = 0;
    for (let l = lo; l <= hi; l++) { let c = 0, e1 = 0; for (let i = 0; i < L; i++) { const y = x[a + i + l]; c += x[a + i] * y; e1 += y * y; } r[l] = c / Math.sqrt(e0 * e1 + 1e-12); if (r[l] > best) best = r[l]; }
    if (best < .6) return 0;
    for (let l = lo + 1; l < hi; l++) if (r[l] >= .85 * best && r[l] >= r[l - 1] && r[l] >= r[l + 1]) return l;  // la plus petite : pas d'octave en dessous
    return 0;
  }
  function baisse(x, v1, med, prof = 4.5) {  // v1 : fin de la voix (échantillon) ; med : hauteur médiane de la ligne (Hz) ; prof : demi-tons sous la médiane
    const W = Math.round(.35 * SR), step = 240; let w0 = v1 - W; if (w0 < 1200) return;
    const P = []; for (let n = w0; n <= v1; n += step) P.push(periode(x, n));
    const k0 = P.findIndex(T => T > 0); let k1 = P.length - 1; while (k1 >= 0 && !P[k1]) k1--; if (k0 < 0 || k1 - k0 < 4) return;
    const Tat = n => P[Math.min(P.length - 1, Math.max(0, Math.round((n - w0) / step)))];
    // trajectoire voulue : de la hauteur du début de la fenêtre jusqu'à prof demi-tons sous la médiane (4,5 ; au moins 3 sous le début ; « … » : 3 et 1,5),
    // atteinte à la dernière période voisée ; on ne fait que baisser, de 8 demi-tons au plus
    const a = w0 + k0 * step, b = w0 + k1 * step, p0 = SR / P[k0], pT = Math.min(p0 * Math.pow(2, -Math.min(3, prof - 1.5) / 12), med * Math.pow(2, -prof / 12)), low = Math.pow(2, -8 / 12);
    const ratio = n => {
      const T = Tat(n); if (!T) return 1;
      const u = Math.min(1, Math.max(0, (n - a) / (b - a))), s = .5 - .5 * Math.cos(Math.PI * u);
      return Math.max(low, Math.min(1, p0 * Math.pow(pT / p0, s) * T / SR));
    };
    let need = false; for (let n = w0; n <= v1; n += step) if (ratio(n) < .985) need = true;
    if (!need) return;
    // marques d'analyse : un sommet du signal par période (pas fixe de 10 ms là où ce n'est pas voisé)
    const M = []; let m = w0;
    for (let i = w0, T = Tat(w0) || step; i < w0 + T; i++) if (x[i] > x[m]) m = i;
    while (m < v1 + 2 * step && m < x.length - 2 * step) {
      M.push(m); const T = Tat(m);
      if (!T) { m += step; continue; }
      let b = m + Math.round(.8 * T); for (let i = b, e = m + Math.round(1.2 * T); i <= e; i++) if (x[i] > x[b]) b = i;
      m = b;
    }
    if (M.length < 3) return;
    // synthèse : grains de deux périodes, replacés plus espacés là où la hauteur doit baisser ; la durée ne change pas
    const s0 = M[0], s1 = M[M.length - 1], pad = 2 * step, y = new Float32Array(s1 - s0 + 2 * pad), w = new Float32Array(y.length);
    for (let t = s0, k = 0; t < s1;) {
      while (k + 1 < M.length && Math.abs(M[k + 1] - t) <= Math.abs(M[k] - t)) k++;
      const ma = M[k], T = Math.max(40, Math.round((M[Math.min(k + 1, M.length - 1)] - M[Math.max(k - 1, 0)]) / 2));
      for (let i = -T; i < T; i++) { const g = .5 + .5 * Math.cos(Math.PI * i / T), yi = t - s0 + pad + i, xi = ma + i; if (yi >= 0 && yi < y.length && xi >= 0 && xi < x.length) { y[yi] += x[xi] * g; w[yi] += g; } }
      t += Math.max(1, Math.round((Tat(t) || step) / ratio(t)));
    }
    for (let i = s0; i <= s1; i++) {  // fondu de 10 ms aux deux bords
      const yi = i - s0 + pad, g = Math.min(1, (i - s0) / step, (s1 - i) / step); if (w[yi] > .2) x[i] = x[i] * (1 - g) + g * y[yi] / w[yi];
    }
  }
  function fins(a, text) {
    const h = 240, n = Math.floor(a.length / h); if (n < 30) return a;
    const e = new Float32Array(n); for (let k = 0; k < n; k++) { let s = 0; for (let i = k * h; i < (k + 1) * h; i++) s += a[i] * a[i]; e[k] = Math.sqrt(s / h); }
    const thr = (Float32Array.from(e).sort()[Math.floor(n * .95)] || 0) * .03; if (!thr) return a;
    const cum = [0]; for (let k = 0; k < n; k++) cum.push(cum[k] + (e[k] > thr ? 1 : 0));
    const stops = [];  // fin de voix suivie d'au moins 250 ms de silence, ou fin de la ligne
    for (let k = 1; k <= n; k++) if (e[k - 1] > thr && (k === n || e[k] <= thr)) { let j = k; while (j < n && e[j] <= thr) j++; if (j - k >= 25 || j === n) stops.push(k); }
    const marks = []; let lt = 0;
    for (const ch of text.replace(/\.{3}/g, "…")) { if (/[\p{L}\p{N}]/u.test(ch)) lt++; else if (/[.!?…,;:]/.test(ch)) marks.push({ p: ch, at: lt }); }
    if (!marks.length || !lt || !cum[n]) return a;
    const F = []; for (let k = 0; k < n; k += 4) if (e[k] > thr) { const T = periode(a, k * h); if (T) F.push(SR / T); }
    if (F.length < 10) return a;
    F.sort((u, v) => u - v); const med = F[F.length >> 1];
    let j0 = 0;
    for (const k of stops) {
      const f = cum[k] / cum[n]; let bj = -1, bd = .1;  // au-delà de 10 % d'écart, arrêt non rattaché : on n'y touche pas
      for (let j = j0; j < marks.length; j++) { const d = Math.abs(marks[j].at / lt - f); if (d < bd) { bd = d; bj = j; } }
      if (bj < 0) continue; j0 = bj + 1;
      if (/[.!]/.test(marks[bj].p)) baisse(a, k * h, med); else if (marks[bj].p === "…") baisse(a, k * h, med, 3);  // « … » descend aussi, un peu moins : une fin qui reste en l'air stresse (retour d'Etienne, 2026-12-05)
    }
    return a;
  }

  // ralentit sans changer la hauteur (WSOLA)
  function stretch(x0, rate) {
    const x = new Float32Array(x0.length + 1440); x.set(x0);
    const N = 960, Hs = 480, Ha = Hs * rate, tol = 240, win = new Float32Array(N);
    for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N);
    const frames = Math.max(1, Math.floor((x.length - N - tol) / Ha)), y = new Float32Array(frames * Hs + N), at = p => (p >= 0 && p < x.length ? x[p] : 0);
    let prev = 0;
    for (let k = 0; k < frames; k++) {
      const ideal = Math.round(k * Ha); let best = ideal;
      if (k > 0) { const nat = prev + Hs; let bc = -Infinity;
        for (let d = -tol; d <= tol; d += 2) { const p = ideal + d; if (p < 0) continue; let c = 0; for (let i = 0; i < N; i += 4) c += at(nat + i) * at(p + i); if (c > bc) { bc = c; best = p; } } }
      for (let i = 0; i < N; i++) y[k * Hs + i] += at(best + i) * win[i];
      prev = best;
    }
    return y;
  }


  /* Prononciation : le texte affiché ne change pas, seul celui envoyé à la voix est réécrit.
     Erreurs repérées en faisant écouter toutes les phrases du guide à deux reconnaisseurs de phonèmes. */
  // nombres en toutes lettres (0 à 9999), orthographe traditionnelle avec traits d'union
  function enLettres(n, fem) {
    const U = ["zéro", fem ? "une" : "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix", "onze", "douze", "treize", "quatorze", "quinze", "seize"];
    const D = ["", "", "vingt", "trente", "quarante", "cinquante", "soixante"];
    const moins100 = n => {
      if (n <= 16) return U[n];
      if (n < 20) return "dix-" + U[n - 10];
      const d = Math.floor(n / 10), u = n % 10;
      if (d === 7 || d === 9) { const base = d === 7 ? "soixante" : "quatre-vingt"; const r = n - (d === 7 ? 60 : 80); return base + (r === 11 && d === 7 ? "-et-onze" : "-" + moins100(r)); }
      if (d === 8) return u ? "quatre-vingt-" + U[u] : "quatre-vingts";
      return D[d] + (u === 0 ? "" : u === 1 ? "-et-" + U[1] : "-" + U[u]);
    };
    if (n < 100) return moins100(n);
    if (n < 1000) { const c = Math.floor(n / 100), r = n % 100; return (c > 1 ? U[c] + "-cent" + (r ? "" : "s") : "cent") + (r ? "-" + moins100(r) : ""); }
    const m = Math.floor(n / 1000), r = n % 1000; return (m > 1 ? enLettres(m) + "-mille" : "mille") + (r ? "-" + enLettres(r, fem) : "");
  }

  const FEM = /^(minutes?|secondes?|respirations?|inspirations?|expirations?|fois|heures?|grandes?)$/i;
  // « sens » verbe (« Sens ton ventre ») était dit comme le nom « le sens », avec le s final
  const NOM_SENS = /^(le|un|ce|du|bon|son|ton|mon|en|les|des|quel|même|tu|je|ressens)$/i;
  const MOTS = [
    [/\b([Ll])ourds?\b/g, "$1our"],                                   // « lourd » était dit « lourde »
    [/^(Bonjour|Bonsoir|Salut|Coucou)\s+(?=[A-ZÀ-Ý])/g, "$1, "],          // « Bonjour Etienne » : le prénom était parfois déformé, sans virgule
  ];
  function pourLaVoix(text) {
    let t = text.replace(/\b(\d+)\b(\s*)([\wÀ-ÿ]*)/g, (m, n, sp, next) => enLettres(+n, FEM.test(next)) + sp + next);
    t = t.replace(/(^|[^\wÀ-ÿ'-])((?:[\wÀ-ÿ']+\s+)?)(S|s)ens(?=[\s,.!?…-]|$)/g, (m, pre, prev, S) => {
      const pw = prev.trim().split("'").pop(); return NOM_SENS.test(pw) ? m : pre + prev + S + "ent"; });
    for (const [a, b] of MOTS) t = t.replace(a, b);
    return t;
  }

  function create({ base = "model/", onStatus, onLine, tempo = TEMPO, voice, pitch = 1, engine = /[?&]voix=pocket\b/.test(root.location.search) ? "pocket" : "sopro" } = {}) {  // tempo : la visualisation du soir parle un peu plus lentement ; voice : état de voix (PTVB pour Pocket, empreinte JSON pour Sopro) ; pitch : hauteur (1,09 = +9 %) ; engine : "sopro" ou "pocket"
    const sopro = engine === "sopro"; voice = voice || (sopro ? "voix-nuit-sopro.json" : "voix-nuit-v1.bin");
    let lastDone = 0;
    // Pocket : deux moteurs, un ou deux cœurs chacun ; Sopro : un seul moteur, la moitié des cœurs (4 au plus), comme sa librairie sur téléphone
    const cores = navigator.hardwareConcurrency || 2, threads = !root.crossOriginIsolated ? 1 : sopro ? Math.min(4, Math.ceil(cores / 2)) : Math.max(1, Math.min(2, Math.floor(cores / 2)));
    const lm = sopro ? new Worker("worker-sopro.js", { type: "module" }) : new Worker("worker-lm.js"), mi = sopro ? lm : new Worker("worker-mimi.js");
    const stopJob = id => { lm.postMessage({ type: "stop", id }); if (mi !== lm) mi.postMessage({ type: "stop", id }); };
    let ctx = null, out = null, playhead = 0, lastTail = 0, nextId = 1, readyN = 0, loaded = 0;
    const jobs = new Map(), lines = new Set(), stats = [], playing = new Set();
    const ready = new Promise((res, rej) => {
      const h = e => { const m = e.data; if (m.type === "ready" && ++readyN === (sopro ? 1 : 2)) res(); if (m.type === "error") { onStatus && onStatus("erreur : " + m.message); rej(new Error(m.message)); } if (m.type === "bytes") { loaded += m.n; onStatus && onStatus("téléchargement du modèle… " + Math.round(loaded / 1048576) + " Mo sur " + (sopro ? 228 : 140)); } };
      lm.addEventListener("message", h); if (mi !== lm) mi.addEventListener("message", h);
    });
    lm.postMessage({ type: "init", base, threads, voice }); if (mi !== lm) mi.postMessage({ type: "init", base, threads });
    lm.addEventListener("message", e => { const m = e.data; if (m.type === "start") { const j = jobs.get(m.id); if (j) j.genStart = performance.now(); } if (mi !== lm && (m.type === "start" || m.type === "latent" || m.type === "end")) mi.postMessage(m, m.latent ? [m.latent.buffer] : []); });
    mi.addEventListener("message", e => {
      const m = e.data, j = jobs.get(m.id); if (!j) return;
      if (m.type === "audio") j.chunks.push(m.audio);
      if (m.type === "end") { jobs.delete(m.id); finish(j); }
    });
    function finish(j) {
      const L = j.line, now = performance.now(); j.busy = (now - Math.max(j.sentAt, lastDone)) / 1000; lastDone = now;
      L.busy += j.busy; if (!L.genStart) L.genStart = j.genStart || j.sentAt;
      if (L.stopped || !ctx || !j.chunks.length) return next(L);  // ligne arrêtée, ou morceau sans son (arrêté ou en échec)
      const n = j.chunks.reduce((a, c) => a + c.length, 0), raw = new Float32Array(n); let o = 0; for (const c of j.chunks) { raw.set(c, o); o += c.length; }
      if (sopro) fins(raw, j.susp ? j.text.replace(/\.$/, "…") : j.text);  // fins de phrase ramenées vers le bas (un morceau coupé sur « … » un peu moins)
      const r = tempo / pitch, tr = trim(raw), a = Math.abs(r - 1) < .01 ? tr : stretch(tr, r), buf = ctx.createBuffer(1, a.length, SR), dur = a.length / SR / pitch; buf.copyToChannel(a, 0);  // pitch > 1 : lu plus vite, donc plus haut ; l'étirement garde le débit
      const sc = dur / Math.max(1e-3, tr.length / SR), lead = (tr.lead || 0) * sc, tail = (tr.tail || 0) * sc;
      // dans une ligne, la pause entendue (fin calme + silence + inspiration) vaut j.gap, comme dans l'original de la voix « Nuit »
      const t = ctx.currentTime, planned = playhead + (j.k > 0 && j.at == null ? Math.max(.05, j.gap - lastTail - lead) : j.gap); let startAt = Math.max(planned, t + .05);
      if (j.at != null) {
        // morceau calé sur le cycle de respiration : son créneau, ou le même créneau d'un cycle suivant
        // s'il n'est pas prêt à temps ou si la voix parle encore ; abandonné après 2 cycles de retard
        const free = Math.max(t + .03, playhead + .15);
        if (j.endBy) {  // amorce (« Encore une… ») : elle doit finir avant le créneau suivant, sinon on la saute
          startAt = Math.min(j.at, j.endBy - .1 - dur);
          if (L.dropped || startAt < free) return next(L);
        } else {
          startAt = j.at; if (free <= j.at + (j.k > 0 ? .9 : .35)) startAt = Math.max(j.at, free);  // léger retard plutôt qu'un cycle sauté
          else if (j.k > 0) { L.dropped = true; return next(L); }  // suite de phrase trop en retard : on la laisse tomber plutôt que de la dire un cycle plus tard
          while (startAt < free && startAt < j.at + 2.5 * j.period) startAt += j.period;
          if (L.dropped || startAt >= j.at + 2.5 * j.period || (j.until && startAt > j.until)) {
            if (!L.dropped) { L.dropped = true; for (const [id, o] of jobs) if (o.line === L) stopJob(id); }
            return next(L);
          }
        }
      }
      // silence en trop à l'intérieur d'une ligne : le morceau précédent était fini avant que celui-ci soit prêt
      if (j.k > 0 && startAt > planned + .02) L.gaps += startAt - planned;
      if (j.k === 0) L.first = (now - L.genStart) / 1000;
      if (root.__voixJournal) root.__voixJournal.push({ text: j.text, at: j.at, start: startAt, dur: dur, prete: t });  // journal pour les tests
      const src = ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = pitch; src.connect(out); src.start(startAt); playing.add(src); src.onended = () => playing.delete(src);
      playhead = startAt + dur; lastTail = tail; L.audio += dur; next(L);
    }
    function next(L) {
      L.left--; if (L.left > 0) return;
      lines.delete(L); const s = { text: L.text, audio: L.audio, busy: L.busy, first: L.first || 0, gaps: L.gaps }; stats.push(s); onLine && onLine(s); L.resolve(s);
    }
    return {
      ready, threads, stats,
      unlock() {
        if (!ctx) {
          ctx = new (root.AudioContext || root.webkitAudioContext)();
          // son : réglé pour ressembler à l'original de la voix « Nuit » (égaliseur mesuré, compresseur et marge)
          const f = (type, freq, gain, Q = .7) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = freq; b.gain.value = gain; b.Q.value = Q; return b; };
          const hp = f("highpass", 80, 0);
          // Pocket, mesuré sur la voix « Nuit » : 1 dB de trop vers 3 kHz, 3 à 4 dB d'air en moins au-dessus de 6,5 kHz.
          // Sopro : aucun égaliseur, les essais ne la rapprochaient pas de l'original (écart de timbre 2,3 dB, au mieux 2,1).
          const eq = sopro ? [] : [f("peaking", 3200, -1.3, .8), f("highshelf", 6500, 3)];
          const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -20; comp.knee.value = 12; comp.ratio.value = 3; comp.attack.value = .005; comp.release.value = .25;
          const master = ctx.createGain(); master.gain.value = .9;
          out = ctx.createGain(); out.gain.value = 1;
          // voix sèche, comme l'original (plus de réverbération)
          eq.reduce((a, b) => a.connect(b), out.connect(hp)).connect(comp); comp.connect(master); master.connect(ctx.destination);
          try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch (e) {}
        }
        ctx.resume(); return ctx;
      },
      get ctx() { return ctx; },
      // une ligne de guidage ; pauseBefore (s) : silence avant la ligne
      say(text, { pauseBefore = 0, temp = 1.0, at = null, period = 0, until = 0, endBy = null } = {}) {  // at : instant (horloge audio) de chaque morceau
        const t = pourLaVoix(text).trim(), ps = at ? pieces(t) : !sopro ? joined(t) : t ? [{ text: t, after: 0 }] : [];  // Sopro : toute la ligne d'un coup
        if (!ps.length) return Promise.resolve(null);
        if (ctx && playhead < ctx.currentTime) playhead = ctx.currentTime;
        return new Promise(resolve => {
          const L = { text, resolve, left: ps.length, audio: 0, busy: 0, gaps: 0, first: 0, stopped: false }; lines.add(L);
          ps.forEach((p, k) => { const id = nextId++; jobs.set(id, { line: L, k, gap: k === 0 ? pauseBefore : ps[k - 1].after, text: p.text, susp: p.susp, at: at ? at[k] : null, endBy: endBy ? endBy[k] : null, period, until, chunks: [], sentAt: performance.now() }); lm.postMessage({ type: "speak", id, text: p.text, temp }); });
        });
      },
      pendingCount() { return lines.size; },
      buffered() { return ctx ? Math.max(0, playhead - ctx.currentTime) : 0; },
      stop() { for (const L of lines) L.stopped = true; for (const id of jobs.keys()) stopJob(id); for (const src of playing) { try { src.stop(); } catch (e) {} } playing.clear(); playhead = ctx ? ctx.currentTime : 0; lastTail = 0; }
    };
  }
  root.NDJLive = { create, silenceAfter, pourLaVoix, _pieces: pieces, _joined: joined, _fins: fins, _trim: trim, _stretch: stretch };
})(window);
