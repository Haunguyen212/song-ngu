let currentAudio;

export function playKorean({ text, audio, voiceIndex = 0, rate = 0.85 }) {
  // Bài học có thể gắn tệp ghi âm nội bộ. Nếu thiếu tệp, dùng giọng hệ thống.
  currentAudio?.pause();
  window.speechSynthesis?.cancel();
  if (audio) {
    currentAudio = new Audio(audio);
    return currentAudio.play();
  }

  return new Promise((resolve, reject) => {
    const synth = window.speechSynthesis;
    if (!synth || !window.SpeechSynthesisUtterance) {
      reject(new Error("Thiết bị chưa hỗ trợ giọng đọc."));
      return;
    }

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "ko-KR";
    utterance.rate = rate;
    const voices = synth.getVoices().filter(voice => /^ko(?:[-_]|$)/i.test(voice.lang));
    const local = voices.filter(item => item.localService);
    const available = local.length ? local : voices;
    const voice = available[voiceIndex % available.length];
    if (voice) utterance.voice = voice;
    const timeout = setTimeout(() => {
      synth.cancel();
      reject(new Error("Giọng đọc không phản hồi."));
    }, Math.min(180_000, Math.max(15_000, text.length * 260)));
    utterance.onend = () => {
      clearTimeout(timeout);
      resolve();
    };
    utterance.onerror = () => {
      clearTimeout(timeout);
      reject(new Error("Không phát được giọng đọc."));
    };
    synth.speak(utterance);
  });
}

export async function playKoreanDialogue(script) {
  const speakers = /^(?:가|나|남자|여자):\s*/;
  const lines = script.split("\n");
  for (const line of lines) {
    const text = line.replace(speakers, "").trim();
    if (text) await playKorean({ text, voiceIndex: /^(?:나|여자):/.test(line) ? 1 : 0, rate: 0.95 });
  }
}
