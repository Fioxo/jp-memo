'use strict';

// ============================================================================
// State
// ============================================================================
const state = {
  decks: [],            // [{name, category, description, cards:[{id,jp,kana,...}]}]
  progress: {},         // key -> {ease, interval, reps, due, lapses, last}
  selected: new Set(),  // selected deck names
  jlptFilter: new Set(['N5', 'N4', 'N3', 'N2', 'N1', '専門']),
  posFilter: 'all',     // all | 名詞 | する動詞 | 動詞 | 形容詞 | カタカナ語
  mode: 'flash',        // flash | quiz | type
  session: null
};

const NEW_PER_SESSION = 20;   // max brand-new cards introduced per session
const DAY = 24 * 60 * 60 * 1000;
const JLPT_LEVELS = ['N5', 'N4', 'N3', 'N2', 'N1', '専門'];

const cardLevel = c => (c.jlpt && JLPT_LEVELS.includes(c.jlpt)) ? c.jlpt : '専門';
function matchPos(c) {
  if (state.posFilter === 'all') return true;
  if (state.posFilter === '形容詞') return c.pos === 'い形容詞' || c.pos === 'な形容詞';
  return c.pos === state.posFilter;
}
const tagLine = c => `${c.deck}　${cardLevel(c)} ・ ${c.pos || '—'}`;

const DECK_ICON = {
  'design': 'cat-design', 'art-university': 'cat-design', 'graphic': 'cat-design', 'color-material': 'cat-design',
  'hara': 'cat-hara', 'hara2': 'cat-hara',
  'life': 'cat-life',
  'jlpt-n5': 'cat-jlpt', 'jlpt-n4': 'cat-jlpt', 'jlpt-n3': 'cat-jlpt', 'jlpt-n2': 'cat-jlpt', 'jlpt-n1': 'cat-jlpt',
  'std-jp': 'cat-book'
};
const deckIcon = d => `assets/${DECK_ICON[d.category] || 'cat-design'}.png`;

const $ = sel => document.querySelector(sel);
const $$ = sel => Array.from(document.querySelectorAll(sel));

const cardKey = (deckName, card) => `${deckName}::${card.id}`;
const defaultSRS = () => ({ ease: 2.5, interval: 0, reps: 0, due: 0, lapses: 0, last: 0 });

// ============================================================================
// Init
// ============================================================================
async function init() {
  applyTheme(localStorage.getItem('theme') || 'light');
  state.decks = await window.api.loadDecks();
  state.progress = await window.api.loadProgress();

  if (!state.decks.length) {
    $('#deckList').innerHTML =
      '<p class="deck-meta">単語データが見つかりません。<code>data/</code> に JSON か CSV を置いてください。</p>';
    hideSplash();
    return;
  }
  state.decks.forEach(d => state.selected.add(d.name));
  renderHome();
  bindEvents();
  hideSplash();
}

function hideSplash() {
  const s = document.getElementById('splash');
  if (!s) return;
  setTimeout(() => {
    s.classList.add('gone');
    setTimeout(() => s.remove(), 500);
  }, 650);
}

// ============================================================================
// SRS (simplified SM-2)
// ============================================================================
function applySRS(key, grade) {
  const p = state.progress[key] || defaultSRS();
  const q = { again: 2, hard: 3, good: 4, easy: 5 }[grade];
  const now = Date.now();

  if (q < 3) {
    p.reps = 0;
    p.lapses = (p.lapses || 0) + 1;
    p.interval = 0;
    p.due = now + 60 * 1000;            // reappear within the session (~1 min)
  } else {
    if (p.reps === 0) p.interval = grade === 'easy' ? 2 : 1;
    else if (p.reps === 1) p.interval = grade === 'hard' ? 3 : 6;
    else {
      const mult = grade === 'hard' ? 1.2 : grade === 'easy' ? p.ease * 1.3 : p.ease;
      p.interval = Math.max(1, Math.round(p.interval * mult));
    }
    p.reps += 1;
    p.due = now + p.interval * DAY;
  }
  p.ease = Math.min(3.0, Math.max(1.3, p.ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))));
  p.last = now;
  state.progress[key] = p;
  saveProgress();
}

let saveTimer = null;
function saveProgress() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => window.api.saveProgress(state.progress), 300);
}

// ============================================================================
// Deck helpers
// ============================================================================
function activeCards() {
  const out = [];
  for (const d of state.decks) {
    if (!state.selected.has(d.name)) continue;
    for (const c of d.cards) out.push({ ...c, deck: d.name, category: d.category, key: cardKey(d.name, c) });
  }
  return out;
}

// Active cards passing the JLPT + POS filters (used for stats and session queue).
function filteredCards() {
  return activeCards().filter(c => state.jlptFilter.has(cardLevel(c)) && matchPos(c));
}

