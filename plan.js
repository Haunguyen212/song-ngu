const days = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
export const defaultPlan = { days: [], time: "19:00", lead: 10 };

function dayKey(date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, "0")).join("-");
}

export function mountPlan(root, read, write, countDue) {
  const find = id => root.querySelector("#" + id);
  const form = find("plan-form");
  const status = find("plan-status");
  for (const day of [1, 2, 3, 4, 5, 6, 0]) {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.name = "study-day";
    input.value = day;
    label.append(input, " " + days[day]);
    find("plan-days").append(label);
  }

  function render(syncForm = false) {
    const state = read();
    const plan = state.plan ?? defaultPlan;
    const now = new Date();
    const learned = new Set([
      ...(state.studyDays ?? []),
      ...Object.values(state.attempts ?? {}).flat().map(attempt => dayKey(new Date(attempt.at)))
    ]);
    const today = dayKey(now);
    const cursor = new Date(now);
    if (!learned.has(today)) cursor.setDate(cursor.getDate() - 1);
    let streak = 0;
    while (learned.has(dayKey(cursor))) {
      streak++;
      cursor.setDate(cursor.getDate() - 1);
    }
    find("plan-streak").textContent = `Chuỗi học ${streak} ngày · ${learned.has(today) ? "Hôm nay đã học" : "Hôm nay chưa học"}`;
    const reminder = document.getElementById("home-reminder");
    const [hour, minute] = plan.time.split(":").map(Number);
    const currentMinute = now.getHours() * 60 + now.getMinutes();
    const at = hour * 60 + minute;
    const due = countDue?.() ?? 0;
    const nextDay = (now.getDay() + 1) % 7;
    const dueSoon = plan.days.includes(now.getDay()) && currentMinute >= at - plan.lead;
    const nextSoon = at - plan.lead < 0 && plan.days.includes(nextDay) && currentMinute >= 1440 + at - plan.lead;
    reminder.textContent = [
      !learned.has(today) && dueSoon ? `Lịch học hôm nay lúc ${plan.time}.` : "",
      nextSoon ? `Buổi học tiếp theo lúc ${plan.time}, sau nửa đêm.` : "",
      due ? `Bạn có ${due} thẻ đến hạn.` : ""
    ].filter(Boolean).join(" ");
    reminder.hidden = !reminder.textContent;

    const selected = [1, 2, 3, 4, 5, 6, 0].filter(day => plan.days.includes(day));
    find("plan-summary").textContent = selected.length
      ? `${selected.map(day => days[day]).join(", ")} · ${plan.time} · ${plan.lead ? `nhắc trước ${plan.lead} phút` : "nhắc đúng giờ"}`
      : "Chưa chọn ngày học.";
    const early = (at - plan.lead + 1440) % 1440;
    const earlyTime = [Math.floor(early / 60), early % 60].map(n => String(n).padStart(2, "0")).join(":");
    const earlyDays = at - plan.lead < 0 ? selected.map(day => days[(day + 6) % 7]) : selected.map(day => days[day]);
    find("plan-shortcut").textContent = selected.length
      ? plan.lead ? `Đặt Phím tắt lúc ${earlyTime} vào ${earlyDays.join(", ")} và lúc ${plan.time} vào ${selected.map(day => days[day]).join(", ")}.`
        : `Đặt Phím tắt lúc ${plan.time} vào ${selected.map(day => days[day]).join(", ")}.`
      : "";
    if (syncForm) {
      form.querySelectorAll('[name="study-day"]').forEach(input => { input.checked = plan.days.includes(Number(input.value)); });
      find("plan-time").value = plan.time;
      find("plan-lead").value = plan.lead;
    }
  }

  form.onsubmit = async event => {
    event.preventDefault();
    const submit = find("plan-save");
    submit.disabled = true;
    try {
      await write({ plan: {
        days: [...new FormData(form).getAll("study-day")].map(Number),
        time: find("plan-time").value,
        lead: Number(find("plan-lead").value)
      } });
      status.textContent = "Đã lưu lịch học.";
    } catch {
      status.textContent = "Chưa lưu được lịch học.";
    } finally {
      submit.disabled = false;
    }
  };
  render(true);
  return render;
}

export function markStudied(state) {
  const saved = state.studyDays ?? [];
  return [...new Set([...saved, dayKey(new Date())])].sort().slice(-366);
}
