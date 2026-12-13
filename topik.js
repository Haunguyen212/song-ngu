import { playKorean, playKoreanDialogue } from "./speech.js";

const skills = { listen: "Nghe", read: "Đọc", write: "Viết" };

export function validatePaper(paper) {
  const text = (value, max = 4000) => typeof value === "string" && value.trim() && value.length <= max;
  if (paper?.format !== "song-ngu-topik" || paper.version !== 1 || !["I", "II"].includes(paper.level)
      || !text(paper.title, 120) || !Array.isArray(paper.sections) || !paper.sections.length
      || paper.sections.length > 3) throw new Error("Tệp không đúng mẫu đề TOPIK phiên bản 1.");
  const seen = new Set();
  for (const section of paper.sections) {
    if (!Object.hasOwn(skills, section?.skill) || seen.has(section.skill) || (paper.level === "I" && section.skill === "write")
        || !Number.isInteger(section.minutes) || section.minutes < 1 || section.minutes > 180
        || !Array.isArray(section.questions) || !section.questions.length || section.questions.length > 50) {
      throw new Error("Phần thi có kỹ năng, thời lượng hoặc số câu không hợp lệ.");
    }
    seen.add(section.skill);
    for (const [i, q] of section.questions.entries()) {
      const where = `${skills[section.skill]}, câu ${i + 1}`;
      if (!text(q?.prompt) || !text(q.topic, 100) || !text(q.explanation)
          || (q.passage !== undefined && !text(q.passage))
          || (q.audio !== undefined && q.audio !== null
            && (!text(q.audio, 500) || !/^\.\/audio\/[a-z0-9_-]+\.(mp3|m4a|wav)$/i.test(q.audio)))
          || (section.skill === "listen" && !text(q.script))) throw new Error(`Thiếu nội dung hợp lệ ở phần ${where}.`);
      if (section.skill === "write") {
        if (!text(q.sample) || !Array.isArray(q.rubric) || !q.rubric.length || q.rubric.length > 8
            || !q.rubric.every(item => text(item, 400))) throw new Error(`Thiếu bài mẫu hoặc tiêu chí ở phần ${where}.`);
        const validRange = q.length === undefined || (Array.isArray(q.length) && q.length.length === 2
          && q.length.every(value => Number.isInteger(value) && value > 0 && value <= 3000)
          && q.length[0] <= q.length[1]);
        if (!validRange || (q.blanks !== undefined && q.blanks !== 2)
            || (q.number !== undefined && ![51, 52, 53, 54].includes(q.number))) {
          throw new Error(`Yêu cầu bài viết không hợp lệ ở phần ${where}.`);
        }
      } else if (!Array.isArray(q.choices) || q.choices.length !== 4 || new Set(q.choices).size !== 4
          || !q.choices.every(item => text(item, 500)) || !q.choices.includes(q.answer)) {
        throw new Error(`Đáp án không hợp lệ ở phần ${where}.`);
      }
      if (q.points !== undefined && (!Number.isInteger(q.points) || q.points < 1 || q.points > 100)) {
        throw new Error(`Điểm câu hỏi không hợp lệ ở phần ${where}.`);
      }
      if (q.chart !== undefined && (!text(q.chart?.title, 160) || !Array.isArray(q.chart.rows) ||
          !q.chart.rows.length || q.chart.rows.length > 10 || !q.chart.rows.every(row =>
            Array.isArray(row) && row.length === 2 && row.every(value => text(value, 100))))) {
        throw new Error(`Bảng dữ liệu không hợp lệ ở phần ${where}.`);
      }
    }
  }
  return paper;
}

const el = (tag, text, css) => {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (css) node.className = css;
  return node;
};

function button(label, action) {
  const node = el("button", label, "secondary");
  node.type = "button";
  node.onclick = action;
  return node;
}

function dataTable(chart) {
  const table = el("table", "", "exam-data");
  table.append(el("caption", chart.title));
  const body = el("tbody");
  for (const [label, value] of chart.rows) {
    const row = el("tr");
    const key = el("th", label);
    key.scope = "row";
    row.append(key, el("td", value));
    body.append(row);
  }
  table.append(body);
  return table;
}

function characterCount(text) {
  return [...text.trim().normalize("NFC").replace(/\r?\n/g, "")].length;
}

