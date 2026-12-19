"""Serveur de voix clonée Qwen3-TTS (Qwen, Apache-2.0) pour le studio micro.

Il répond comme l'ancien serveur ZONOS, pour que le studio n'ait presque rien à changer :
  GET  /v2/capabilities  -> {"ok": true}
  POST /v2/speakers      {"speaker_audio_base64": <wav>}            -> {"id": "..."}
  POST /v2/generate      {"text", "speaker_embedding_id", "seed"}  -> audio/wav
Choix d'Etienne le 2026-12-19 : petit modèle 0.6B, timbre seul (x-vector, sans transcription de l'extrait).
Usage : python3 serveur_qwen.py [port]   (GPU si présent, sinon CPU, environ 2 fois la durée de l'audio)
"""
import base64, io, json, sys, uuid
from http.server import BaseHTTPRequestHandler, HTTPServer

import soundfile as sf
import torch
from qwen_tts import Qwen3TTSModel

MODELE = "Qwen/Qwen3-TTS-12Hz-0.6B-Base"
GPU = torch.cuda.is_available()
m = Qwen3TTSModel.from_pretrained(MODELE, device_map="cuda:0" if GPU else "cpu", dtype=torch.bfloat16 if GPU else torch.float32)
VOIX = {}  # id -> empreinte de la voix ; perdue quand le serveur s'arrête, le studio reclone alors l'extrait


class Q(BaseHTTPRequestHandler):
    def entetes(self, code, type_):
        self.send_response(code)
        self.send_header("Content-Type", type_)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, X-TTS-Session-ID")
        self.send_header("Cross-Origin-Resource-Policy", "cross-origin")
        self.end_headers()

    def repond(self, code, corps, type_="application/json"):
        if isinstance(corps, dict):
            corps = json.dumps(corps).encode()
        self.entetes(code, type_)
        self.wfile.write(corps)

    def do_OPTIONS(self):
        self.entetes(204, "text/plain")

    def do_GET(self):
        self.repond(200, {"ok": True, "modele": MODELE}) if self.path == "/v2/capabilities" else self.repond(404, {"error": "inconnu"})

    def do_POST(self):
        try:
            b = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))))
            if self.path == "/v2/speakers":
                x, sr = sf.read(io.BytesIO(base64.b64decode(b["speaker_audio_base64"])), dtype="float32")
                i = uuid.uuid4().hex
                VOIX[i] = m.create_voice_clone_prompt(ref_audio=(x, sr), x_vector_only_mode=True)
                return self.repond(200, {"id": i})
            if self.path == "/v2/generate":
                p = VOIX.get(b.get("speaker_embedding_id"))
                if p is None:
                    return self.repond(404, {"error": "unknown voice"})  # le studio reconnaît ce message et reclone
                torch.manual_seed(int(b.get("seed", 0)))
                w, sr = m.generate_voice_clone(text=b["text"], language="French", voice_clone_prompt=p)
                o = io.BytesIO()
                sf.write(o, w[0], sr, format="WAV", subtype="PCM_16")
                return self.repond(200, o.getvalue(), "audio/wav")
            self.repond(404, {"error": "inconnu"})
        except Exception as e:
            self.repond(500, {"error": str(e)[:300]})


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 1919
    print("Serveur de voix prêt sur le port", port, "GPU" if GPU else "CPU", flush=True)
    HTTPServer(("127.0.0.1", port), Q).serve_forever()  # un seul fil : le modèle dit une phrase à la fois