function deckStats(deck) {
  const now = Date.now();
  let due = 0, learned = 0, fresh = 0;
  for (const c of deck.cards) {
    const p = state.progress[cardKey(deck.name, c)];
    if (!p || p.reps === 0 && p.due === 0) fresh++;
    else if (p.due <= now) due++;
    if (p && p.reps >= 1) learned++;
  }
  return { total: deck.cards.length, due, learned, fresh };
}

// ============================================================================
// Home rendering
// ============================================================================
function renderHome() {
  // aggregate stats over the filtered scope (selected decks + JLPT/POS filters)
  const scope = filteredCards();
  const now = Date.now();
  let due = 0, learned = 0, fresh = 0;
  for (const c of scope) {
    const p = state.progress[c.key];
    if (!p || p.reps === 0 && p.due === 0) fresh++;
    else if (p.due <= now) due++;
    if (p && p.reps >= 1) learned++;
  }

  $('#statsRow').innerHTML = `
    <div class="stat"><div class="stat-num">${scope.length}</div><div class="stat-label">対象語</div></div>
    <div class="stat"><div class="stat-num accent">${due}</div><div class="stat-label">復習待ち</div></div>
    <div class="stat"><div class="stat-num">${fresh}</div><div class="stat-label">未学習</div></div>
    <div class="stat"><div class="stat-num">${learned}</div><div class="stat-label">習得済み</div></div>`;

  // empty state when the current selection/filter yields no words
  const empty = scope.length === 0;
  $('#emptyState').classList.toggle('hidden', !empty);
  $('#startBtn').disabled = empty;
  $('#startBtn').style.opacity = empty ? '0.45' : '';

  $('#deckList').innerHTML = state.decks.map(d => {
    const s = deckStats(d);
    const on = state.selected.has(d.name);
    return `
      <div class="deck-item ${on ? 'on' : ''}" data-deck="${escapeAttr(d.name)}">
        <div class="deck-check">${on ? '✓' : ''}</div>
        <img class="deck-icon" src="${deckIcon(d)}" alt="" />
        <div class="deck-info">
          <div class="deck-name">${escapeHtml(d.name)}</div>
          <div class="deck-meta">${d.cards.length}語 ・ 習得 ${s.learned}${d.description ? ' ・ ' + escapeHtml(d.description) : ''}</div>
        </div>
        <div class="deck-due">${s.due ? '復習 ' + s.due : ''}</div>
      </div>`;
  }).join('');
}

// ============================================================================
// Events
// ============================================================================
function bindEvents() {
  $('#deckList').addEventListener('click', e => {
    const item = e.target.closest('.deck-item');
    if (!item) return;
    const name = item.dataset.deck;
    if (state.selected.has(name)) state.selected.delete(name);
    else state.selected.add(name);
    renderHome();
  });

  $('#modeGrid').addEventListener('click', e => {
    const card = e.target.closest('.mode-card');
    if (!card) return;
    state.mode = card.dataset.mode;
    $$('.mode-card').forEach(c => c.classList.toggle('selected', c === card));
  });

  $('#jlptChips').addEventListener('click', e => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    const lvl = chip.dataset.lvl;
    if (state.jlptFilter.has(lvl)) state.jlptFilter.delete(lvl);
    else state.jlptFilter.add(lvl);
    chip.classList.toggle('on', state.jlptFilter.has(lvl));
    renderHome();
  });

  $('#posSelect').addEventListener('change', e => {
    state.posFilter = e.target.value;
    renderHome();
  });

  $('#startBtn').addEventListener('click', startSession);
  $('#backBtn').addEventListener('click', goHome);
  $('#themeBtn').addEventListener('click', () =>
    applyTheme(document.body.classList.contains('dark') ? 'light' : 'dark'));

  // Flashcard
  $('#revealBtn').addEventListener('click', revealFlash);
  $('#gradeRow').addEventListener('click', e => {
    const b = e.target.closest('.grade-btn');
    if (b) gradeFlash(b.dataset.grade);
  });
  $('#flashSpeak').addEventListener('click', () => speak(state.session?.current?.jp));

  // Quiz
  $('#quizNext').addEventListener('click', nextQuiz);
  $('#quizSpeak').addEventListener('click', () => speak(state.session?.current?.jp));

  // Typing
  $('#typeCheck').addEventListener('click', checkType);
  $('#typeNext').addEventListener('click', nextType);
  $('#typeSpeak').addEventListener('click', () => speak(state.session?.current?.jp));
  $('#typeInput').addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); checkType(); }
  });

  // Done
  $('#doneAgain').addEventListener('click', startSession);
  $('#doneHome').addEventListener('click', goHome);

  document.addEventListener('keydown', onKey);
}

