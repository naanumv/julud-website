"""OmniVoice on a Modal graphics card, for make_audio.py.

Used when the GitHub secrets MODAL_TOKEN_ID and MODAL_TOKEN_SECRET are set.
make_audio.py starts this app for the length of its run (nothing stays
running), and Modal charges by the second only while a part is being read.
The voice model is put into the image when it is built, so a card starts in
about a minute.
"""

import modal

MODEL = "k2-fsa/OmniVoice"
RATE = 24000  # OmniVoice's sample rate


def fetch_model():
    from omnivoice import OmniVoice

    OmniVoice.from_pretrained(MODEL, device_map="cpu")


image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg")
    .pip_install("omnivoice==0.2.1", "soundfile", "numpy")
    .run_function(fetch_model)
)
app = modal.App("juloodh-voice", image=image)


@app.cls(gpu="T4", timeout=1800, scaledown_window=60)
class Reader:
    @modal.enter()
    def load(self):
        import torch
        from omnivoice import OmniVoice

        self.model = OmniVoice.from_pretrained(MODEL, device_map="cuda:0", dtype=torch.float16)
        self.prompts = {}

    @modal.method()
    def say(self, text, language, steps, ref_wav=None, ref_text=None):
        """One piece read aloud: (float32 samples as bytes, sample rate).
        With ref_wav (a WAV file's bytes) and its exact words, in that voice."""
        import hashlib
        import tempfile

        import numpy as np

        kw = {}
        if ref_wav:
            key = hashlib.sha256(ref_wav + ref_text.encode()).hexdigest()
            if key not in self.prompts:
                with tempfile.NamedTemporaryFile(suffix=".wav") as f:
                    f.write(ref_wav)
                    f.flush()
                    self.prompts[key] = self.model.create_voice_clone_prompt(ref_audio=f.name, ref_text=ref_text)
            kw["voice_clone_prompt"] = self.prompts[key]
        audio = self.model.generate(text=text, language=language, num_step=steps, **kw)[0]
        return np.asarray(audio, dtype="float32").reshape(-1).tobytes(), self.model.sampling_rate
