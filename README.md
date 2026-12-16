# Studio micro panthère

**Ouvrir le studio : https://r655rkz7bt-stack.github.io/studio-micro/**

Studio de micro-visualisations de manifestation (vidéos d'une minute pour TikTok et Instagram), publié par GitHub Pages.

1. **Copier le prompt** et le coller dans une IA (Claude, ChatGPT, Gemini).
2. Recoller sa réponse (le bloc JSON) dans le studio.
3. **Créer la vidéo** : la voix est générée sur l'appareil, puis le studio monte la panthère, les rayures, les sous-titres et la musique, et télécharge le MP4.

Les musiques de fond vont dans `musiques/`. L'historique des vidéos fabriquées reste dans le navigateur (bouton Exporter pour le garder).

Ce dossier est construit depuis le dépôt du projet (`tiktok/studio-micro/build.py`) : le modifier là-bas, puis republier.

## Licences

- Voix : modèle Sopro v2 Turbo (`samuel-vitorino/sopro-v2-turbo-onnx`) et librairie `@soprotts/onnx-web`, Apache-2.0 (`sopro/LICENSE-2.0.txt`). Moteur ONNX Runtime Web, MIT.
- `vendor/mp4-muxer.js` : MIT (`vendor/mp4-muxer-LICENSE`).
