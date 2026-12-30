import json, sys
from faster_whisper import WhisperModel
model = WhisperModel(sys.argv[1], device="cpu", compute_type="int8")
segments, info = model.transcribe("speech.wav", vad_filter=True, word_timestamps=True)
with open("speech.json", "w", encoding="utf8") as output:
    json.dump([dict(start=s.start, end=s.end, text=s.text.strip()) for s in segments], output)

