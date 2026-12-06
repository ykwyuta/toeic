'use strict';

(async function () {
  const $ = (id) => document.getElementById(id);
  const EXAMS = {
    m01: { label: '第1回', title: 'リーディング模擬試験 第1回（100問）', url: './r1/exam.json', mode: 'reading-mock-01' },
    m02: { label: '第2回', title: 'リーディング模擬試験 第2回（100問）', url: './m02/r1/exam.json', mode: 'reading-mock-02' },
    m03: { label: '第3回', title: 'リーディング模擬試験 第3回（100問）', url: './m03/r1/exam.json', mode: 'reading-mock-03' },
    m04: { label: '第4回', title: 'リーディング模擬試験 第4回（100問）', url: './m04/r1/exam.json', mode: 'reading-mock-04' }
  };
  const paramExam = new URLSearchParams(location.search).get('exam');
  const examKey = EXAMS[paramExam] ? paramExam : 'm01';
  const examConfig = EXAMS[examKey];
  const STORAGE_KEY = `toeic-reading-${examKey}-r1`;
  const DURATION_SEC = 75 * 60;

  if ($('exam-title')) $('exam-title').textContent = examConfig.title;
  const activeSwitch = $('switch-' + examKey);
  if (activeSwitch) {
    activeSwitch.style.background = '#fff';
    activeSwitch.style.color = '#102439';
    activeSwitch.setAttribute('aria-current', 'page');
  }

  let sets = [];
  let allItems = [];
  let currentIndex = 0;
  let answers = {};
  let submitted = false;
  let remainingSec = DURATION_SEC;
  let timerId = null;

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (saved && typeof saved === 'object') {
        answers = saved.answers && typeof saved.answers === 'object' ? saved.answers : {};
        submitted = Boolean(saved.submitted);
        if (typeof saved.remainingSec === 'number' && saved.remainingSec >= 0) {
          remainingSec = saved.remainingSec;
        }
        if (typeof saved.currentIndex === 'number') {
          currentIndex = saved.currentIndex;
        }
      }
    } catch {
      // Ignore storage errors
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        answers,
        submitted,
        remainingSec,
        currentIndex
      }));
    } catch {
      // Ignore storage errors
    }
  }

  function formatTime(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function updateTimerUI() {
    const pill = $('timer-pill');
    pill.textContent = `残り ${formatTime(remainingSec)}`;
    pill.classList.toggle('timer-warn', remainingSec <= 300 && !submitted);
    $('timer-toggle').textContent = timerId ? '一時停止' : 'タイマー開始';
    $('timer-toggle').disabled = submitted || remainingSec === 0;
  }

  function stopTimer() {
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
    updateTimerUI();
  }

  function startTimer() {
    if (timerId || submitted || remainingSec <= 0) return;
    timerId = setInterval(() => {
      remainingSec = Math.max(0, remainingSec - 1);
      updateTimerUI();
      saveState();
      if (remainingSec === 0) {
        stopTimer();
        submitExam();
      }
    }, 1000);
    updateTimerUI();
  }

  function updateProgress() {
    const count = allItems.filter((it) => Boolean(answers[it.id])).length;
    $('progress-pill').textContent = `回答済み ${count} / ${allItems.length}`;
  }

  function setLabel(s) {
    const first = s.items[0].number;
    const last = s.items[s.items.length - 1].number;
    const range = first === last ? `Q${first}` : `Q${first}–${last}`;
    const docCount = s.passages ? s.passages.length : 0;
    const docNote = s.part === 7 && docCount > 1 ? `（${docCount}文書）` : '';
    return `Part ${s.part} · ${range}${docNote}`;
  }

  function renderPassage(p, showJa) {
    const card = document.createElement('article');
    card.className = 'doc-card';

    const meta = document.createElement('p');
    meta.className = 'doc-meta';
    meta.textContent = p.type ? p.type.replace(/-/g, ' ') : 'document';
    card.append(meta);

    if (p.title) {
      const h = document.createElement('p');
      h.className = 'doc-title';
      h.lang = 'en';
      h.textContent = p.title;
      card.append(h);
    }

    if (p.header && typeof p.header === 'object') {
      const hdr = document.createElement('div');
      hdr.className = 'doc-header';
      hdr.lang = 'en';
      for (const [k, v] of Object.entries(p.header)) {
        const row = document.createElement('div');
        const label = document.createElement('strong');
        label.textContent = k.charAt(0).toUpperCase() + k.slice(1) + ': ';
        row.append(label, document.createTextNode(String(v)));
        hdr.append(row);
      }
      card.append(hdr);
    }

    const segs = p.segments || [];
    const tableSegs = p.table ? segs.filter((s) => Array.isArray(s.cells)) : [];
    const otherSegs = p.table ? segs.filter((s) => !Array.isArray(s.cells)) : segs;

    if (p.table && tableSegs.length) {
      const wrap = document.createElement('div');
      wrap.className = 'doc-table-wrap';
      const table = document.createElement('table');
      table.className = 'doc-table';
      table.lang = 'en';
      if (Array.isArray(p.table.columns)) {
        const thead = document.createElement('thead');
        const tr = document.createElement('tr');
        p.table.columns.forEach((col) => {
          const th = document.createElement('th');
          th.textContent = col;
          tr.append(th);
        });
        thead.append(tr);
        table.append(thead);
      }
      const tbody = document.createElement('tbody');
      tableSegs.forEach((row) => {
        const tr = document.createElement('tr');
        row.cells.forEach((cell) => {
          const td = document.createElement('td');
          td.textContent = cell;
          tr.append(td);
        });
        tbody.append(tr);
      });
      table.append(tbody);
      wrap.append(table);
      card.append(wrap);
    }

    const isChat = p.type === 'text-message-chain' || p.type === 'online-chat';
    otherSegs.forEach((seg) => {
      const el = document.createElement('p');
      el.className = isChat ? 'chat-line' : 'doc-seg';
      el.lang = 'en';
      if (seg.speaker) {
        const sp = document.createElement('span');
        sp.className = 'chat-speaker';
        sp.textContent = seg.speaker + (seg.time ? ` (${seg.time})` : '') + ':';
        el.append(sp, document.createTextNode(' ' + (seg.text || '')));
      } else {
        el.textContent = seg.text || '';
      }
      card.append(el);
    });

    if (showJa) {
      const ja = document.createElement('div');
      ja.className = 'doc-ja';
      const jaTitle = document.createElement('strong');
      jaTitle.textContent = '【日本語訳】';
      ja.append(jaTitle);
      if (p.titleTranslationJa) {
        const t = document.createElement('p');
        t.textContent = p.titleTranslationJa;
        ja.append(t);
      }
      if (p.headerTranslationJa && typeof p.headerTranslationJa === 'object') {
        const h = document.createElement('p');
        h.textContent = Object.values(p.headerTranslationJa).join(' / ');
        ja.append(h);
      }
      segs.forEach((seg) => {
        if (seg.translationJa) {
          const line = document.createElement('p');
          line.style.margin = '.3rem 0';
          line.textContent = seg.translationJa;
          ja.append(line);
        }
      });
      card.append(ja);
    }

    return card;
  }

  function renderReview(item, picked) {
    const isCorrect = picked === item.answerId;
    const box = document.createElement('div');
    box.className = 'review-box';

    const head = document.createElement('p');
    head.className = isCorrect ? 'status-ok' : 'status-ng';
    head.textContent = isCorrect
      ? `正解（${item.answerId}）`
      : `不正解（あなたの回答: ${picked || '未回答'} / 正答: ${item.answerId}）`;
    box.append(head);

    if (item.translationJa && item.translationJa.text) {
      const tr = document.createElement('p');
      tr.textContent = '日本語訳: ' + item.translationJa.text;
      box.append(tr);
    }

    if (item.explanationJa) {
      const exp = document.createElement('p');
      exp.textContent = '解説: ' + item.explanationJa;
      box.append(exp);
    }

    if (item.choiceExplanationsJa) {
      const ul = document.createElement('ul');
      item.choices.forEach((c) => {
        const li = document.createElement('li');
        li.textContent = `${c.id}. ${c.text}: ${item.choiceExplanationsJa[c.id] || ''}`;
        ul.append(li);
      });
      box.append(ul);
    }

    if (Array.isArray(item.vocabulary) && item.vocabulary.length) {
      const vWrap = document.createElement('div');
      vWrap.className = 'vocab-list';
      item.vocabulary.forEach((v) => {
        const chip = document.createElement('span');
        chip.className = 'vocab-chip';
        chip.textContent = `${v.term}: ${v.meaningJa}`;
        vWrap.append(chip);
      });
      box.append(vWrap);
    }

    return box;
  }

  function renderSet(index) {
    currentIndex = Math.max(0, Math.min(sets.length - 1, index));
    saveState();

    const s = sets[currentIndex];
    $('set-select').value = String(currentIndex);
    const isFirst = currentIndex === 0;
    const isLast = currentIndex === sets.length - 1;
    $('prev-set').disabled = isFirst;
    $('prev-set-bottom').disabled = isFirst;
    $('next-set').disabled = isLast;
    $('next-set-bottom').disabled = isLast;

    document.querySelectorAll('[data-jump-part]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(Number(btn.dataset.jumpPart) === s.part));
    });

    const pArea = $('passages-area');
    pArea.replaceChildren(...(s.passages || []).map((p) => renderPassage(p, submitted)));

    const onlyWrong = submitted && $('filter-wrong').checked;
    const qArea = $('questions-area');
    const visibleItems = onlyWrong
      ? s.items.filter((it) => answers[it.id] !== it.answerId)
      : s.items;

    if (onlyWrong && visibleItems.length === 0) {
      const msg = document.createElement('p');
      msg.textContent = 'このセットに誤答・未回答の問題はありません。';
      qArea.replaceChildren(msg);
    } else {
      qArea.replaceChildren(...visibleItems.map((item) => {
        const fs = document.createElement('fieldset');
        const picked = answers[item.id] || '';
        if (submitted) {
          fs.className = picked === item.answerId ? 'is-correct' : 'is-wrong';
        }

        const legend = document.createElement('legend');
        legend.lang = 'en';
        legend.textContent = `Q${item.number}. ${item.stem}`;
        fs.append(legend);

        item.choices.forEach((c) => {
          const label = document.createElement('label');
          label.lang = 'en';
          const input = document.createElement('input');
          input.type = 'radio';
          input.name = item.id;
          input.value = c.id;
          input.checked = picked === c.id;
          input.disabled = submitted;
          input.addEventListener('change', () => {
            answers[item.id] = c.id;
            updateProgress();
            saveState();
          });
          label.append(input, ` ${c.id}. ${c.text}`);
          fs.append(label);
        });

        if (submitted) {
          fs.append(renderReview(item, picked));
        }
        return fs;
      }));
    }

    $('set-container').hidden = false;
  }

  function renderScorePanel() {
    if (!submitted) {
      $('result-panel').hidden = true;
      return;
    }
    const byPart = { 5: [0, 0], 6: [0, 0], 7: [0, 0] };
    let totalOk = 0;
    for (const s of sets) {
      for (const it of s.items) {
        byPart[s.part][1]++;
        if (answers[it.id] === it.answerId) {
          byPart[s.part][0]++;
          totalOk++;
        }
      }
    }
    const cards = [
      ['合計', `${totalOk} / ${allItems.length}`],
      ['Part 5', `${byPart[5][0]} / ${byPart[5][1]}`],
      ['Part 6', `${byPart[6][0]} / ${byPart[6][1]}`],
      ['Part 7', `${byPart[7][0]} / ${byPart[7][1]}`]
    ];
    $('score-grid').replaceChildren(...cards.map(([label, val]) => {
      const d = document.createElement('div');
      d.className = 'score-card';
      const s = document.createElement('strong');
      s.textContent = val;
      d.append(document.createTextNode(label), s);
      return d;
    }));
    $('result-panel').hidden = false;
  }

  function submitExam() {
    if (submitted) return;
    stopTimer();
    submitted = true;
    saveState();

    const nowIso = new Date().toISOString();
    const logEntries = [];
    for (const s of sets) {
      for (const it of s.items) {
        if (!answers[it.id]) continue;
        logEntries.push({
          itemId: it.id,
          setId: s.setId,
          part: s.part,
          skill: it.skill,
          difficulty: it.difficulty || 'medium',
          isCorrect: answers[it.id] === it.answerId,
          answeredAt: nowIso,
          mode: examConfig.mode
        });
      }
    }
    if (logEntries.length && window.ToeicAdaptive && typeof window.ToeicAdaptive.recordAttempts === 'function') {
      window.ToeicAdaptive.recordAttempts(logEntries);
    }

    $('submit-exam').disabled = true;
    renderScorePanel();
    renderSet(currentIndex);
    $('result-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  loadState();

  try {
    const res = await fetch(examConfig.url);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const exam = await res.json();
    sets = exam.parts.flatMap((p) => p.sets);
    allItems = sets.flatMap((s) => s.items);
  } catch {
    $('load-status').textContent = '問題データを読み込めませんでした。ページを再読み込みしてください。';
    return;
  }

  $('load-status').textContent = '';
  const setSelect = $('set-select');
  sets.forEach((s, idx) => {
    setSelect.add(new Option(setLabel(s), String(idx)));
  });

  setSelect.addEventListener('change', () => renderSet(Number(setSelect.value)));
  $('prev-set').addEventListener('click', () => renderSet(currentIndex - 1));
  $('next-set').addEventListener('click', () => renderSet(currentIndex + 1));
  $('prev-set-bottom').addEventListener('click', () => { renderSet(currentIndex - 1); window.scrollTo({ top: 0, behavior: 'smooth' }); });
  $('next-set-bottom').addEventListener('click', () => { renderSet(currentIndex + 1); window.scrollTo({ top: 0, behavior: 'smooth' }); });

  document.querySelectorAll('[data-jump-part]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const part = Number(btn.dataset.jumpPart);
      const idx = sets.findIndex((s) => s.part === part);
      if (idx >= 0) renderSet(idx);
    });
  });

  $('timer-toggle').addEventListener('click', () => {
    if (timerId) stopTimer();
    else startTimer();
  });

  $('submit-exam').addEventListener('click', () => {
    const unanswered = allItems.length - allItems.filter((it) => Boolean(answers[it.id])).length;
    if (unanswered > 0 && !confirm(`未回答の問題が ${unanswered} 問あります。このまま採点して復習モードに切り替えますか？`)) {
      return;
    }
    submitExam();
  });

  $('reset-exam').addEventListener('click', () => {
    if (!confirm('回答とタイマーをリセットして最初からやり直しますか？')) return;
    stopTimer();
    answers = {};
    submitted = false;
    remainingSec = DURATION_SEC;
    currentIndex = 0;
    $('submit-exam').disabled = false;
    $('filter-wrong').checked = false;
    saveState();
    updateProgress();
    updateTimerUI();
    renderScorePanel();
    renderSet(0);
  });

  $('filter-wrong').addEventListener('change', () => renderSet(currentIndex));

  if (submitted) $('submit-exam').disabled = true;
  updateProgress();
  updateTimerUI();
  renderScorePanel();
  renderSet(currentIndex);
})();
