import { playKorean } from "./speech.js";
import { markStudied } from "./plan.js";

const DAY = 86400000;

export async function mountReview(root, read, write, otherBooks = []) {
  const files = ["./hangul.json", "./sejong-1a-ch1.json", "./sejong-1a-ch2.json", "./sejong-1a-ch3.json", ...otherBooks];
  const sets = await Promise.all(files.map(async path => {
    const response = await fetch(path);
    if (!response.ok) throw new Error("Chưa tải được bộ thẻ bài học.");
    return response.json();
  }));
  const lessons = sets.flat();
  const get = id => root.querySelector("#" + id);
  let showing = false;
  let revision = 0;
  const notice = message => { get("review-status").textContent = message; };
  const notes = () => read().notes ?? {};
  const schedule = () => read().schedule ?? {};

  function cards() {
    return [
      ...lessons.filter(lesson => read().attempts?.[lesson.id]?.length).flatMap(lesson =>
        lesson.cards.map(([front, reading, meaning], index) => ({
          id: `${lesson.id}-${index}`, front, back: [reading, meaning].filter(Boolean).join(" · "),
          audio: ["pronunciation", "sejong"].includes(lesson.reference) || lesson.id === "h12" ? front : reading
        }))),
      ...Object.entries(notes()).map(([id, note]) => ({ id, front: note.front, back: note.back }))
    ];
  }

  const isDue = card => (schedule()[card.id]?.due ?? 0) <= Date.now();
  get("widget-export").disabled = false;
  get("widget-export").onclick = async () => {
    const source = get("widget-source").value;
    const available = cards();
    let selected;
    if (source === "notes") {
      selected = available.filter(card => notes()[card.id])
        .sort((a, b) => Number(Boolean(notes()[b.id].pinned)) - Number(Boolean(notes()[a.id].pinned)));
    } else if (source === "wrong") {
      const wrong = Object.values(read().attempts ?? {}).flat().flatMap(attempt => attempt.wrong);
      const counts = new Map();
      for (const item of wrong) {
        const key = item.explanation.includes(" → ") ? item.explanation : `${item.prompt} → ${item.explanation}`;
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
      selected = [...counts].sort((a, b) => b[1] - a[1]).map(([explanation]) => {
        const [front, ...back] = explanation.split(" → ");
        return { front, back: back.join(" → ") };
      });
    } else {
      selected = available.filter(isDue);
    }
    const pinned = source === "notes" ? selected.filter(card => notes()[card.id].pinned) : [];
    if (pinned.length) selected = pinned;
    const status = get("widget-status");
    if (!selected.length) { status.textContent = "Nguồn này chưa có thẻ. Hãy chọn nguồn khác."; return; }
    const items = selected.slice(0, 60).map(({ front, back }) => ({ front, back }));
    const file = new File([JSON.stringify({ format: "song-ngu-widget", version: 1, source, items }, null, 2)],
      "song-ngu-widget.json", { type: "application/json" });
    try {
      if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] });
      } else {
        const url = URL.createObjectURL(file);
        const link = document.createElement("a");
        link.href = url;
        link.download = file.name;
        root.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      }
      status.textContent = "Lưu song-ngu-widget.json trong iCloud Drive → Scriptable.";
    } catch (error) {
      if (error.name !== "AbortError") status.textContent = "Không xuất được file. Hãy thử lại.";
    }
  };

  function render() {
    const available = cards();
    const due = available.filter(isDue);
    due.sort((a, b) => (schedule()[a.id]?.due ?? 0) - (schedule()[b.id]?.due ?? 0));
    const card = due[0];
    get("review-total").textContent = `${due.length} thẻ đến hạn · ${available.length} thẻ trong bộ`;
    get("review-card").hidden = !card;
    get("review-empty").hidden = Boolean(card);
    get("review-empty").textContent = available.length ? "Bạn đã ôn hết thẻ đến hạn hôm nay." : "Làm bài kiểm tra hoặc thêm một ghi chú để có thẻ ôn.";
    if (card) {
      get("review-front").textContent = card.front;
      get("review-back").textContent = card.back;
      get("review-back").hidden = !showing;
      get("review-ratings").hidden = !showing;
      get("review-reveal").hidden = showing;
      get("review-audio").hidden = !card.audio;
      get("review-audio").onclick = async () => {
        try { await playKorean({ text: card.audio }); }
        catch { notice("Chưa phát được giọng Hàn trên thiết bị này."); }
      };
      get("review-reveal").onclick = () => { showing = true; render(); get("review-again").focus(); };
      for (const [id, rate] of [["review-again", "again"], ["review-hard", "hard"], ["review-good", "good"], ["review-easy", "easy"]]) {
        get(id).disabled = false;
        get(id).onclick = async () => {
          const ratings = get("review-ratings");
          ratings.querySelectorAll("button").forEach(button => { button.disabled = true; });
          const previous = schedule()[card.id]?.days ?? 0;
          const days = rate === "again" ? 0 : rate === "hard" ? Math.max(1, Math.ceil(previous * 1.2))
            : rate === "good" ? Math.max(2, previous * 2) : Math.max(4, previous * 3);
          const delay = days === 0 ? 10 * 60000 : Math.min(days, 180) * DAY;
          try {
            await write(state => ({
              schedule: { ...state.schedule, [card.id]: { days: Math.min(days, 180), due: Date.now() + delay } },
              studyDays: markStudied(state)
            }));
            showing = false;
            render();
            notice(days === 0 ? "Sẽ gặp lại thẻ sau 10 phút." : `Sẽ gặp lại thẻ sau ${Math.min(days, 180)} ngày.`);
          } catch {
            ratings.querySelectorAll("button").forEach(button => { button.disabled = false; });
            notice("Chưa lưu được lần ôn. Hãy thử lại.");
          }
        };
      }
    }
    const list = get("review-notes");
    list.replaceChildren();
    for (const [id, note] of Object.entries(notes())) {
      const item = document.createElement("li");
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "secondary";
      edit.textContent = note.front;
      edit.onclick = () => {
        revision += 1;
        get("note-id").value = id;
        get("note-front").value = note.front;
        get("note-back").value = note.back;
        get("note-pin").checked = note.pinned === true;
        get("note-clear").hidden = false;
        get("note-delete").hidden = false;
        get("note-front").focus();
      };
      item.append(edit);
      list.append(item);
    }
  }

  function reset() {
    revision += 1;
    get("note-form").reset();
    get("note-id").value = "";
    get("note-clear").hidden = true;
    get("note-delete").hidden = true;
  }

  get("note-clear").onclick = reset;
  get("note-form").onsubmit = async event => {
    event.preventDefault();
    const front = get("note-front").value.trim();
    const back = get("note-back").value.trim();
    const pinned = get("note-pin").checked;
    if (!front || !back) { notice("Điền cả hai mặt thẻ."); return; }
    const existing = get("note-id").value;
    if (!existing && Object.keys(notes()).length >= 300) { notice("Bộ ghi chú đã đạt giới hạn 300 mục."); return; }
    const id = existing || "n-" + crypto.randomUUID();
    const version = revision;
    get("note-save").disabled = true;
    try {
      await write(state => ({ notes: { ...state.notes, [id]: { front, back, pinned } } }));
      if (version === revision) reset();
      showing = false;
      render();
      notice("Đã lưu ghi chú.");
    } catch {
      notice("Chưa lưu được ghi chú.");
    } finally {
      get("note-save").disabled = false;
    }
  };
  get("note-delete").onclick = async event => {
    const id = get("note-id").value;
    if (!id || !window.confirm("Xóa ghi chú này và lịch ôn của thẻ?")) return;
    event.currentTarget.disabled = true;
    const remove = event.currentTarget;
    try {
      await write(state => {
        const nextNotes = { ...state.notes };
        const nextSchedule = { ...state.schedule };
        delete nextNotes[id];
        delete nextSchedule[id];
        return { notes: nextNotes, schedule: nextSchedule };
      });
      reset();
      showing = false;
      render();
      notice("Đã xóa ghi chú.");
    } catch {
      notice("Chưa xóa được ghi chú.");
    } finally {
      remove.disabled = false;
    }
  };
  render();
  return {
    refresh: () => {
      showing = false;
      render();
    },
    countDue: () => cards().filter(isDue).length
  };
}
