# Studio micro panthère

**Ouvrir le studio : https://r655rkz7bt-stack.github.io/studio-micro/**

**Voix clonée (Qwen3-TTS sur Colab) : https://colab.research.google.com/github/r655rkz7bt-stack/studio-micro/blob/main/colab/voix-qwen.ipynb** : lance le carnet, clique le lien qu’il affiche, le studio s’ouvre branché sur la voix. L’extrait de la voix se choisit dans le studio (section 1).

Studio de micro-visualisations de manifestation (vidéos d'une minute pour TikTok et Instagram), publié par GitHub Pages.

1. **Copier le prompt** et le coller dans une IA (Claude, ChatGPT, Gemini).
2. Recoller sa réponse (le bloc JSON) dans le studio.
3. **Créer la vidéo** : la voix clonée est générée par le serveur Colab, puis le studio monte la panthère, les rayures, les sous-titres et la musique, et télécharge le MP4.

Les musiques de fond vont dans `musiques/`. L'historique des vidéos fabriquées reste dans le navigateur (bouton Exporter pour le garder).

Ce dossier est construit depuis le dépôt du projet (`tiktok/studio-micro/build.py`) : le modifier là-bas, puis republier.

## Licences

- `vendor/mp4-muxer.js` : MIT (`vendor/mp4-muxer-LICENSE`).
- `colab/voix-qwen.ipynb` et `colab/serveur_qwen.py` : Qwen3-TTS de Qwen (`qwen-tts`, Apache-2.0), modèle `Qwen/Qwen3-TTS-12Hz-0.6B-Base` chargé depuis Hugging Face (Apache-2.0) ; tunnel Cloudflare (`cloudflared`, Apache-2.0). Ne cloner qu'une voix dont on a l'accord de la personne.
