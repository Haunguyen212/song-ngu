import { playKorean, playKoreanDialogue } from "./speech.js";

const sources = {
  letters: "https://www.korean.go.kr/eng_hangeul/principle/001.html",
  pronunciation: "https://www.korean.go.kr/kornorms/regltn/regltnView.do?regltn_code=0002",
  sejong: "https://nuri.iksi.or.kr/front/cms/contents/layout2/learningsejong/detail.do?csCmsMastrSeq=15203&menuSn=649"
};
const learnerEntries = {
  "정류장": 62519, "짧다": 71363, "밝다": 62105, "박물관": 36677
};

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function button(label, action) {
  const node = element("button", label, "secondary");
  node.type = "button";
  node.onclick = action;
  return node;
}

function shuffled(values) {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function dialogueCard(dialogue, drill, status) {
  const card = element("article", "", "card lesson-dialogue");
  card.append(element("h3", dialogue.title));
  const script = dialogue.lines.map(([ko], index) => `${index % 2 ? "나" : "가"}: ${ko}`).join("\n");
  for (const [index, [ko]] of dialogue.lines.entries()) {
    const line = element("p", `${index % 2 ? "B" : "A"} · ${ko}`);
    line.lang = "ko";
    card.append(line);
  }
  card.append(button("Nghe hội thoại", async event => {
    const control = event.currentTarget;
    control.disabled = true;
    status.textContent = "";
    try { await playKoreanDialogue(script); }
    catch { status.textContent = "Chưa phát được giọng Hàn trên thiết bị này."; }
    finally { control.disabled = false; }
  }));
  const translation = element("details");
  translation.append(element("summary", "Xem nghĩa tiếng Việt"));
  dialogue.lines.forEach(([, vi], index) => translation.append(element("p", `${index % 2 ? "B" : "A"} · ${vi}`)));
  card.append(translation, element("h4", "Luyện nói"), element("p", dialogue.task));
  if (drill) card.append(writingPractice(drill));
  return card;
}

function writingPractice(drill) {
  const form = element("form", "", "lesson-writing");
  const label = element("label", drill.prompt);
  const answer = element("input");
  answer.type = "text";
  answer.lang = "ko";
  answer.inputMode = "text";
  answer.autocapitalize = "off";
  answer.autocomplete = "off";
  answer.spellcheck = false;
  answer.required = true;
  answer.maxLength = 120;
  answer.placeholder = "Nhập phần còn thiếu bằng Hangul";
  label.append(answer);
  const check = element("button", "Đối chiếu đáp án");
  check.type = "submit";
  const feedback = element("p", "", "muted");
  feedback.setAttribute("role", "status");
  const normalize = value => value.normalize("NFC").trim().replace(/\s+/g, " ").replace(/[.?!。？！]+$/u, "");
  form.onsubmit = event => {
    event.preventDefault();
    if (!normalize(answer.value)) { feedback.textContent = "Hãy nhập phần còn thiếu."; return; }
    const matches = normalize(answer.value) === normalize(drill.answer);
    feedback.textContent = matches ? `Khớp đáp án mẫu. ${drill.explanation}`
      : `Đáp án mẫu là ${drill.answer}. ${drill.explanation}`;
  };
  form.append(element("h4", "Tự viết"), label, check, feedback);
  return form;
}

export async function mountHangul(root, read, write, course = {}) {
  const sets = await Promise.all((course.files ?? ["./hangul.json"]).map(async path => {
    const response = await fetch(path);
    if (!response.ok) throw new Error("Thiếu dữ liệu bài học");
    return response.json();
  }));
  const lessons = sets.flat();
  const chapters = course.chapters ?? ["Đọc chữ cơ bản", "Ghép chữ và âm cuối", "Đọc thành tiếng"];
  let selected;

  const best = id => Math.max(0, ...(read()?.attempts?.[id] ?? []).map(attempt => attempt.score));
  const passed = id => Boolean(read()?.attempts?.[id]?.length) && best(id) >= (read()?.passMark ?? 70);
  const unlocked = index => read()?.unlocked?.includes(lessons[index].id) ||
    (index === 0 ? !course.prerequisite || passed(course.prerequisite) : passed(lessons[index - 1].id));

  function focus(node) {
    node.tabIndex = -1;
    node.focus({ preventScroll: true });
    node.scrollIntoView({ block: "start" });
  }

  function map() {
    selected = undefined;
    root.replaceChildren();
    const heading = element("h2", course.title ?? "Cấp 0 · Hangul");
    root.append(heading);
    const done = lessons.filter(lesson => passed(lesson.id)).length;
    root.append(element("p", `${done} / ${lessons.length} bài đạt · ${Math.round(done / lessons.length * 100)}%`, "muted"));
    for (const [index, name] of chapters.entries()) {
      const card = element("article", "", "card hangul-chapter");
      card.append(element("h3", name));
      const subset = lessons.filter(lesson => lesson.chapter === index + 1);
      for (const lesson of subset) {
        const lessonIndex = lessons.indexOf(lesson);
        const open = unlocked(lessonIndex);
        const label = passed(lesson.id) ? `Đạt · ${best(lesson.id)}%` : open ? "Có thể học" : "Đang khóa";
        const row = element("div", "", "hangul-row");
        const launch = button(`${lessonIndex + 1}. ${lesson.title} · ${label}`, () => openLesson(lesson));
        launch.disabled = !open;
        row.append(launch);
        if (!open) row.append(button("Mở thủ công", async event => {
          event.currentTarget.disabled = true;
          try {
            await write(state => ({ unlocked: [...new Set([...(state.unlocked ?? []), lesson.id])] }));
            map();
            focus(headingForMap());
          } catch {
            event.target.disabled = false;
            event.target.textContent = "Thử mở khóa lại";
          }
        }));
        card.append(row);
      }
      const id = (course.prefix ?? "") + "chapter-" + (index + 1);
      const review = button(`Tổng kết chương${read()?.attempts?.[id]?.length ? ` · Tốt nhất ${best(id)}%` : ""}`, () =>
        quiz(id, "Tổng kết · " + name, subset, map));
      review.disabled = !subset.every(lesson => passed(lesson.id));
      card.append(review);
      root.append(card);
    }
    const finalTitle = course.finalTitle ?? (!course.prefix ? "Kiểm tra cuối Cấp 0" : "");
    if (finalTitle) {
      const id = (course.prefix ?? "") + "final";
      const final = button(`${finalTitle}${read()?.attempts?.[id]?.length ? ` · Tốt nhất ${best(id)}%` : ""}`,
        () => quiz(id, finalTitle, lessons, map));
      final.disabled = !lessons.every(lesson => passed(lesson.id));
      root.append(final);
    }
  }

  function headingForMap() {
    return root.querySelector("h2");
  }

  function openLesson(lesson) {
    selected = lesson.id;
    const heading = element("h2", lesson.title);
    const pronunciation = lesson.reference === "pronunciation";
    const sejong = lesson.reference === "sejong";
    const source = element("a", sejong
      ? `Sejong Korean ${course.book?.toUpperCase() ?? "1A"} · Bài ${lessons.indexOf(lesson) + 1}, trang ${lesson.page}`
      : "Viện Quốc ngữ Quốc gia Hàn Quốc");
    source.href = course.source ?? sources[lesson.reference];
    source.target = "_blank";
    source.rel = "noopener noreferrer";
    const references = element("p", "Tham chiếu ");
    references.append(source, lesson.confidence === "medium" ? " · Độ tin cậy trung bình" : " · Độ tin cậy cao");
    const status = element("p", "", "muted");
    status.setAttribute("role", "status");
    root.replaceChildren(button("← Danh sách bài", () => { map(); focus(headingForMap()); }), heading,
      element("p", lesson.body), references, status);
    function addCard([written, reading, meaning], vocabulary) {
      const card = element("article", "", "card hangul-card");
      const term = element("strong", written, "hangul-letter");
      term.lang = "ko";
      const info = element("span", pronunciation ? `[${reading}] · ${meaning}` : [reading, meaning].filter(Boolean).join(" · "));
      const sample = pronunciation || sejong || lesson.id === "h12" ? written : reading;
      const listen = button("Nghe", async () => {
        status.textContent = "";
        try { await playKorean({ text: sample }); }
        catch { status.textContent = "Chưa phát được giọng Hàn trên thiết bị này."; }
      });
      card.append(term, info, listen);
      if (sejong) {
        const actions = element("div", "", "actions lesson-card-actions");
        if (vocabulary) {
          const learnerDict = element("a", "Từ điển Hàn–Việt ↗");
          learnerDict.href = learnerEntries[written]
            ? `https://krdict.korean.go.kr/vie/dicSearch/wordLinkViewPopup?ParaWordNo=${learnerEntries[written]}&nation=vie&nationCode=2`
            : "https://krdict.korean.go.kr/vie/mainAction";
          learnerDict.target = "_blank";
          learnerDict.rel = "noopener noreferrer";
          const lookup = element("a", "우리말샘 ↗");
          lookup.href = "https://opendict.korean.go.kr/search/searchResult?query=" + encodeURIComponent(written);
          lookup.target = "_blank";
          lookup.rel = "noopener noreferrer";
          const naver = element("a", "Naver ↗");
          naver.href = "https://korean.dict.naver.com/koendict/#/search?query=" + encodeURIComponent(written);
          naver.target = "_blank";
          naver.rel = "noopener noreferrer";
          actions.append(learnerDict, lookup, naver);
        }
        actions.append(flagContent(written, `${reading} · ${meaning}`, lesson.title));
        card.append(actions);
      }
      root.append(card);
    }
    if (sejong) {
      root.append(element("h3", "Từ vựng"));
      if (lesson.dialogue) root.append(element("p", "Dùng chữ Latin để gợi nhớ cách đọc. Để nghe nối âm và ngữ điệu, bấm Nghe bên cạnh chữ Hàn.", "muted"));
    }
    lesson.cards.forEach(card => addCard(card, true));
    if (sejong) {
      root.append(element("h3", "Ngữ pháp"));
      for (const [pattern, explanation] of lesson.grammar) {
        const card = element("article", "", "card");
        card.append(element("h4", pattern), element("p", explanation));
        root.append(card);
      }
      root.append(element("h3", "Ví dụ tự soạn"));
      lesson.examples.forEach(card => addCard(card, false));
      if (lesson.dialogue) root.append(dialogueCard(lesson.dialogue, lesson.questions.filter(q => q.type === "fill").at(-1), status));
    }
    const history = read().attempts?.[lesson.id] ?? [];
    if (history.length) {
      const details = element("details", "", "card");
      details.append(element("summary", "Lịch sử và lỗi sai"));
      for (const attempt of [...history].reverse()) {
        details.append(element("h3", `${new Date(attempt.at).toLocaleString("vi-VN")} · ${attempt.score}%`));
        for (const item of attempt.wrong) {
          details.append(element("p", `${item.prompt}. Bạn chọn ${item.chosen}. ${item.explanation}`));
        }
      }
      root.append(details);
    }
    root.append(button("Làm bài kiểm tra", () => quiz(lesson.id, lesson.title, [lesson], () => openLesson(lesson))));
    focus(heading);
  }

  function flagContent(item, context, lesson) {
    return button("Báo nội dung nghi sai", async event => {
      const control = event.currentTarget;
      control.disabled = true;
      try {
        await write(state => ({ flags: [...(state.flags ?? []).slice(-199), {
          item, context, lesson, at: new Date().toISOString()
        }] }));
        control.textContent = "Đã lưu vào Nghi vấn";
      } catch {
        control.textContent = "Thử lưu nghi vấn lại";
        control.disabled = false;
      }
    });
  }

  function questionBank(subset) {
    return subset.flatMap(lesson => {
      if (lesson.questions) {
      const [first, second] = shuffled(lesson.cards).slice(0, 2);
        return [...lesson.questions.map(q => ({ ...q, lesson: lesson.title,
          choices: q.type === "order" ? [] : shuffled([q.answer, ...q.options])
        })), {
          type: "match", lesson: lesson.title,
          prompt: `Ghép nghĩa theo thứ tự ${first[0]}, ${second[0]}`,
          answer: `${first[2]} | ${second[2]}`, options: [first[2], second[2]],
          explanation: `${first[0]} nghĩa là ${first[2]}. ${second[0]} nghĩa là ${second[2]}.`
        }];
      }
      const pronunciation = lesson.reference === "pronunciation";
      const meaningQuiz = lesson.id === "h12";
      const column = meaningQuiz ? 2 : 1;
      const pool = lesson.cards;
      return [false, true].flatMap(reverse => pool.map(card => {
        const given = reverse ? column : 0;
        const expected = reverse ? 0 : column;
        const label = meaningQuiz ? (reverse ? "Chọn từ tiếng Hàn" : "Chọn nghĩa tiếng Việt")
          : pronunciation ? (reverse ? "Chọn cách viết" : "Chọn cách đọc")
            : (reverse ? "Chọn chữ hoặc tổ hợp tạo âm tiết" : "Chọn âm tiết tương ứng");
        return {
          prompt: `${label} · ${card[given]}`,
          answer: card[expected],
          choices: shuffled([card[expected], ...shuffled(pool.filter(item => item !== card)).slice(0, 3).map(item => item[expected])]),
          explanation: `${card[0]} → ${card[1]} · ${card[2]}`
        };
      }));
    });
  }

  function quiz(id, title, subset, back) {
    selected = id;
    const pool = questionBank(subset);
    const questions = subset.length === 1 && subset[0].questions ? shuffled(pool) : subset.length === 1
      ? [...shuffled(pool.slice(0, pool.length / 2)).slice(0, 5), ...shuffled(pool.slice(pool.length / 2)).slice(0, 5)]
      : subset.flatMap(lesson => shuffled(questionBank([lesson])).slice(0, subset.length > 4 ? 1 : 3));
    const answers = [];
    root.replaceChildren();
    render();

    function render() {
      const heading = element("h2", title);
      const question = questions[answers.length];
      if (!question) { result(heading); return; }
      const card = element("article", "", "card");
      card.append(element("p", `Câu ${answers.length + 1} / ${questions.length}`), element("h3", question.prompt));
      const feedback = element("p", "", "muted");
      feedback.setAttribute("role", "status");
      const list = element("div", "", "hangul-options");
      function submit(choice) {
        list.querySelectorAll("button").forEach(item => { item.disabled = true; });
        answers.push({ ...question, chosen: choice });
        feedback.textContent = (choice === question.answer ? "Chính xác. " : `Đáp án đúng là ${question.answer}. `) + question.explanation;
        const next = button(answers.length === questions.length ? "Xem kết quả" : "Câu tiếp theo", render);
        card.append(next);
        next.focus();
      }
      if (question.type === "order" || question.type === "match") {
        const selection = element("p", "Chạm từng mục theo thứ tự.");
        const chosen = [];
        const options = shuffled(question.options).map(option => button(option, event => {
          chosen.push(option);
          selection.textContent = chosen.join(" · ");
          event.currentTarget.disabled = true;
          check.disabled = chosen.length !== question.options.length;
        }));
        const check = button("Kiểm tra", () => submit(chosen.join(question.type === "match" ? " | " : " ")));
        check.disabled = true;
        list.append(selection, ...options, button("Xếp lại", () => {
          chosen.length = 0;
          selection.textContent = "Chạm từng mục theo thứ tự.";
          options.forEach(item => { item.disabled = false; });
          check.disabled = true;
        }), check);
      } else {
        list.append(...question.choices.map(choice => button(choice, () => submit(choice))));
      }
      if (question.script) {
        const playback = element("p", "", "muted");
        playback.setAttribute("role", "status");
        card.append(button("Nghe câu hỏi", async () => {
          try { await playKorean({ text: question.script }); }
          catch { playback.textContent = `Giọng Hàn chưa sẵn sàng. Lời thoại · ${question.script}`; }
        }), playback);
      }
      card.append(list, feedback);
      if (question.lesson) card.append(flagContent(question.prompt, question.explanation, question.lesson));
      root.replaceChildren(button("← Thoát bài kiểm tra", back), heading, card);
      focus(heading);
    }

    function result(heading) {
      const correct = answers.filter(answer => answer.chosen === answer.answer).length;
      const score = Math.floor(correct * 100 / answers.length);
      const wrong = answers.filter(answer => answer.chosen !== answer.answer)
        .map(({ prompt, chosen, answer, explanation }) => ({ prompt, chosen, answer, explanation }));
      const saved = element("p", "Đang lưu kết quả…", "muted");
      saved.setAttribute("role", "status");
      root.replaceChildren(heading, element("p", `${correct} / ${answers.length} câu đúng · ${score}%`),
        element("p", score >= (read().passMark ?? 70) ? "Đạt yêu cầu." : `Cần đạt ${read().passMark ?? 70}% để qua bài.`), saved);
      for (const item of wrong) {
        root.append(element("p", `${item.prompt}. Bạn chọn ${item.chosen}. Đáp án ${item.answer}. ${item.explanation}`, "card"));
      }
      root.append(button("Làm lại", () => quiz(id, title, subset, back)), button("← Danh sách bài", () => { map(); focus(headingForMap()); }));
      focus(heading);
      const attempt = { score, at: new Date().toISOString(), wrong };
      async function save() {
        try {
          await write(state => ({
            attempts: { ...state.attempts, [id]: [...(state.attempts?.[id] ?? []).slice(-19), attempt] }
          }));
          saved.textContent = "Đã lưu kết quả.";
        } catch {
          saved.replaceChildren(button("Chưa lưu được · Thử lại", save));
        }
      }
      save();
    }
  }

  map();
  return () => { if (!selected) map(); };
}