function onKey(e) {
  if (state.mode === 'flash' && !$('#flashView').classList.contains('hidden')) {
    if (e.code === 'Space') { e.preventDefault(); flashFlipped ? null : revealFlash(); }
    if (flashFlipped && ['1', '2', '3', '4'].includes(e.key)) {
      gradeFlash(['again', 'hard', 'good', 'easy'][+e.key - 1]);
    }
  } else if (state.mode === 'quiz' && !$('#quizView').classList.contains('hidden')) {
    if (['1', '2', '3', '4'].includes(e.key) && !quizAnswered) selectChoice(+e.key - 1);
    if (e.key === 'Enter' && quizAnswered) nextQuiz();
  } else if (state.mode === 'type' && !$('#typeView').classList.contains('hidden')) {
    if (e.key === 'Enter' && typeChecked) nextType();
  }
}

// ============================================================================
// View switching
// ============================================================================
function show(viewId) {
  $$('.view').forEach(v => v.classList.add('hidden'));
  $('#' + viewId).classList.remove('hidden');
  $('#backBtn').classList.toggle('hidden', viewId === 'home');
}

function goHome() {
  state.session = null;
  renderHome();
  show('home');
}

// ============================================================================
// Session engine
// ============================================================================
function buildQueueFrom(cards) {
  const now = Date.now();
  const due = [], fresh = [];
  for (const c of cards) {
    const p = state.progress[c.key];
    if (!p || p.reps === 0 && p.due === 0) fresh.push(c);
    else if (p.due <= now) due.push(c);
  }
  shuffle(due); shuffle(fresh);
  const queue = [...due, ...fresh.slice(0, NEW_PER_SESSION)];
  shuffle(queue);
  return queue;
}

function startSession() {
  if (!state.selected.size) { alert('単語帳を1つ以上選んでください。'); return; }
  const scope = filteredCards();
  if (!scope.length) { alert('条件に合う単語がありません。フィルターを見直してください。'); return; }
  let queue = buildQueueFrom(scope);
  if (!queue.length) {
    // nothing due & no new — practice the whole filtered scope
    const all = [...scope];
    shuffle(all);
    queue = all.slice(0, 30);
  }
  // distractor pool spans all selected decks for richer quiz choices
  state.session = { queue, reviewed: 0, correct: 0, total: queue.length, pool: activeCards() };
  state.session.startCount = state.session.queue.length;

  if (state.mode === 'flash') { show('flashView'); nextFlash(); }
  else if (state.mode === 'quiz') { show('quizView'); nextQuiz(true); }
  else { show('typeView'); nextType(true); }
}

function sessionProgress() {
  const s = state.session;
  const done = s.startCount - s.queue.length;
  return { done, total: s.startCount };
}

function updateProgressBar(fillId, countId) {
  const { done, total } = sessionProgress();
  const pct = total ? Math.min(100, (done / total) * 100) : 0;
  $('#' + fillId).style.width = pct + '%';
  $('#' + countId).textContent = `${done} / ${total}`;
}

function finishSession() {
  const s = state.session;
  let summary = `${s.reviewed} 語を復習しました。`;
  if (state.mode !== 'flash') {
    const rate = s.reviewed ? Math.round((s.correct / s.reviewed) * 100) : 0;
    summary = `${s.reviewed} 問中 ${s.correct} 問正解（正答率 ${rate}%）`;
  }
  $('#doneSummary').textContent = summary;
  show('doneView');
}

// ============================================================================
// Flashcard mode
// ============================================================================
let flashFlipped = false;

function nextFlash() {
  const s = state.session;
  if (!s.queue.length) return finishSession();
  s.current = s.queue[0];
  flashFlipped = false;
  const c = s.current;
  $('#flashCat').textContent = tagLine(c);
  $('#flashJp').textContent = c.jp;
  $('#flashKana').textContent = c.kana;
  $('#flashMeaning').textContent = c.meaning;
  $('#flashExample').textContent = c.example || '';
  $('#flashExampleMean').textContent = c.exampleMeaning || '';
  $('#flashBack').classList.add('hidden');
  $('#flashControls').classList.remove('hidden');
  $('#gradeRow').classList.add('hidden');
  updateProgressBar('flashProgress', 'flashCount');
}

function revealFlash() {
  flashFlipped = true;
  $('#flashBack').classList.remove('hidden');
  $('#flashControls').classList.add('hidden');
  $('#gradeRow').classList.remove('hidden');
}

function gradeFlash(grade) {
  if (!flashFlipped) return;
  const s = state.session;
  const card = s.queue.shift();
  applySRS(card.key, grade);
  s.reviewed++;
  if (grade === 'again') {
    const pos = Math.min(s.queue.length, 3);
    s.queue.splice(pos, 0, card);   // requeue within session
  }
  nextFlash();
}

// ============================================================================
// Quiz mode
// ============================================================================
let quizAnswered = false;

