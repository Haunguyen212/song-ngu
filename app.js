import { openDatabase, readSettings, saveSettings, makeBackup, parseBackup } from "./storage.js";
import { hasOfflineSupport, startOffline, checkCache, hasUpdate, activateUpdate, checkForUpdate } from "./offline.js";
import { playKorean } from "./speech.js";
import { mountHangul } from "./hangul.js";
import { mountReview } from "./review.js";
import { mountPlan } from "./plan.js";
import { mountTopik } from "./topik.js";

const get = id => document.getElementById(id);
const systemDark = matchMedia("(prefers-color-scheme: dark)");
const browserTheme = document.querySelector('meta[name="theme-color"]');
function updateBrowserTheme() {
  const theme = settings?.theme ?? "system";
  browserTheme.content = theme === "dark" || (theme === "system" && systemDark.matches) ? "#000000" : "#f7f6ef";
}
const pages = [...document.querySelectorAll("[data-page]")];
const tabs = [...document.querySelectorAll("nav a")];
const dateFormat = new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeStyle: "short" });
let db;
let settings;
let refreshHangul;
let refreshSejong;
const refreshBooks = [];
let refreshReview;
let refreshPlan;
let refreshTopik;
let countDue;
let pendingSave = Promise.resolve();
let pendingImport;
let fileRead = 0;
let checkingOffline = 0;

