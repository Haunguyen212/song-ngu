const DATABASE = "song-ngu-web";
const STORE = "personal";
const SETTINGS_KEY = "settings";
export const themes = ["system", "light", "dark"];

export function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
  });
}

function settingsTransaction(db, mode, operation) {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, mode);
    const request = operation(transaction.objectStore(STORE));
    // Chờ toàn bộ giao dịch hoàn tất trước khi báo lưu thành công.
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error ?? new Error("Giao dịch đã bị hủy."));
  });
}

export async function readSettings(db) {
  return (await settingsTransaction(db, "readonly", store => store.get(SETTINGS_KEY)))
    ?? { theme: "system", lastBackupAt: null };
}

export function saveSettings(db, settings) {
  return settingsTransaction(db, "readwrite", store => store.put(settings, SETTINGS_KEY));
}

export function makeBackup(settings) {
  return {
    format: "song-ngu-backup",
    schemaVersion: 2,
    exportedAt: new Date().toISOString(),
    data: { settings: {
      theme: settings.theme,
      passMark: settings.passMark ?? 70,
      unlocked: settings.unlocked ?? [],
      attempts: settings.attempts ?? {}
    } }
  };
}

export function parseBackup(text) {
  const backup = JSON.parse(text);
  if (backup?.format !== "song-ngu-backup" || ![1, 2].includes(backup.schemaVersion)) {
    throw new Error("Định dạng hoặc phiên bản bản sao lưu chưa được hỗ trợ.");
  }

  const theme = backup.data?.settings?.theme;
  if (!themes.includes(theme) || typeof backup.exportedAt !== "string"
      || !Number.isFinite(Date.parse(backup.exportedAt))) {
    throw new Error("Bản sao lưu thiếu cài đặt hoặc ngày tạo hợp lệ.");
  }

  const exportedAt = new Date(backup.exportedAt).toISOString();
  if (backup.schemaVersion === 1) return { theme, exportedAt };
  const { passMark, unlocked, attempts } = backup.data.settings;
  const lessonId = /^h(?:[1-9]|1[0-2])$/;
  const resultId = /^(?:h(?:[1-9]|1[0-2])|chapter-[1-3]|final)$/;
  const valid = [50, 60, 70, 80, 90, 100].includes(passMark)
    && Array.isArray(unlocked) && unlocked.every(id => typeof id === "string" && lessonId.test(id))
    && attempts && typeof attempts === "object" && !Array.isArray(attempts)
    && Object.entries(attempts).every(([id, history]) =>
      resultId.test(id) && Array.isArray(history) && history.length <= 20 && history.every(item =>
        item && Number.isInteger(item.score) && item.score >= 0 && item.score <= 100
        && typeof item.at === "string" && Number.isFinite(Date.parse(item.at))
        && Array.isArray(item.wrong) && item.wrong.length <= 12 && item.wrong.every(entry =>
          entry && ["prompt", "chosen", "answer", "explanation"].every(key =>
            typeof entry[key] === "string" && entry[key].length <= 300
          )
        )
      )
    );
  if (!valid) throw new Error("Bản sao có dữ liệu học không hợp lệ.");
  return { theme, exportedAt, passMark, unlocked, attempts };
}
