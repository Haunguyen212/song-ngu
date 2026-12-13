let currentAudio;

export function playKorean({ text, audio }) {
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
    utterance.rate = 0.85;
    const voices = synth.getVoices().filter(voice => /^ko(?:[-_]|$)/i.test(voice.lang));
    const voice = voices.find(item => item.localService) ?? voices[0];
    if (voice) utterance.voice = voice;
    const timeout = setTimeout(() => {
      synth.cancel();
      reject(new Error("Giọng đọc không phản hồi."));
    }, 15_000);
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
