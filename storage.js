import { validatePaper } from "./topik.js";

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
    schemaVersion: 6,
    exportedAt: new Date().toISOString(),
    data: { settings: {
      theme: settings.theme,
      passMark: settings.passMark ?? 70,
      unlocked: settings.unlocked ?? [],
      attempts: settings.attempts ?? {},
      notes: settings.notes ?? {},
      schedule: settings.schedule ?? {},
      plan: settings.plan ?? { days: [], time: "19:00", lead: 10 },
      studyDays: settings.studyDays ?? [],
      flags: settings.flags ?? [],
      topikPapers: settings.topikPapers ?? [],
      topikDraft: settings.topikDraft ?? null,
      topikHistory: settings.topikHistory ?? []
    } }
  };
}

export function parseBackup(text) {
  const backup = JSON.parse(text);
  if (backup?.format !== "song-ngu-backup" || ![1, 2, 3, 4, 5, 6].includes(backup.schemaVersion)) {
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
  const lessonId = /^(?:h(?:[1-9]|1[0-2])|s[1-3][ab]-(?:[1-9]|1[0-2]))$/;
  const resultId = /^(?:h(?:[1-9]|1[0-2])|s[1-3][ab]-(?:[1-9]|1[0-2])|(?:s[1-3][ab]-)?(?:chapter-[1-3]|final))$/;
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
  const progress = { theme, exportedAt, passMark, unlocked, attempts };
  if (backup.schemaVersion === 2) return progress;
  const { notes, schedule } = backup.data.settings;
  const noteId = /^n-[0-9a-f-]{36}$/;
  const cardId = /^(?:h(?:[1-9]|1[0-2])|s[1-3][ab]-(?:[1-9]|1[0-2]))-(?:[0-9]|1[0-3])$/;
  const isRecord = value => value && typeof value === "object" && !Array.isArray(value);
  const validNotes = isRecord(notes) && Object.keys(notes).length <= 300
    && Object.entries(notes).every(([id, note]) => noteId.test(id) && isRecord(note)
      && typeof note.front === "string" && note.front.trim() && note.front.length <= 80
      && typeof note.back === "string" && note.back.trim() && note.back.length <= 500
      && (note.pinned === undefined || typeof note.pinned === "boolean"));
  const validSchedule = isRecord(schedule) && Object.keys(schedule).length <= 1024
    && Object.entries(schedule).every(([id, item]) =>
      (cardId.test(id) || (noteId.test(id) && Object.hasOwn(notes, id)))
      && isRecord(item) && Number.isInteger(item.days) && item.days >= 0 && item.days <= 180
      && Number.isSafeInteger(item.due) && item.due >= 0);
  if (!validNotes || !validSchedule) throw new Error("Bản sao có ghi chú hoặc lịch ôn không hợp lệ.");
  const review = { ...progress, notes, schedule };
  if (backup.schemaVersion === 3) return review;
  const { plan, studyDays } = backup.data.settings;
  const validPlan = isRecord(plan) && Array.isArray(plan.days) && plan.days.length <= 7
    && new Set(plan.days).size === plan.days.length
    && plan.days.every(day => Number.isInteger(day) && day >= 0 && day <= 6)
    && typeof plan.time === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(plan.time)
    && [0, 5, 10, 15, 30].includes(plan.lead)
    && Array.isArray(studyDays) && studyDays.length <= 366
    && studyDays.every(day => typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day));
  if (!validPlan) throw new Error("Bản sao có lịch học không hợp lệ.");
  const activity = { ...review, plan, studyDays };
  if (backup.schemaVersion === 4) return activity;
  const flags = backup.data.settings.flags;
  if (!Array.isArray(flags) || flags.length > 200 || !flags.every(flag => isRecord(flag)
      && ["item", "context", "lesson", "at"].every(key => typeof flag[key] === "string" && flag[key].length <= 500)
      && Number.isFinite(Date.parse(flag.at)))) throw new Error("Bản sao có mục nghi vấn không hợp lệ.");
  const personal = { ...activity, flags };
  if (backup.schemaVersion === 5) return personal;
  const { topikPapers, topikDraft, topikHistory } = backup.data.settings;
  const paperId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  if (!Array.isArray(topikPapers) || topikPapers.length > 10
      || !topikPapers.every(paper => isRecord(paper) && typeof paper.id === "string" && paperId.test(paper.id))
      || new Set(topikPapers.map(paper => paper.id)).size !== topikPapers.length) {
    throw new Error("Danh sách đề TOPIK trong bản sao không hợp lệ.");
  }
  topikPapers.forEach(paper => validatePaper(paper.data));
  const ids = new Set(["sample", "level3", "writing", ...topikPapers.map(paper => paper.id)]);
  const skills = ["listen", "read", "write"];
  const questionKey = /^(?:listen|read|write)-(?:[0-9]|[1-4][0-9])$/;
  const validMap = (record, test, keyTest = key => questionKey.test(key)) => isRecord(record) &&
    Object.entries(record).every(([key, value]) => keyTest(key) && test(value));
  if (topikDraft !== null && !(isRecord(topikDraft) && ids.has(topikDraft.paperId)
      && ["", ...skills].includes(topikDraft.skill) && typeof topikDraft.topic === "string" && topikDraft.topic.length <= 100
      && Number.isInteger(topikDraft.index) && topikDraft.index >= 0 && topikDraft.index < 150
      && (topikDraft.deadline === null || Number.isSafeInteger(topikDraft.deadline))
      && validMap(topikDraft.answers, value => typeof value === "string" && value.length <= 3000)
      && validMap(topikDraft.times, value => Number.isFinite(value) && value >= 0)
      && Array.isArray(topikDraft.flags) && topikDraft.flags.length <= 150
      && topikDraft.flags.every(key => typeof key === "string" && questionKey.test(key))
      && (topikDraft.questionCounts === undefined || validMap(topikDraft.questionCounts,
        value => Number.isInteger(value) && value >= 1 && value <= 50, key => skills.includes(key))))) {
    throw new Error("Bài TOPIK đang làm trong bản sao không hợp lệ.");
  }
  if (!Array.isArray(topikHistory) || topikHistory.length > 20 || !topikHistory.every(item =>
    isRecord(item) && typeof item.title === "string" && item.title.length <= 120
    && Number.isFinite(item.ended) && typeof item.summary === "string" && item.summary.length <= 200
    && (item.percent === null || (Number.isInteger(item.percent) && item.percent >= 0 && item.percent <= 100)))) {
    throw new Error("Lịch sử TOPIK trong bản sao không hợp lệ.");
  }
  return { ...personal, topikPapers, topikDraft, topikHistory };
}
