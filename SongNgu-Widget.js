// Dán toàn bộ tệp này vào một script mới trong Scriptable.
const widget = new ListWidget();
const locked = (config.widgetFamily || "").startsWith("accessory");
const appUrl = "https://haunguyen212.github.io/song-ngu/#review";
widget.url = appUrl;
if (!locked) {
  widget.backgroundColor = new Color("#234b3a");
  widget.setPadding(14, 15, 14, 15);
}

let data;
try {
  const manager = FileManager.iCloud();
  const file = manager.joinPath(manager.documentsDirectory(), "song-ngu-widget.json");
  if (manager.fileExists(file)) {
    await manager.downloadFileFromiCloud(file);
    const parsed = JSON.parse(manager.readString(file));
    if (parsed.format === "song-ngu-widget" && parsed.version === 1 && Array.isArray(parsed.items)) {
      data = parsed.items.filter(item => item && typeof item.front === "string" && typeof item.back === "string");
    }
  }
} catch {
  // Tệp mới xuất có thể chưa tải xong từ iCloud.
}

function line(value, size, emphasis = false, limit = 1) {
  const field = widget.addText(value);
  field.font = emphasis ? Font.boldSystemFont(size) : Font.systemFont(size);
  field.lineLimit = limit;
  field.minimumScaleFactor = 0.7;
  if (!locked) field.textColor = new Color(emphasis ? "#ffffff" : "#e9efad");
}

const interval = 6 * 60 * 60 * 1000;
const slot = Math.floor(Date.now() / interval);
widget.refreshAfterDate = new Date((slot + 1) * interval);
if (data?.length) {
  const card = data[slot % data.length];
  if (!locked) {
    line("SONG NGỮ", 11);
    widget.addSpacer(8);
  }
  line(card.front, locked ? 15 : 23, true, locked ? 1 : 2);
  if (!locked) widget.addSpacer(4);
  line(card.back, locked ? 12 : 13, false, locked ? 1 : 3);
} else {
  line("Song Ngữ", 15, true);
  if (!locked) widget.addSpacer(5);
  line("Mở app để xuất file widget", 12, false, 2);
}

Script.setWidget(widget);
if (config.runsInApp) await widget.presentSmall();
Script.complete();
