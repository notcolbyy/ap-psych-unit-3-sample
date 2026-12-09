'use strict';
const $ = id => document.getElementById(id);
function node(tag, text, cls) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (cls) el.className = cls;
  return el;
}
function button(text, click, cls) {
  const el = node('button', text, cls);
  el.type = 'button';
  el.addEventListener('click', click);
  return el;
}
function shuffle(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; --i) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
const themeKey = 'study-guide:theme';
let storedTheme;
try { storedTheme = localStorage.getItem(themeKey); } catch {}
if (['auto', 'light', 'dark'].includes(storedTheme)) $('theme').value = storedTheme;
document.documentElement.dataset.theme = $('theme').value;
$('theme').addEventListener('change', () => {
  document.documentElement.dataset.theme = $('theme').value;
  try { localStorage.setItem(themeKey, $('theme').value); } catch {}
});
let content, key, progress, persisted = true;
let mode = 'glossary', deck = [], cardIndex = 0, round = null;
const roundSize = 10;
const blank = () => ({seen: [], known: [], missed: [], hideKnown: false, answered: 0, correct: 0});
function restore() {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    if (value && Array.isArray(value.seen) && Number.isSafeInteger(value.answered) &&
        Number.isSafeInteger(value.correct) && value.answered >= value.correct && value.correct >= 0) {
      const ids = new Set(content.terms.map(t => t.id));
      const valid = new Set(allQuizItems().map(q => q.id));
      const keep = (list, allowed) => Array.isArray(list) ? [...new Set(list.filter(id => allowed.has(id)))] : [];
      return {...value, hideKnown: value.hideKnown === true, seen: keep(value.seen, ids), known: keep(value.known, ids), missed: keep(value.missed, valid)};
    }
  } catch { persisted = false; }
  return blank();
}
function stats() {
  $('stats').textContent = progress.seen.length + ' of ' + content.terms.length + ' terms reviewed · ' + progress.known.length + ' marked Got it · ' +
    progress.correct + ' of ' + progress.answered + ' quiz answers correct' +
    (progress.answered ? ' (' + Math.round(100 * progress.correct / progress.answered) + '%)' : '') +
    ' · ' + progress.missed.length + ' to review';
  $('storage-note').textContent = persisted ? 'Saved on this browser. No account needed.' : 'Browser storage is unavailable. Progress lasts until you close or reload this page.';
}
function save() {
  try { localStorage.setItem(key, JSON.stringify(progress)); persisted = true; } catch { persisted = false; }
  stats();
}
const filtered = items => items.filter(item => $('topic').value === 'all' || item.topic === $('topic').value);
function termGroups(items, target) {
  target.replaceChildren();
  for (const topic of content.topics) {
    const group = items.filter(t => t.topic === topic.id);
    if (!group.length) continue;
    const section = node('section', undefined, 'group');
    const list = node('dl');
    section.append(node('h3', topic.id + '  ' + topic.title), list);
    for (const item of group) {
      const row = node('div', undefined, 'term');
      row.append(node('dt', item.term), node('dd', item.definition));
      list.append(row);
    }
    target.append(section);
  }
}
function glossary() {
  const query = $('search').value.trim().toLowerCase();
  const matches = filtered(content.terms).filter(item => (item.term+' '+item.definition).toLowerCase().includes(query));
  $('matches').textContent = matches.length ? matches.length + (matches.length === 1 ? ' term' : ' terms') : 'No matching terms. Try another search or topic.';
  termGroups(matches, $('terms'));
}
function cards(moveFocus = false) {
  const panel = $('card-body');
  panel.replaceChildren();
  if (!deck.length) {
    const pool = filtered(content.terms);
    const status = node('h3', pool.length ? 'Deck complete' : 'No flashcards for this topic');
    status.tabIndex = -1;
    panel.append(status);
    if (cardsInTopic().length) panel.append(button('Restart deck', () => resetDeck(true), 'primary'));
    else if (pool.length && progress.hideKnown) panel.append(node('p', 'All cards in this topic are marked Got it. Uncheck the filter to study them again.'));
    if (moveFocus) status.focus();
    return;
  }
  const item = deck[cardIndex];
  const title = node('h3', item.term);
  title.tabIndex = -1;
  const definition = node('p', item.definition);
  const example = node('p', item.example || '', 'subtle');
  definition.hidden = example.hidden = true;
  const actions = node('div', undefined, 'actions');
  const reveal = button('Show answer', () => {
    definition.hidden = !definition.hidden;
    example.hidden = definition.hidden || !item.example;
    got.hidden = again.hidden = definition.hidden;
    reveal.textContent = definition.hidden ? 'Show answer' : 'Hide answer';
    reveal.setAttribute('aria-expanded', String(!definition.hidden));
    if (!definition.hidden && !progress.seen.includes(item.id)) { progress.seen.push(item.id); save(); }
  }, 'primary');
  definition.id = 'card-answer'; definition.setAttribute('aria-live', 'polite');
  reveal.setAttribute('aria-controls', definition.id);
  reveal.setAttribute('aria-expanded', 'false');
  const go = step => { cardIndex = (cardIndex + step + deck.length) % deck.length; cards(true); };
  const grade = known => {
    const [current] = deck.splice(cardIndex, 1);
    progress.known = progress.known.filter(id => id !== current.id);
    if (known) progress.known.push(current.id);
    else deck.push(current);
    cardIndex %= deck.length || 1;
    save();
    cards(true);
  };
  const got = button('Got it', () => grade(true), 'primary');
  const again = button('Again', () => grade(false));
  got.hidden = again.hidden = true;
  actions.append(reveal, got, again, button('Previous', () => go(-1)), button('Next', () => go(1)));
  panel.append(node('p', 'Card ' + (cardIndex + 1) + ' of ' + deck.length, 'subtle'), title, definition, example, actions);
  if (moveFocus) title.focus();
}
function cardsInTopic() {
  const items = filtered(content.terms);
  return progress.hideKnown ? items.filter(t => !progress.known.includes(t.id)) : items;
}
function resetDeck(moveFocus = false) { deck = shuffle(cardsInTopic()); cardIndex = 0; cards(moveFocus); }
function vocabQuestion(t, reverse) {
  const field = reverse ? 'definition' : 'term';
  const same = shuffle(content.terms.filter(x => x.id !== t.id && x.topic === t.topic));
  const other = shuffle(content.terms.filter(x => x.id !== t.id && x.topic !== t.topic));
  const distractors = [...new Set([...same, ...other].map(x => x[field]).filter(x => x !== t[field]))].slice(0, 3);
  if (distractors.length < 3) return null;
  const options = shuffle([t[field], ...distractors]);
  return {question: (reverse ? 'Which definition fits this term? ' : 'Which term fits this definition? ') + t[reverse ? 'term' : 'definition'],
    options, answer: options.indexOf(t[field]), explanation: t.term + ': ' + t.definition};
}
function allQuizItems() {
  return [
    ...content.questions.map(q => ({id:q.id, topic:q.topic, scenario:q})),
    ...content.terms.flatMap(t => [false,true].map(reverse => ({id:t.id+':'+reverse, topic:t.topic, t, reverse})))
  ];
}
function beginQuiz(moveFocus = false, review = false) {
  if (review) $('quiz-kind').value = 'missed';
  const kind = $('quiz-kind').value;
  const eligible = filtered(allQuizItems()).filter(item =>
    kind === 'mixed' || (kind === 'missed' ? progress.missed.includes(item.id) :
      kind === 'scenario' ? !!item.scenario : !!item.t));
  let picked = shuffle(eligible).slice(0, roundSize);
  if (kind === 'mixed') {
    const scenarios = shuffle(eligible.filter(x => x.scenario));
    const vocab = shuffle(eligible.filter(x => x.t));
    const first = [...scenarios.slice(0, 5), ...vocab.slice(0, 5)];
    picked = shuffle([...first, ...shuffle([...scenarios.slice(5), ...vocab.slice(5)]).slice(0, roundSize - first.length)]);
  }
  const questions = picked.flatMap(item => {
    if (item.scenario) {
      const q = item.scenario;
      const choices = shuffle(q.options.map((label, i) => ({label, correct:i === q.answer})));
      return [{...q, id:item.id, options:choices.map(x => x.label), answer:choices.findIndex(x => x.correct)}];
    }
    const q = vocabQuestion(item.t, item.reverse);
    return q ? [{...q, id:item.id}] : [];
  });
  round = {questions,index:0,correct:0};
  quiz(moveFocus);
}
function quiz(moveFocus = false) {
  const panel = $('quiz-body');
  panel.replaceChildren();
  const total = round.questions.length;
  if (round.index >= total) {
    const missedMode = $('quiz-kind').value === 'missed';
    const title = node('h3', total ? 'Round complete' : missedMode ? 'Nothing to review here' : 'No questions in this set');
    title.tabIndex = -1;
    panel.append(title);
    if (total) {
      const actions = node('div', undefined, 'actions');
      actions.append(button('Start a new round', () => beginQuiz(true), 'primary'));
      if (filtered(allQuizItems()).some(q => progress.missed.includes(q.id))) actions.append(button('Review missed questions', () => beginQuiz(true, true)));
      panel.append(node('p', round.correct + ' of ' + total + ' correct (' + Math.round(100 * round.correct / total) + '%).'), actions);
    } else panel.append(node('p', missedMode ? 'Missed answers show up here. Try a quiz or change your topic.' : 'Change the topic or question type.'));
    if (moveFocus) title.focus();
    return;
  }
  const current = round.questions[round.index];
  const title = node('h3', current.question);
  title.tabIndex = -1;
  const choices = node('div', undefined, 'choices');
  const answer = node('p'); answer.tabIndex = -1;
  const next = button(round.index + 1 === total ? 'See score' : 'Next question', () => { round.index++; quiz(true); }, 'primary');
  next.hidden = true;
  let answered = false;
  current.options.forEach((option, index) => {
    choices.append(button(option, () => {
      if (answered) return;
      answered = true;
      const correct = index === current.answer;
      progress.answered++;
      if (correct) {
        progress.correct++;
        round.correct++;
        progress.missed = progress.missed.filter(id => id !== current.id);
      } else if (!progress.missed.includes(current.id)) progress.missed.push(current.id);
      save();
      [...choices.children].forEach((choice, i) => {
        choice.disabled = true;
        if (i === current.answer) choice.dataset.result = 'correct';
        else if (i === index) choice.dataset.result = 'wrong';
      });
      answer.textContent = (correct ? 'Correct. ' : 'Not quite. The answer is ' + current.options[current.answer] + '. ') + current.explanation;
      next.hidden = false;
      answer.focus();
    }));
  });
  panel.append(node('p', 'Question ' + (round.index + 1) + ' of ' + total, 'subtle'), title, choices, answer, next);
  if (moveFocus) title.focus();
}
function selectMode(nextMode) {
  mode = nextMode;
  document.querySelectorAll('[data-mode]').forEach(control => control.setAttribute('aria-pressed', String(control.dataset.mode === mode)));
  ['glossary','cards','quiz'].forEach(id => { $(id).hidden = id !== mode; });
}
function valid(data) {
  if (!data || !['id','subject','unit','title'].every(x => typeof data[x] === 'string' && data[x]) ||
      !['pageTitle','description','footer'].every(x => data[x] === undefined || typeof data[x] === 'string') ||
      !Array.isArray(data.topics) || !Array.isArray(data.terms) || !Array.isArray(data.questions)) return false;
  const validIds = items => items.every(x => x && typeof x.id === 'string' && x.id) && new Set(items.map(x => x.id)).size === items.length;
  if (![data.topics,data.terms,data.questions].every(validIds)) return false;
  const topics = new Set(data.topics.map(t => t.id));
  return data.topics.every(t => typeof t.title === 'string') &&
    data.terms.every(t => topics.has(t.topic) && typeof t.term === 'string' && typeof t.definition === 'string') &&
    data.questions.every(q => topics.has(q.topic) && typeof q.question === 'string' && typeof q.explanation === 'string' &&
      Array.isArray(q.options) && q.options.length >= 2 && q.options.every(x => typeof x === 'string') &&
      new Set(q.options).size === q.options.length && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length);
}
function start() {
  content = window.GUIDE;
  if (!valid(content)) throw new Error('content format');
  key = 'study-guide:v1:' + content.id;
  progress = restore();
  $('hide-known').checked = progress.hideKnown;
  $('hide-known').addEventListener('change', () => {
    progress.hideKnown = $('hide-known').checked;
    save(); resetDeck();
  });
  document.title = content.pageTitle || content.title + ' | ' + content.subject;
  document.querySelector('meta[name="description"]').content = content.description ?? '';
  $('footer-text').textContent = content.footer ?? '';
  $('brand').textContent = content.subject;
  $('unit').textContent = content.unit;
  $('title').textContent = content.title;
  $('summary').textContent = content.topics.length + ' topics · ' + content.terms.length + ' key terms · ' + content.questions.length + ' scenarios';
  $('topic').append(new Option('All topics','all'));
  for (const t of content.topics) $('topic').append(new Option(t.id + ' ' + t.title,t.id));
  const refresh = () => {
    glossary(); resetDeck(); beginQuiz();
  };
  for (const b of document.querySelectorAll('[data-mode]')) b.addEventListener('click', () => selectMode(b.dataset.mode));
  $('topic').addEventListener('change', refresh);
  $('search').addEventListener('input', glossary);
  $('quiz-kind').addEventListener('change', () => beginQuiz());
  $('reset').addEventListener('click', () => {
    progress = blank(); $('hide-known').checked = false; save(); refresh();
    $('reset').closest('details').open = false;
    $('reset').closest('details').querySelector('summary').focus();
  });
  const printable = $('print-guide');
  const printing = window.matchMedia('print');
  const preparePrint = () => { if (!printable.childElementCount) termGroups(content.terms, printable); };
  const clearPrint = () => printable.replaceChildren();
  window.addEventListener('beforeprint', preparePrint);
  window.addEventListener('afterprint', () => { if (!printing.matches) clearPrint(); });
  const onPrintMedia = event => event.matches ? preparePrint() : clearPrint();
  if (printing.addEventListener) printing.addEventListener('change', onPrintMedia);
  else if (printing.addListener) printing.addListener(onPrintMedia);
  if (printing.matches) preparePrint();
  refresh();
  stats();
  $('loading').hidden = true;
  $('intro').hidden = false;
  $('footer').hidden = !$('footer-text').textContent;
  $('guide').hidden = false;
}
try { start(); } catch { $('loading').textContent = 'The guide could not load. Check that content.js is valid and next to index.html.'; }