export async function mountTopik(root, read, write) {
  const builtIn = await Promise.all([
    ["sample", "./topik-sample.json"], ["level3", "./topik-level3.json"], ["writing", "./topik-writing.json"]
  ].map(async ([id, url]) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error("Chưa tải được đề mẫu.");
    return { id, data: validatePaper(await response.json()) };
  }));
  const area = root.querySelector("#topik-area");
  const status = root.querySelector("#topik-status");
  const imported = () => read().topikPapers ?? [];
  const draft = () => read().topikDraft;
  const history = () => read().topikHistory ?? [];
  const papers = () => [...builtIn, ...imported()];
  const paperById = id => papers().find(paper => paper.id === id)?.data;
  let screen = "menu";
  let busy = false;
  let timer;
  let visitedAt = Date.now();
  let selectedPaper = "sample";

  function stopTimer() { clearInterval(timer); }

  function switchTo(name) {
    stopTimer();
    screen = name;
    area.replaceChildren();
  }

  async function change(control, action) {
    if (busy) return;
    busy = true;
    if (control) control.disabled = true;
    try {
      await action();
      status.textContent = "";
    } catch (error) {
      status.textContent = error.message || "Chưa lưu được. Hãy thử lại.";
    } finally {
      if (control) control.disabled = false;
      busy = false;
    }
  }

  function menu() {
    switchTo("menu");
    const active = draft();
    if (!paperById(selectedPaper)) selectedPaper = "sample";
    if (active && paperById(active.paperId)) {
      area.append(button("Làm tiếp bài đang lưu", () => { visitedAt = Date.now(); take(); }),
        button("Bỏ bài đang làm", event => {
          if (window.confirm("Bỏ lượt làm đang lưu?")) change(event.currentTarget, async () => {
            await write({ topikDraft: null });
            menu();
          });
        }));
    }
    const select = el("select");
    select.id = "topik-paper";
    const label = el("label", "Chọn đề");
    label.htmlFor = select.id;
    for (const { id, data } of papers()) {
      const option = el("option", data.title);
      option.value = id;
      select.append(option);
    }
    select.value = selectedPaper;
    const filters = el("div", "", "card sources");
    select.onchange = () => { selectedPaper = select.value; renderFilters(); };
    area.append(label, select, filters);
    renderFilters();

    const records = el("article", "", "card sources");
    records.append(el("h2", "Tiến bộ qua các lần luyện"));
    for (const item of [...history()].reverse().slice(0, 10)) {
      const row = el("div");
      const scoreLabel = item.summary.replace("điểm quy đổi", "điểm quy đổi theo bản cũ");
      row.append(el("p", `${item.title} · ${new Date(item.ended).toLocaleDateString("vi-VN")} · ${scoreLabel}`));
      if (item.percent !== null) {
        const progress = el("progress");
        progress.max = 100;
        progress.value = item.percent;
        progress.setAttribute("aria-label", `Tỷ lệ điểm trắc nghiệm ${item.percent}%`);
        row.append(progress);
      }
      records.append(row);
    }
    if (!history().length) records.append(el("p", "Kết quả sẽ hiện sau khi bạn nộp bài."));
    area.append(records);

    function renderFilters() {
      const paper = paperById(selectedPaper);
      const duration = el("p", paper.sections.map(section =>
        `${skills[section.skill]} ${section.questions.length} câu · ${section.minutes} phút`).join("  /  "), "muted");
      const skill = el("select");
      const topic = el("select");
      function option(selectNode, value, title) {
        const node = el("option", title);
        node.value = value;
        selectNode.append(node);
      }
      option(skill, "", "Toàn bộ đề");
      for (const section of paper.sections) option(skill, section.skill, skills[section.skill]);
      function topics() {
        topic.replaceChildren();
        option(topic, "", "Mọi chủ đề");
        const options = paper.sections.filter(section => !skill.value || section.skill === skill.value)
          .flatMap(section => section.questions.map(question => question.topic));
        for (const name of new Set(options)) option(topic, name, name);
      }
      skill.onchange = topics;
      topics();
      skill.setAttribute("aria-label", "Kỹ năng");
      topic.setAttribute("aria-label", "Chủ đề");
      const timed = el("input");
      timed.type = "checkbox";
      const timeLabel = el("label");
      timeLabel.append(timed, " Tính giờ");
      const start = button("Bắt đầu", event => change(event.currentTarget, async () => {
        if (draft()) throw new Error("Hãy làm tiếp hoặc bỏ bài đang lưu trước.");
        const started = Date.now();
        const sections = paper.sections.filter(section => !skill.value || section.skill === skill.value);
        const timedMinutes = sections.reduce((total, section) => {
          const match = section.questions.filter(q => !topic.value || q.topic === topic.value).length;
          return total + (match ? Math.ceil(section.minutes * match / section.questions.length) : 0);
        }, 0);
        await write({ topikDraft: {
          paperId: selectedPaper, skill: skill.value, topic: topic.value, index: 0,
          deadline: timed.checked ? started + timedMinutes * 60000 : null,
          answers: {}, times: {}, flags: [],
          questionCounts: Object.fromEntries(paper.sections.map(section => [section.skill, section.questions.length]))
        } });
        visitedAt = Date.now();
        take();
      }));
      start.disabled = Boolean(active);
      filters.replaceChildren(duration, skill, topic, timeLabel, start);
    }
  }

  function entries(run) {
    // Giữ thứ tự và số câu của bài đang làm khi một bộ tích hợp được mở rộng.
    const previousCounts = run.paperId === "sample" ? { listen: 10, read: 10 }
      : run.paperId === "level3" ? { listen: 3, read: 4, write: 1 } : {};
    const counts = run.questionCounts ?? previousCounts;
    return paperById(run.paperId).sections.flatMap(section =>
      (!run.skill || section.skill === run.skill) ? section.questions.slice(0, counts[section.skill] ?? section.questions.length).flatMap((question, i) =>
        (!run.topic || question.topic === run.topic) ? [{ ...question, skill: section.skill, key: `${section.skill}-${i}` }] : []
      ) : []);
  }

  function take(scroll = true) {
    const run = draft();
    if (!run) { menu(); return; }
    const questions = entries(run);
    const currentIndex = Math.min(run.index, questions.length - 1);
    const q = questions[currentIndex];
    if (!q) { status.textContent = "Bài đang lưu không còn câu phù hợp. Hãy bỏ bài để bắt đầu lại."; menu(); return; }
    switchTo("take");
    const clock = el("p", "", "muted");
    const head = el("h2", `${skills[q.skill]} · Câu ${q.number ?? `${currentIndex + 1}/${questions.length}`}`);
    const card = el("article", "", "card sources");
    card.append(el("h3", q.prompt));
    if (q.passage) card.append(el("p", q.passage, "exam-passage"));
    if (q.chart) card.append(dataTable(q.chart));
    if (q.skill === "listen") {
      card.append(button("Nghe câu hỏi", async event => {
        const control = event.currentTarget;
        control.disabled = true;
        try {
          if (q.audio) {
            try { await playKorean({ text: q.script, audio: q.audio }); return; }
            catch { /* Thử giọng máy khi thiếu tệp âm thanh. */ }
          }
          await playKoreanDialogue(q.script);
        }
        catch {
          status.textContent = run.deadline === null ? "Chưa có giọng đọc phù hợp. Bạn có thể mở lời thoại để luyện."
            : "Chưa có giọng đọc phù hợp. Lời thoại sẽ có ở phần lời giải.";
        }
        finally { control.disabled = false; }
      }));
      const transcript = el("details");
      transcript.append(el("summary", "Xem lời thoại để luyện"), el("p", q.script));
      if (run.deadline === null) card.append(transcript);
    }

    const fields = [];
    const getWriting = () => fields.map(field => q.blanks ? field.value.replace(/[\r\n]+/g, " ") : field.value).join("\n");
    if (q.skill === "write") {
      const saved = run.answers[q.key] ?? "";
      const count = el("p", "", "muted");
      const labels = q.blanks === 2 ? ["Ô ㉠", "Ô ㉡"] : ["Bài viết của bạn"];
      const parts = q.blanks === 2 ? saved.split("\n") : [saved];
      for (const [index, label] of labels.entries()) {
        const field = el("textarea");
        field.rows = q.blanks ? 2 : 8;
        field.maxLength = q.blanks ? 400 : 3000;
        field.setAttribute("aria-label", label);
        field.value = parts[index] ?? "";
        fields.push(field);
        card.append(el("p", label), field);
      }
      function saveWriting() {
        const value = getWriting();
        write(state => state.topikDraft === null || state.topikDraft?.paperId !== run.paperId ? {} : {
          topikDraft: { ...state.topikDraft, answers: { ...state.topikDraft.answers, [q.key]: value } }
        }).catch(() => { status.textContent = "Chưa lưu được bài viết."; });
      }
      function updateCount() {
        count.textContent = `${characterCount(getWriting())} ký tự tham khảo · mục tiêu ${q.length.join("–")}`;
      }
      for (const field of fields) {
        field.onchange = saveWriting;
        if (q.length) field.oninput = updateCount;
      }
      if (q.length) { updateCount(); card.append(count); }
    } else {
      const list = el("div", "", "exam-options");
      for (const choice of q.choices) {
        const control = button(choice, event => change(event.currentTarget, async () => {
          if (expired(draft())) { await submit(true); return; }
          await saveCurrent({ [q.key]: choice });
          take(false);
        }));
        control.setAttribute("aria-pressed", String(run.answers[q.key] === choice));
        list.append(control);
      }
      card.append(list);
    }

    function expired(current) { return current?.deadline !== null && Date.now() >= current?.deadline; }

    function patchCurrent(current, changes = {}) {
      const now = Math.min(Date.now(), current.deadline ?? Infinity);
      const spent = Math.max(0, now - visitedAt);
      return {
        ...current,
        answers: { ...current.answers, ...(fields.length ? { [q.key]: getWriting() } : {}), ...changes },
        times: { ...current.times, [q.key]: (current.times[q.key] ?? 0) + spent }
      };
    }

    async function saveCurrent(changes = {}, next = currentIndex) {
      await write(state => ({ topikDraft: { ...patchCurrent(state.topikDraft, changes), index: next } }));
      visitedAt = Date.now();
    }

    async function submit(auto = false) {
      const done = patchCurrent(draft());
      const paper = paperById(done.paperId);
      const result = score(questions, done);
      await write(state => ({ topikDraft: null, topikHistory: [...(state.topikHistory ?? []).slice(-19), {
        title: paper.title, ended: Date.now(), summary: result.summary, percent: result.percent
      }] }));
      showResult(result, questions, done, auto);
    }

    function move(index) {
      return async event => change(event.currentTarget, async () => {
        if (expired(draft())) { await submit(true); return; }
        await saveCurrent({}, index);
        take();
      });
    }

    const actions = el("div", "", "actions");
    const flag = button(run.flags.includes(q.key) ? "Bỏ đánh dấu" : "Đánh dấu xem lại", event =>
      change(event.currentTarget, async () => {
        if (expired(draft())) { await submit(true); return; }
        const flags = run.flags.includes(q.key) ? run.flags.filter(key => key !== q.key) : [...run.flags, q.key];
        await write(state => ({ topikDraft: { ...patchCurrent(state.topikDraft), flags } }));
        visitedAt = Date.now();
        take(false);
      }));
    const prev = button("Câu trước", move(currentIndex - 1));
    const next = button("Câu sau", move(currentIndex + 1));
    prev.disabled = currentIndex === 0;
    next.disabled = currentIndex === questions.length - 1;
    const grid = el("div", "", "exam-grid");
    for (const [i, item] of questions.entries()) {
      const jump = button(String(i + 1) + (run.flags.includes(item.key) ? " ⚑" : ""), move(i));
      jump.setAttribute("aria-label", `Câu ${i + 1}${run.flags.includes(item.key) ? " đã đánh dấu" : ""}${run.answers[item.key] ? " đã trả lời" : ""}`);
      if (i === currentIndex) jump.setAttribute("aria-current", "step");
      grid.append(jump);
    }
    actions.append(prev, next, flag, button("Nộp bài", event => {
      if (window.confirm("Nộp bài và xem kết quả?")) change(event.currentTarget, () => submit(expired(draft())));
    }), button("Tạm rời", event => change(event.currentTarget, async () => {
      if (expired(draft())) { await submit(true); return; }
      await saveCurrent();
      menu();
    })));
    const navigation = el("details", "", "card sources");
    navigation.append(el("summary", "Danh sách câu"), grid);
    area.append(head, clock, card, actions, navigation);
    if (scroll) { head.tabIndex = -1; head.focus(); }

    function tick() {
      if (run.deadline === null) { clock.textContent = "Không giới hạn giờ"; return; }
      const seconds = Math.max(0, Math.ceil((run.deadline - Date.now()) / 1000));
      clock.textContent = `Còn ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
      if (!seconds && !busy) change(null, () => submit(true));
    }

    timer = setInterval(tick, 1000);
    tick();
  }

  function score(questions, run) {
    const results = [];
    for (const [skill, name] of Object.entries(skills)) {
      const subset = questions.filter(q => q.skill === skill);
      if (!subset.length) continue;
      if (skill === "write") { results.push({ name, writing: true }); continue; }
      const total = subset.reduce((sum, q) => sum + (q.points ?? 1), 0);
      const points = subset.reduce((sum, q) => sum + (run.answers[q.key] === q.answer ? (q.points ?? 1) : 0), 0);
      const correct = subset.filter(q => run.answers[q.key] === q.answer).length;
      results.push({ name, points, total, correct, count: subset.length });
    }
    const numeric = results.filter(item => !item.writing);
    const points = numeric.reduce((sum, item) => sum + item.points, 0);
    const total = numeric.reduce((sum, item) => sum + item.total, 0);
    const percent = total ? Math.round(points * 100 / total) : null;
    const summary = total ? `${points}/${total} điểm bài luyện · ${percent}%` : "Viết · tự đối chiếu";
    return { results, summary, percent };
  }

  function showResult(result, questions, run, auto) {
    switchTo("result");
    const heading = el("h2", auto ? "Hết giờ · Đã nộp bài" : "Kết quả");
    area.append(heading, el("p", result.summary));
    for (const item of result.results) area.append(el("p", `${item.name} · ${item.writing
      ? "Tự đối chiếu bài viết" : `${item.correct}/${item.count} câu đúng · ${item.points}/${item.total} điểm bài luyện`}`));
    questions.forEach((q, i) => {
      const details = el("details", "", "card sources");
      const picked = run.answers[q.key];
      const outcome = q.skill === "write" ? "Tự đối chiếu" : picked === q.answer ? "Đúng" : picked ? "Sai" : "Bỏ trống";
      details.append(el("summary", `Câu ${q.number ?? i + 1} · ${outcome} · ${Math.round((run.times[q.key] ?? 0) / 1000)} giây`), el("p", q.prompt));
      if (q.passage || q.script) details.append(el("p", q.passage ?? q.script, "exam-passage"));
      if (q.chart) details.append(dataTable(q.chart));
      details.append(el("p", `Bài làm của bạn · ${picked || "Bỏ trống"}`, "exam-passage"));
      if (q.skill === "write") {
        if (q.length) details.append(el("p", `Bài làm có ${characterCount(picked ?? "")} ký tự tham khảo · mục tiêu ${q.length.join("–")}`));
        details.append(el("p", `Bài mẫu · ${q.sample}`, "exam-passage"));
        const rubric = el("ul");
        for (const criterion of q.rubric) rubric.append(el("li", criterion));
        details.append(rubric);
      } else {
        details.append(el("p", `Đáp án · ${q.answer}`));
      }
      details.append(el("p", q.explanation));
      area.append(details);
    });
    area.append(button("Về khu luyện TOPIK", menu));
    heading.tabIndex = -1;
    if (!root.hidden) heading.focus();
  }

  const picker = root.querySelector("#topik-file");
  picker.onchange = async () => {
    const [file] = picker.files;
    picker.value = "";
    if (!file) return;
    if (file.size > 256 * 1024) { status.textContent = "Đề JSON giới hạn 256 KB."; return; }
    let saved = false;
    await change(null, async () => {
      const data = validatePaper(JSON.parse(await file.text()));
      const id = crypto.randomUUID();
      await write(state => {
        if ((state.topikPapers ?? []).length >= 10) throw new Error("Bộ đề đã đạt giới hạn 10 tệp nhập.");
        return { topikPapers: [...(state.topikPapers ?? []), { id, data }] };
      });
      selectedPaper = id;
      saved = true;
      if (screen === "menu") menu();
    });
    if (saved) status.textContent = "Đã nhập đề vào máy.";
  };
  menu();
  return (reset = false) => {
    if (reset || screen === "menu") { menu(); return; }
    if (screen === "take" && !busy) take(false);
  };
}