function showPage(moveFocus = false) {
  const id = location.hash.slice(1);
  const current = pages.find(page => page.id === id) ?? pages[0];
  if (current.id === "review") refreshReview?.();
  if (current.id === "topik") refreshTopik?.();
  refreshPlan?.();
  for (const page of pages) page.hidden = page !== current;
  for (const tab of tabs) {
    if (tab.hash === "#" + current.id) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  }
  get("notice").hidden = true;
  if (moveFocus) {
    current.querySelector("h1").focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}

function notify(message) {
  const notice = get("notice");
  notice.textContent = message;
  notice.hidden = false;
}

async function loadRoadmap() {
  const list = get("levels");
  try {
    const response = await fetch("./roadmap.json");
    if (!response.ok) throw new Error("Không tải được lộ trình.");
    const { levels } = await response.json();
    list.replaceChildren(...levels.filter(level => level.id === "advanced").map(level => {
      const article = document.createElement("article");
      article.className = "card level";
      const number = document.createElement("span");
      number.className = "level-number";
      number.textContent = level.label;
      number.setAttribute("aria-hidden", "true");
      const content = document.createElement("div");
      const title = document.createElement("h2");
      title.textContent = level.title;
      const description = document.createElement("p");
      description.className = "muted";
      description.textContent = level.description;
      content.append(title, description);
      article.append(number, content);
      return article;
    }));
  } catch {
    list.textContent = "Chưa tải được lộ trình. Hãy kết nối mạng rồi mở lại Song Ngữ.";
  }
}

function renderSettings() {
  document.documentElement.dataset.theme = settings.theme;
  updateBrowserTheme();
  get("theme").value = settings.theme;
  get("pass-mark").value = settings.passMark ?? 70;
  const flags = settings.flags ?? [];
  get("flag-count").textContent = flags.length ? `${flags.length} mục đã đánh dấu.` : "Chưa có nội dung được đánh dấu.";
  get("export-flags").disabled = !flags.length;
  get("flag-list").replaceChildren(...flags.slice(-5).reverse().map(flag => {
    const item = document.createElement("li");
    item.textContent = `${flag.lesson} · ${flag.item}`;
    return item;
  }));
  const summary = get("backup-summary");
  if (!settings.lastBackupAt) {
    summary.textContent = "Chưa có thông tin sao lưu trên thiết bị này.";
    return;
  }
  const date = dateFormat.format(new Date(settings.lastBackupAt));
  const isOld = Date.now() - Date.parse(settings.lastBackupAt) >= 7 * 24 * 60 * 60 * 1000;
  summary.textContent = `File sao lưu gần nhất được tạo lúc ${date}.${isOld ? " Đã đến lúc sao lưu lại." : ""}`;
}

function updateSettings(changes) {
  const save = pendingSave.then(async () => {
    const next = { ...settings, ...(typeof changes === "function" ? changes(settings) : changes) };
    await saveSettings(db, next);
    settings = next;
    renderSettings();
    refreshHangul?.();
    refreshSejong?.();
    refreshBooks.forEach(refresh => refresh());
    if (location.hash !== "#review") refreshReview?.();
    refreshPlan?.(true);
  });
  pendingSave = save.catch(() => {});
  return save;
}

async function describeStorage() {
  const status = get("storage-status");
  if (!navigator.storage?.persist) {
    status.textContent = "Phiên bản trình duyệt này chưa hỗ trợ xin lưu trữ bền vững.";
    return;
  }
  get("persist").disabled = false;
  try {
    const persisted = await navigator.storage.persisted();
    status.textContent = persisted ? "Đã được cấp lưu trữ bền vững." : "Chưa được cấp lưu trữ bền vững.";
  } catch {
    status.textContent = "Chưa kiểm tra được quyền lưu trữ. Bạn có thể thử xin lại.";
  }
}

async function renderOffline() {
  const requestId = ++checkingOffline;
  const status = get("offline-status");
  const homeButton = get("offline-button");
  const updateButton = get("update");
  if (!hasOfflineSupport()) {
    status.textContent = "Mở Song Ngữ bằng đường dẫn HTTPS để lưu ngoại tuyến.";
    homeButton.disabled = true;
    updateButton.disabled = true;
    return;
  }
  const ready = await checkCache();
  if (requestId !== checkingOffline) return;
  status.textContent = ready
    ? "Đã tải xong lộ trình và bài học. Bạn có thể mở ngoại tuyến."
    : "Chưa xác nhận tải xong. Hãy mở từ màn hình chính khi còn mạng và kiểm tra lại.";
  updateButton.textContent = hasUpdate() ? "Cài bản cập nhật" : "Kiểm tra cập nhật";
}

function clearImport() {
  pendingImport = undefined;
  get("confirm-import").hidden = true;
}

window.addEventListener("hashchange", () => showPage(true));
showPage();
get("install-card").hidden = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
window.addEventListener("online", renderOffline);
window.addEventListener("offline", renderOffline);
get("offline-button").onclick = renderOffline;
get("speech-test").onclick = async event => {
  const button = event.currentTarget;
  const status = get("speech-status");
  button.disabled = true;
  status.textContent = "Đang phát giọng đọc…";
  try {
    await playKorean({ text: "안녕하세요" });
    status.textContent = "Đã phát xong câu mẫu.";
  } catch {
    status.textContent = "Chưa nghe được. Kiểm tra âm lượng và giọng tiếng Hàn trong Cài đặt iPhone.";
  } finally {
    button.disabled = false;
  }
};
get("update").onclick = async () => {
  if (!navigator.onLine && !hasUpdate()) {
    notify("Hãy kết nối mạng để kiểm tra bản cập nhật.");
    return;
  }
  try {
    if (hasUpdate()) {
      activateUpdate();
      notify("Đang áp dụng bản cập nhật…");
      return;
    }
    await checkForUpdate();
    await renderOffline();
    notify(hasUpdate() ? "Đã tải bản mới. Chạm Cài bản cập nhật." : "Đã kiểm tra. Nếu có bản mới đang tải, nút sẽ đổi khi tải xong.");
  } catch {
    notify("Chưa kiểm tra được bản cập nhật. Hãy thử lại khi có mạng.");
  }
};

get("export-flags").onclick = () => {
  const file = new Blob([JSON.stringify(settings.flags ?? [], null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = "song-ngu-nghi-van.json";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
};

get("theme").onchange = async event => {
  event.target.disabled = true;
  try {
    await updateSettings({ theme: event.target.value });
  } catch {
    renderSettings();
    notify("Không lưu được chế độ hiển thị.");
  } finally {
    event.target.disabled = false;
  }
};

get("pass-mark").onchange = async event => {
  try {
    await updateSettings({ passMark: Number(event.target.value) });
  } catch {
    renderSettings();
    notify("Không lưu được điểm đạt.");
  }
};

get("persist").onclick = async () => {
  try {
    const granted = await navigator.storage.persist();
    get("storage-status").textContent = granted
      ? "Đã được cấp lưu trữ bền vững."
      : "iPhone chưa cấp lưu trữ bền vững. Hãy tiếp tục sao lưu định kỳ.";
  } catch {
    get("storage-status").textContent = "Không xin được quyền lưu trữ. Hãy tiếp tục sao lưu định kỳ.";
  }
};

get("export").onclick = async () => {
  const backup = makeBackup(settings);
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = `song-ngu-${backup.exportedAt.slice(0, 10)}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  try {
    await updateSettings({ lastBackupAt: backup.exportedAt });
    notify("Đã tạo file JSON. Kiểm tra mục Tải về hoặc lưu vào Tệp để giữ bản sao.");
  } catch {
    notify("Đã tạo file JSON. Song Ngữ chưa lưu được ngày tạo trên thiết bị.");
  }
};

get("import").onclick = () => {
  fileRead += 1;
  clearImport();
  get("backup-file").click();
};

get("backup-file").onchange = async event => {
  const requestId = ++fileRead;
  const [file] = event.target.files;
  event.target.value = "";
  if (!file) return;
  clearImport();
  try {
    if (file.size > 4 * 1024 * 1024) throw new Error("File vượt giới hạn 4 MB.");
    const backup = parseBackup(await file.text());
    if (requestId !== fileRead) return;
    pendingImport = backup;
    const date = dateFormat.format(new Date(backup.exportedAt));
    get("import-summary").textContent = `Bản sao tạo lúc ${date}. Xác nhận để thay cài đặt hiện tại.`;
    get("confirm-import").hidden = false;
    get("apply-import").focus();
  } catch (error) {
    if (requestId !== fileRead) return;
    const message = error instanceof SyntaxError ? "File không phải JSON hợp lệ." : error.message;
    notify(`Không thể khôi phục. ${message}`);
  }
};

get("cancel-import").onclick = () => {
  clearImport();
  get("import").focus();
};

get("apply-import").onclick = async event => {
  if (!pendingImport) return;
  const backup = pendingImport;
  event.target.disabled = true;
  try {
    const { exportedAt, ...restored } = backup;
    await updateSettings({ ...restored, lastBackupAt: exportedAt });
    if (Object.hasOwn(restored, "topikDraft")) refreshTopik?.(true);
    clearImport();
    get("import").focus();
    notify("Đã khôi phục dữ liệu từ bản sao.");
  } catch {
    notify("Chưa khôi phục được. Dữ liệu cũ vẫn được giữ.");
  } finally {
    event.target.disabled = false;
  }
};

async function initializeStorage() {
  try {
    db = await openDatabase();
    settings = await readSettings(db);
    renderSettings();
    for (const id of ["theme", "pass-mark", "export", "import"]) get(id).disabled = false;
    try {
      refreshHangul = await mountHangul(get("hangul"), () => settings, updateSettings);
    } catch {
      get("hangul").textContent = "Chưa mở được bài Hangul. Hãy kết nối mạng và mở lại ứng dụng.";
    }
    try {
      refreshSejong = await mountHangul(get("sejong"), () => settings, updateSettings, {
        files: ["./sejong-1a-ch1.json", "./sejong-1a-ch2.json", "./sejong-1a-ch3.json"],
        title: "Sơ cấp 1 · Sejong Korean 1A",
        chapters: ["Chương 1 · Giới thiệu, số điện thoại và vị trí", "Chương 2 · Hoạt động và mua sắm",
          "Chương 3 · Thời gian, thời tiết và cuối tuần"],
        finalTitle: "Kiểm tra cuối quyển 1A",
        prefix: "s1a-"
      });
    } catch {
      get("sejong").textContent = "Chưa mở được bài Sơ cấp 1. Hãy kết nối mạng và mở lại ứng dụng.";
    }
    let books = [];
    try {
      const response = await fetch("./sejong-books.json");
      if (!response.ok) throw new Error("Thiếu danh mục quyển");
      books = await response.json();
      const shelf = get("sejong-books");
      for (const course of books) {
        const panel = document.createElement("details");
        panel.className = "card course-book";
        const summary = document.createElement("summary");
        summary.textContent = course.title;
        const content = document.createElement("div");
        content.className = "stack";
        panel.append(summary, content);
        shelf.append(panel);
        try {
          refreshBooks.push(await mountHangul(content, () => settings, updateSettings, course));
        } catch {
          content.textContent = "Chưa mở được quyển này. Hãy mở lại khi có mạng.";
        }
      }
    } catch {
      get("sejong-books").textContent = "Chưa mở được các quyển 1B–3B. Hãy mở lại khi có mạng.";
    }
    try {
      const review = await mountReview(get("review"), () => settings, updateSettings, books.flatMap(course => course.files));
      refreshReview = review.refresh;
      countDue = review.countDue;
      get("note-save").disabled = false;
      document.addEventListener("visibilitychange", () => {
        if (!document.hidden) {
          if (location.hash === "#review") refreshReview();
          refreshPlan?.();
        }
      });
    } catch {
      get("review-empty").textContent = "Chưa mở được bộ thẻ. Hãy kết nối mạng và mở lại ứng dụng.";
    }
    refreshPlan = mountPlan(get("plan"), () => settings, updateSettings, countDue);
    get("plan-save").disabled = false;
    setInterval(() => refreshPlan?.(), 60000);
    try {
      refreshTopik = await mountTopik(get("topik"), () => settings, updateSettings);
    } catch {
      get("topik-status").textContent = "Chưa mở được khu TOPIK. Hãy kết nối mạng và mở lại ứng dụng.";
    }
  } catch {
    get("backup-summary").textContent = "Chưa mở được bộ nhớ trên thiết bị. Hãy đóng rồi mở lại Song Ngữ.";
  }
}

loadRoadmap();
updateBrowserTheme();
systemDark.addEventListener("change", updateBrowserTheme);
initializeStorage();
describeStorage();
if (hasOfflineSupport()) {
  startOffline(renderOffline, () => location.reload()).then(renderOffline).catch(() => {
    get("offline-status").textContent = "Chưa cài được bộ nhớ ngoại tuyến. Hãy kiểm tra kết nối và mở lại Song Ngữ.";
  });
} else {
  renderOffline();
}
