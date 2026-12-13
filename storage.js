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
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    data: { settings: { theme: settings.theme } }
  };
}

export function parseBackup(text) {
  const backup = JSON.parse(text);
  if (backup?.format !== "song-ngu-backup" || backup.schemaVersion !== 1) {
    throw new Error("Định dạng hoặc phiên bản bản sao lưu chưa được hỗ trợ.");
  }

  const theme = backup.data?.settings?.theme;
  if (!themes.includes(theme) || typeof backup.exportedAt !== "string"
      || !Number.isFinite(Date.parse(backup.exportedAt))) {
    throw new Error("Bản sao lưu thiếu cài đặt hoặc ngày tạo hợp lệ.");
  }

  return { theme, exportedAt: new Date(backup.exportedAt).toISOString() };
}