function nextQuiz(first) {
  const s = state.session;
  if (!first) { /* advance handled by caller shift */ }
  if (!s.queue.length) return finishSession();
  s.current = s.queue[0];
  quizAnswered = false;
  const c = s.current;
  $('#quizCat').textContent = tagLine(c);
  $('#quizJp').textContent = c.jp;
  $('#quizKana').textContent = c.kana;
  $('#quizNext').classList.add('hidden');

  const choices = buildChoices(c);
  $('#quizChoices').innerHTML = choices.map((ch, i) => `
    <button class="choice-btn" data-i="${i}">
      <span class="num">${i + 1}</span><span>${escapeHtml(ch.meaning)}</span>
    </button>`).join('');
  $$('#quizChoices .choice-btn').forEach(b =>
    b.addEventListener('click', () => selectChoice(+b.dataset.i)));
  s.choices = choices;
  updateProgressBar('quizProgress', 'quizCount');
}

function buildChoices(correct) {
  const pool = state.session.pool.filter(c => c.meaning && c.meaning !== correct.meaning);
  shuffle(pool);
  const distractors = [];
  const seen = new Set([correct.meaning]);
  for (const c of pool) {
    if (seen.has(c.meaning)) continue;
    seen.add(c.meaning);
    distractors.push(c);
    if (distractors.length === 3) break;
  }
  const choices = [correct, ...distractors];
  shuffle(choices);
  return choices;
}

function selectChoice(i) {
  if (quizAnswered) return;
  const s = state.session;
  const choice = s.choices[i];
  if (!choice) return;
  quizAnswered = true;
  const correct = choice.meaning === s.current.meaning;
  const btns = $$('#quizChoices .choice-btn');
  btns.forEach((b, j) => {
    b.disabled = true;
    if (s.choices[j].meaning === s.current.meaning) b.classList.add('correct');
    else if (j === i) b.classList.add('wrong');
  });
  applySRS(s.current.key, correct ? 'good' : 'again');
  s.reviewed++;
  if (correct) s.correct++;
  else {
    const pos = Math.min(s.queue.length, 3);
    s.queue.splice(pos, 0, s.current);
  }
  s.queue.shift();
  $('#quizNext').classList.remove('hidden');
}

// ============================================================================
// Typing mode
// ============================================================================
let typeChecked = false;

function nextType(first) {
  const s = state.session;
  if (!s.queue.length) return finishSession();
  s.current = s.queue[0];
  typeChecked = false;
  const c = s.current;
  $('#typeCat').textContent = tagLine(c);
  $('#typeJp').textContent = c.jp;
  $('#typeMeaning').textContent = c.meaning;
  const input = $('#typeInput');
  input.value = '';
  input.disabled = false;
  $('#typeFeedback').classList.add('hidden');
  $('#typeCheck').classList.remove('hidden');
  $('#typeNext').classList.add('hidden');
  updateProgressBar('typeProgress', 'typeCount');
  setTimeout(() => input.focus(), 30);
}

function checkType() {
  if (typeChecked) return;
  const s = state.session;
  const ans = normalizeKana($('#typeInput').value);
  if (!ans) return;
  typeChecked = true;
  const target = normalizeKana(s.current.kana);
  const correct = ans === target;
  const fb = $('#typeFeedback');
  fb.classList.remove('hidden', 'ok', 'ng');
  if (correct) {
    fb.classList.add('ok');
    fb.textContent = '正解！ ' + s.current.kana;
  } else {
    fb.classList.add('ng');
    fb.innerHTML = '不正解　正しい読み： <span class="ans">' + escapeHtml(s.current.kana) + '</span>';
  }
  $('#typeInput').disabled = true;
  applySRS(s.current.key, correct ? 'good' : 'again');
  s.reviewed++;
  if (correct) s.correct++;
  else {
    const pos = Math.min(s.queue.length, 3);
    s.queue.splice(pos, 0, s.current);
  }
  s.queue.shift();
  $('#typeCheck').classList.add('hidden');
  $('#typeNext').classList.remove('hidden');
  $('#typeNext').focus();
}

// ============================================================================
// Utilities
// ============================================================================
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Katakana -> Hiragana, strip spaces/punct, for lenient reading comparison.
function normalizeKana(str) {
  return (str || '')
    .trim()
    .replace(/[ァ-ヶ]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0x60))
    .replace(/[\s・･ー〜~、。]/g, '')
    .toLowerCase();
}

function speak(text) {
  if (!text || !window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'ja-JP';
  u.rate = 0.9;
  window.speechSynthesis.speak(u);
}

function applyTheme(theme) {
  document.body.classList.toggle('dark', theme === 'dark');
  $('#themeBtn').textContent = theme === 'dark' ? '☀️' : '🌙';
  localStorage.setItem('theme', theme);
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function escapeAttr(s) { return escapeHtml(s); }

init();
