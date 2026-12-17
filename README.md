# Studio micro panthère

**Ouvrir le studio : https://r655rkz7bt-stack.github.io/studio-micro/**

**Voix clonée (ZONOS3-Mini sur Colab) : https://colab.research.google.com/github/r655rkz7bt-stack/studio-micro/blob/main/colab/voix-zonos.ipynb** : lance le carnet, clique le lien qu’il affiche, le studio s’ouvre branché sur la voix. L’extrait de la voix se choisit dans le studio (section 6).

Studio de micro-visualisations de manifestation (vidéos d'une minute pour TikTok et Instagram), publié par GitHub Pages.

1. **Copier le prompt** et le coller dans une IA (Claude, ChatGPT, Gemini).
2. Recoller sa réponse (le bloc JSON) dans le studio.
3. **Créer la vidéo** : la voix est générée sur l'appareil, puis le studio monte la panthère, les rayures, les sous-titres et la musique, et télécharge le MP4.

Les musiques de fond vont dans `musiques/`. L'historique des vidéos fabriquées reste dans le navigateur (bouton Exporter pour le garder).

Le dossier `voix/` est la page « Lite » de ZONOS3-Mini (Zyphra), préparée par `tiktok/studio-micro/voix-zonos/prep.sh` : elle tourne dans le navigateur (WebGPU) et charge le modèle depuis Hugging Face (environ 0,9 Go au premier usage, puis 2,8 Go de plus pour cloner un extrait). Ne cloner qu'une voix dont on a l'accord de la personne.

Ce dossier est construit depuis le dépôt du projet (`tiktok/studio-micro/build.py`) : le modifier là-bas, puis republier.

## Licences

- Voix : modèle Sopro v2 Turbo (`samuel-vitorino/sopro-v2-turbo-onnx`) et librairie `@soprotts/onnx-web`, Apache-2.0 (`sopro/LICENSE-2.0.txt`). Moteur ONNX Runtime Web, MIT.
- `vendor/mp4-muxer.js` : MIT (`vendor/mp4-muxer-LICENSE`).
- `voix/` : page et moteur web ZONOS3-Mini de Zyphra, MIT (`voix/LICENSE-zyphra.txt`). Poids du modèle chargés depuis `Zyphra/ZONOS3-Mini` sur Hugging Face, Apache-2.0.
- `colab/voix-zonos.ipynb` et `.github/workflows/zonos-cuda.yml` : serveur ggml de ZONOS3-Mini (Zyphra/zonos3-mini, MIT), compilé pour les GPU de Colab ; tunnel Cloudflare (`cloudflared`, Apache-2.0).
