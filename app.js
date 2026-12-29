'use strict';
/* 2027 버킷가챠. 설정 값은 config.js에 있다. */
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const STATUS = { done: '함', dropped: '안 하기로 함', change: '계획 변경' };
const KEYS = ['외계인', '눈송이', '마법사', '토끼', '별', '여우', '요정', '성', '고양이', '반짝이는 별', '설인', '사슴', '마법봉', '고슴도치', 'UFO', '버섯집', '새', '유니콘', '별 지팡이', '개구리', '큰 별', '다람쥐', '마법 모자', '백조', '날개 요정'];

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k in n && k !== 'style' ? n[k] = v : n.setAttribute(k, v);
  n.append(...kids.filter(k => k != null));
  return n;
};
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const dots = d => d.replaceAll('-', '.');
const today = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
const serial = n => 'NO.' + String(n).padStart(4, '0');
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- 저장 ---------- */
const blank = () => ({ version: 1, goals: [], receipts: [], nextSerial: 1, deleted: {} });
// u: 마지막으로 고친 시각, at: 만든 시각. 기기끼리 합칠 때 쓴다. 예전 기록에는 없어서 0으로 본다
const ms = n => Number.isFinite(n) && n > 0 ? n : 0;
const touch = o => { o.u = Math.max(Date.now(), o.u + 1); };
const isDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const okDue = s => isDate(s) && s >= CONFIG.dueMin && s <= CONFIG.dueMax;

function clean(raw) {
  if (!raw || !Array.isArray(raw.goals) || !Array.isArray(raw.receipts)) throw new Error('형식 오류');
  const s = blank(), tier = t => CONFIG.tiers.includes(t) ? t : 'N';
  s.receipts = raw.receipts.filter(r => r && r.id && typeof r.title === 'string').map(r => ({
    id: String(r.id), goalId: String(r.goalId), serial: Number(r.serial) || 0, title: r.title, tier: tier(r.tier),
    drawnAt: isDate(r.drawnAt) ? r.drawnAt : today(), dueDate: okDue(r.dueDate) ? r.dueDate : null,
    status: STATUS[r.status] ? r.status : 'none', memo: typeof r.memo === 'string' ? r.memo : '', torn: r.torn !== false, u: ms(r.u), at: ms(r.at),
  }));
  const ids = new Set(s.receipts.map(r => r.id));
  s.goals = raw.goals.filter(g => g && g.id && typeof g.title === 'string').map(g => ({
    id: String(g.id), title: g.title, tier: tier(g.tier), createdAt: g.createdAt || today(), receiptId: ids.has(g.receiptId) ? g.receiptId : null, u: ms(g.u), at: ms(g.at),
  }));
  s.nextSerial = Math.max(Number(raw.nextSerial) || 1, 1, ...s.receipts.map(r => r.serial + 1));
  for (const [id, t] of Object.entries(raw.deleted || {})) if (ms(t)) s.deleted[id] = t;
  return s;
}
function warn(msg) { $('alert').textContent = msg; $('alert').hidden = !msg; }
function load() {
  let text = null;
  try { text = localStorage.getItem(CONFIG.storageKey); }
  catch { warn('이 브라우저에서는 기록을 저장할 수 없어요. 창을 닫으면 내용이 사라집니다.'); return state || blank(); }
  if (!text) return blank();
  try { return clean(JSON.parse(text)); }
  catch {
    try { localStorage.setItem(CONFIG.storageKey + '-backup', text); } catch {}
    warn('저장된 기록을 읽지 못해 새로 시작합니다. 원본은 브라우저에 따로 남겨 두었어요.');
    return blank();
  }
}
// 화면이 붙잡고 있는 항목이 옛것이 되지 않도록 같은 객체에 새 내용을 덮어쓴다
function applyState(next) {
  for (const k of ['goals', 'receipts']) {
    const old = new Map(state[k].map(o => [o.id, o]));
    state[k] = next[k].map(o => old.has(o.id) ? Object.assign(old.get(o.id), o) : { ...o });
  }
  state.nextSerial = next.nextSerial; state.deleted = { ...next.deleted };
  if (current && !busy && !editId && !$('detail').open) render();
}
function save() { const ok = storeOnly(); Sync.touch(); return ok; }
function storeOnly() {
  try { localStorage.setItem(CONFIG.storageKey, JSON.stringify(state)); return true; }
  catch { warn('저장하지 못했어요. 브라우저 저장 공간이나 시크릿 모드를 확인해 주세요.'); return false; }
}
let state, current = null, busy = false; // busy: 출력이 끝날 때까지 다른 키를 막는다
let openId = null, editId = null, newTier = 'N';
state = load();
const receiptOf = id => state.receipts.find(r => r.id === id);
const waiting = () => state.receipts.find(r => !r.torn);

/* ---------- 영수증 ---------- */
function receipt(r) {
  const box = el('div', { className: 'receipt' },
    el('img', { className: 'base', src: `img/paper-${r.status}.webp`, alt: '' }),
    el('img', { className: 'cell', src: `img/tier-${r.tier}.webp`, alt: `등급 ${r.tier}` }),
    el('span', { className: 't r-date' }, dots(r.drawnAt)),
    el('span', { className: 't r-no' }, serial(r.serial)),
    el('span', { className: 't r-goal' }, el('span', {}, r.title)),
    el('span', { className: 't r-due' }, r.dueDate ? dots(r.dueDate) : 'SELECT DATE >'));
  return box;
}
// 긴 활동명은 두 줄 칸에 들어갈 때까지 글씨를 줄인다
function fit(box) {
  const g = box.querySelector('.r-goal'), t = g.firstChild;
  for (let fs = 62; fs >= 34; fs -= 2) {
    g.style.setProperty('--fs', fs);
    if (t.offsetHeight <= g.clientHeight + 1 && t.offsetWidth <= g.clientWidth + 1) break;
  }
}

/* ---------- LIST ---------- */
const nextTier = t => CONFIG.tiers[(CONFIG.tiers.indexOf(t) + 1) % CONFIG.tiers.length];
function setTierTag(b, t) { b.dataset.tier = t; b.setAttribute('aria-label', `등급 ${t}, 누르면 바뀜`); }

function renderList() {
  const ul = $('goals'); ul.textContent = '';
  if (!state.goals.length) ul.append(el('li', { className: 'empty' }, '버킷리스트를 작성하세요'));
  for (const g of [...state.goals].reverse()) {
    const r = g.receiptId && receiptOf(g.receiptId), li = el('li', { className: r ? 'drawn' : '' });
    const tag = el('button', { type: 'button', className: 'tier' }); setTierTag(tag, g.tier); ul.append(li);
    if (r) { tag.disabled = true; tag.setAttribute('aria-label', `등급 ${g.tier}`); }
    else tag.onclick = () => { g.tier = nextTier(g.tier); touch(g); setTierTag(tag, g.tier); save(); };
    if (editId === g.id) {
      const input = el('input', { type: 'text', value: g.title, maxLength: 40, 'aria-label': '내용 수정', enterKeyHint: 'done' });
      const form = el('form', { className: 'edit' }, input, el('button', { type: 'submit', className: 'ink' }, '저장'));
      form.onsubmit = e => {
        e.preventDefault(); const v = input.value.trim(); if (!v) return input.focus();
        // 이미 뽑은 항목이면 영수증과 BOARD에 적힌 이름도 함께 바꾼다
        if (v !== g.title) { for (const o of [g, ...receiptsOf(g)]) { o.title = v; touch(o); } save(); }
        editId = openId = null; renderList();
      };
      input.onkeydown = e => { if (e.key === 'Escape') { editId = null; renderList(); } };
      li.append(el('div', { className: 'row' }, tag, form)); input.focus(); continue;
    }
    const name = el('button', { type: 'button', className: 'name' }, g.title); name.dataset.goal = g.id;
    name.setAttribute('aria-expanded', openId === g.id);
    name.onclick = () => { openId = openId === g.id ? null : g.id; renderList(); $('goals').querySelector(`[data-goal="${g.id}"]`)?.focus({ preventScroll: true }); };
    li.append(el('div', { className: 'row' }, tag, name,
      r ? el('span', { className: 'no' }, serial(r.serial), el('b', {}, r.dueDate ? `${+r.dueDate.slice(5, 7)}월` : CONFIG.undatedLabel)) : null));
    if (openId !== g.id) continue;
    const button = (label, fn) => { const b = el('button', { type: 'button' }, label); b.onclick = fn; return b; };
    const tools = el('div', { className: 'tools' });
    if (r) tools.append(button('영수증 보기', () => r.torn ? openDetail(r.id) : location.hash = '#draw')); // 아직 안 뜯었으면 프린터로
    tools.append(button('내용 수정하기', () => { editId = g.id; renderList(); }), button('삭제하기', () => {
      if (!r) return removeGoal(g);
      const no = button('취소', renderList);
      tools.replaceChildren(el('p', {}, '영수증과 메모도 함께 지워지고 BOARD에서도 사라져요. 삭제할까요?'), button('삭제', () => removeGoal(g)), no); no.focus();
    }));
    li.append(tools);
  }
}
const receiptsOf = g => state.receipts.filter(r => r.goalId === g.id);
function removeGoal(g) {
  const i = state.goals.indexOf(g); if (i < 0) return renderList();
  const gone = [g, ...receiptsOf(g)], t = Math.max(Date.now(), ...gone.map(o => o.u));
  state.goals.splice(i, 1); state.receipts = state.receipts.filter(r => r.goalId !== g.id);
  for (const o of gone) state.deleted[o.id] = t;
  openId = null; save(); renderList();
  toast('삭제했어요', () => {
    for (const o of gone) { o.u = Math.max(Date.now(), t) + 1; delete state.deleted[o.id]; }
    state.goals.splice(i, 0, g); state.receipts.push(...gone.slice(1)); state.receipts.sort((a, b) => a.serial - b.serial); save(); render();
  });
}
let toastTimer;
function toast(msg, undo) {
  const t = $('toast'); t.firstElementChild.textContent = msg; t.hidden = false;
  t.lastElementChild.onclick = () => { t.hidden = true; undo(); };
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.hidden = true, 6000);
}
const draft = { get() { try { return sessionStorage.getItem('draft') || ''; } catch { return ''; } }, set(v) { try { sessionStorage.setItem('draft', v); } catch {} } };
$('new-title').value = draft.get();
$('new-title').oninput = e => draft.set(e.target.value);
setTierTag($('new-tier'), newTier);
$('new-tier').onclick = () => setTierTag($('new-tier'), newTier = nextTier(newTier));
$('add').onsubmit = e => {
  e.preventDefault(); const i = $('new-title'), v = i.value.trim();
  if (!v) return i.focus();
  state.goals.push({ id: uid(), title: v, tier: newTier, createdAt: today(), receiptId: null, u: Date.now(), at: Date.now() });
  i.value = ''; draft.set(''); save(); renderList();
};

/* ---------- 온라인 저장과 복구 코드 ---------- */
let found = null; // 찾았지만 아직 열지 않은 목록
function renderSync() {
  if (!Sync.enabled) return;
  const code = Sync.code;
  $('note').textContent = !code ? '첫 항목을 적으면 온라인에도 저장되고 복구 코드가 생겨요.'
    : { ok: '온라인에 저장됐어요.', saving: '온라인에 저장하고 있어요.', wait: '지금은 이 브라우저에만 저장했어요. 연결되면 온라인에도 저장할게요.', idle: '' }[Sync.status];
  $('online').hidden = false; $('code-box').hidden = !code;
  $('code').textContent = code ? Sync.format(code) : '';
  $('keep').hidden = !code || Sync.kept;
  const user = Sync.user;
  $('me').hidden = !user; $('me-id').textContent = user;
  $('login-box').hidden = !!user; $('join-box').hidden = !code;
  $('join-title').textContent = user ? '비밀번호 바꾸기' : '아이디 만들기 (원하는 사람만)';
  if (user && !$('join-id').value) $('join-id').value = user;
}
Sync.onChange = renderSync;
$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText(Sync.format(Sync.code)); $('copy').textContent = '복사됨'; }
  catch { getSelection().selectAllChildren($('code')); $('copy').textContent = '길게 눌러 복사'; }
  Sync.keep(); setTimeout(() => $('copy').textContent = '복사', 2500);
};
$('keep').onclick = () => { $('online').scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'center' }); $('copy').focus({ preventScroll: true }); };
const say = t => { $('restore-msg').textContent = t; if (t) $('restore-msg').scrollIntoView({ block: 'nearest' }); };
$('restore').onsubmit = async e => {
  e.preventDefault(); found = null; $('restore-pick').hidden = true;
  const code = Sync.parse($('restore-code').value);
  if (!code) return say('코드를 다시 확인해 주세요. GACHA- 뒤에 12자예요.');
  if (code === Sync.code) { say('지금 쓰고 있는 코드예요.'); return Sync.run(); }
  await look(code);
};
async function look(code, user) {
  say('찾고 있어요.');
  try {
    const f = await Sync.find(code);
    if (!f) return say('이 코드로 저장된 목록이 없어요.');
    found = { code, f, user };
    if (!Sync.hasData(state)) return await openFound('replace');
    say(`목록을 찾았어요. 활동 ${f.data.goals.length}개, 영수증 ${f.data.receipts.length}장. 이 브라우저에 있는 목록은 어떻게 할까요?`);
    $('restore-pick').hidden = false;
  } catch { say('지금은 연결할 수 없어요. 잠시 뒤에 다시 해 주세요.'); }
}
async function openFound(mode) {
  if (!found) return; const { code, f, user } = found, old = Sync.hasData(state);
  found = null; $('restore-pick').hidden = true; say('목록을 여는 중이에요.');
  try {
    if (old) await Sync.run(); // 아직 코드가 없던 목록이면 여기서 생긴다
    const before = Sync.code;
    await Sync.adopt(code, f, mode, user); $('restore-code').value = '';
    for (const d of document.querySelectorAll('#online details')) d.open = false;
    say(old && mode === 'replace' ? `목록을 불러왔어요. 방금까지 쓰던 목록은 이 복구 코드로 다시 열 수 있어요: ${Sync.format(before)}` : '목록을 불러왔어요.');
  } catch { say('지금 목록을 온라인에 저장하지 못해서 그대로 두었어요. 잠시 뒤에 다시 해 주세요.'); }
}

const waitText = s => s > 90 ? `${Math.ceil(s / 60)}분` : `${s}초`;
const once = (form, fn) => form.onsubmit = async e => {
  e.preventDefault(); const b = form.querySelector('[type=submit]'); if (b.disabled) return;
  b.disabled = true; found = null; $('restore-pick').hidden = true;
  try { await fn(); } catch { say('지금은 연결할 수 없어요. 잠시 뒤에 다시 해 주세요.'); } finally { b.disabled = false; }
};
once($('login'), async () => {
  const id = Sync.loginId($('login-id').value), pw = $('login-pw').value;
  if (!id || !pw) return say('아이디와 비밀번호를 확인해 주세요.');
  say('로그인하고 있어요.');
  const r = await Sync.login(id, pw);
  if (!r.ok) return say(r.reason === 'locked' ? `여러 번 틀려서 잠시 막혔어요. ${waitText(r.wait)} 뒤에 다시 해 주세요.` : '아이디나 비밀번호가 맞지 않아요.');
  $('login-pw').value = '';
  if (r.code === Sync.code) { Sync.setUser(id); return say('로그인했어요.'); }
  await look(r.code, id);
});
once($('join'), async () => {
  const id = Sync.loginId($('join-id').value), pw = $('join-pw').value;
  if (!id) return say('아이디는 영문 소문자, 숫자, 밑줄(_)로 4~20자예요.');
  if (pw.length < 8) return say('비밀번호는 8자 이상으로 정해 주세요.');
  if (pw.toLowerCase() === id) return say('비밀번호를 아이디와 다르게 정해 주세요.');
  if (pw !== $('join-pw2').value) return say('두 비밀번호가 서로 달라요.');
  say('저장하고 있어요.');
  const r = await Sync.join(id, pw);
  if (!r.ok) return say(r.reason === 'taken' ? '이미 있는 아이디예요. 다른 아이디로 해 주세요.' : '목록이 아직 온라인에 저장되지 않았어요. 잠시 뒤에 다시 해 주세요.');
  $('join-pw').value = $('join-pw2').value = ''; $('join-box').open = false;
  say('저장했어요. 이제 다른 기기에서도 이 아이디로 로그인할 수 있어요.');
});
$('logout').onclick = () => { $('logout-ask').hidden = false; };
$('logout-no').onclick = () => { $('logout-ask').hidden = true; };
$('logout-yes').onclick = async () => {
  $('logout-ask').hidden = true;
  try { await Sync.logout(); $('join-id').value = ''; say('로그아웃했어요.'); }
  catch { say('아직 온라인에 저장되지 않은 내용이 있어 로그아웃하지 않았어요. 잠시 뒤에 다시 해 주세요.'); }
};
$('pick-merge').onclick = () => openFound('merge');
$('pick-replace').onclick = () => openFound('replace');

/* ---------- DRAW ---------- */
const cols = [[40, 77], [117, 76], [193, 76], [269, 76], [345, 77]], rows = [[39, 80], [119, 76], [195, 77], [272, 76], [348, 82]];
KEYS.forEach((label, i) => {
  const [x, w] = cols[i % 5], [y, h] = rows[i / 5 | 0];
  const b = el('button', { type: 'button', 'aria-label': label }, el('img', { src: `img/key-${String(i + 1).padStart(2, '0')}.webp`, alt: '', draggable: false }));
  Object.assign(b.style, { left: x / 4.59 + '%', top: y / 4.74 + '%', width: w / 4.59 + '%', height: h / 4.74 + '%' });
  b.onclick = () => press(b);
  $('keypad').append(b);
});
const pool = () => state.goals.filter(g => !g.receiptId);
function pick(list) {
  const w = list.map(g => CONFIG.weights[g.tier]), sum = w.reduce((a, b) => a + b, 0);
  let n = Math.random() * sum;
  return list.find((g, i) => (n -= w[i]) < 0) || list[list.length - 1];
}
function lockKeys() {
  const off = busy || !!waiting() || !pool().length;
  for (const b of $('keypad').children) b.setAttribute('aria-disabled', off);
}
function slip(animate) {
  const left = pool().length;
  const s = left ? el('div', { className: 'slip' }, '심볼을 하나', el('br'), '눌러 주세요')
    : state.goals.length ? el('a', { className: 'slip', href: '#list' }, '모두 뽑았어요', el('br'), '더 적으러 가기 >')
    : el('a', { className: 'slip', href: '#list' }, '버킷리스트를', el('br'), '작성하세요 >');
  if (animate) s.classList.add('in');
  return s;
}
function renderDraw(animate) {
  if (busy) return;
  const r = waiting();
  $('slot').replaceChildren(r ? ticket(r) : slip(animate));
  if (r) fit($('slot'));
  lockKeys();
}
function press(key) {
  if (busy) return;
  if (!waiting()) applyState(load()); // 다른 탭에서 먼저 뽑았을 수 있다
  if (waiting()) { renderDraw(); return show(); }
  const list = pool();
  if (!list.length) { renderDraw(); return show(); }
  busy = true; lockKeys(); key.classList.add('down');
  const g = pick(list);
  const r = { id: uid(), goalId: g.id, serial: state.nextSerial++, title: g.title, tier: g.tier, drawnAt: today(), dueDate: null, status: 'none', memo: '', torn: false, u: Date.now(), at: Date.now() };
  g.receiptId = r.id; touch(g); state.receipts.push(r); save();
  $('slot').firstElementChild?.classList.add('out');
  setTimeout(() => {
    key.classList.remove('down');
    const t = ticket(r); t.classList.add('printing');
    $('slot').replaceChildren(t); fit(t); show();
    $('live').textContent = '영수증을 출력하고 있어요';
    let ended = false;
    const end = () => {
      if (ended) return; ended = true;
      busy = false; t.classList.remove('printing'); hint(); lockKeys();
      $('live').textContent = '출력이 끝났어요. 영수증을 눌러 뜯어 주세요';
    };
    t.addEventListener('animationend', end, { once: true });
    setTimeout(end, calm() ? 100 : 3300);
  }, calm() ? 0 : 260);
}
function show() { $('printer').scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' }); }
function hint() { if (!$('printer').querySelector('.hint')) $('printer').append(el('p', { className: 'hint' }, '종이를 뜯어 주세요')); }
function ticket(r) {
  const t = el('button', { type: 'button', className: 'ticket', 'aria-label': '영수증 뜯기' }, receipt(r));
  let y0 = null, moved = false;
  const tear = () => {
    if (busy) return; busy = true;
    $('printer').querySelector('.hint')?.remove();
    t.style.transform = ''; t.classList.add('tear');
    setTimeout(() => {
      r.torn = true; touch(r); save(); busy = false; $('live').textContent = '';
      renderDraw(); openDetail(r.id);
    }, calm() ? 0 : 260);
  };
  t.ondragstart = e => e.preventDefault(); // 이미지 기본 끌기가 뜯기를 가로채지 않게
  t.onpointerdown = e => { if (!busy) { y0 = e.clientY; moved = false; t.setPointerCapture(e.pointerId); } };
  t.onpointermove = e => {
    if (y0 == null) return; const d = Math.max(0, e.clientY - y0); if (d > 6) moved = true;
    t.style.setProperty('--d', Math.min(d, 60) + 'px'); t.style.transform = `translateY(${Math.min(d, 60) * .35}px)`;
    if (d > 60) { y0 = null; tear(); }
  };
  t.onpointerup = t.onpointercancel = () => { y0 = null; if (!busy) t.style.transform = ''; };
  t.onclick = e => { if (!moved || e.detail === 0) tear(); };
  if (!busy) queueMicrotask(hint);
  return t;
}

/* ---------- 상세 ---------- */
let detailId = null;
function openDetail(id) {
  const r = receiptOf(id); if (!r) return;
  detailId = id;
  const box = receipt(r), base = box.querySelector('.base'), due = box.querySelector('.r-due');
  const date = el('input', { type: 'date', min: CONFIG.dueMin, max: CONFIG.dueMax, value: r.dueDate || '', 'aria-label': '기한 선택' });
  const clear = el('button', { type: 'button', className: 't r-clear', hidden: !r.dueDate }, '비우기');
  const setDue = v => { r.dueDate = v; touch(r); due.textContent = v ? dots(v) : 'SELECT DATE >'; clear.hidden = !v; save(); };
  date.onclick = () => { try { date.showPicker(); } catch {} };
  date.onchange = () => { if (!date.value) setDue(null); else if (okDue(date.value)) setDue(date.value); };
  date.onblur = () => { date.value = r.dueDate || ''; };
  clear.onclick = () => { date.value = ''; setDue(null); date.focus(); };
  box.append(el('label', { className: 'r-pick' }, date), clear);

  const buttons = Object.entries(STATUS).map(([k, label], i) => {
    const b = el('button', { type: 'button', className: 'st', 'aria-label': label, 'aria-pressed': r.status === k });
    b.style.left = [8.87, 36.25, 63.64][i] + '%';
    b.onclick = () => {
      r.status = r.status === k ? 'none' : k; touch(r); save();
      base.src = `img/paper-${r.status}.webp`;
      buttons.forEach((x, j) => x.setAttribute('aria-pressed', r.status === Object.keys(STATUS)[j]));
    };
    return b;
  });
  const memo = el('textarea', { className: 'r-memo', value: r.memo, maxLength: 500, 'aria-label': '메모', placeholder: '여기에 적어 주세요' });
  memo.oninput = () => { r.memo = memo.value; touch(r); save(); };
  box.append(...buttons, memo);
  $('detail-body').replaceChildren(box);
  if (!$('detail').open) $('detail').showModal();
  $('detail').scrollTop = 0; $('close').focus({ preventScroll: true });
  sizeDetail();
}
function sizeDetail() {
  const box = $('detail-body').firstElementChild; if (!box || !$('detail').open) return;
  fit(box);
  const m = box.querySelector('textarea'), u = box.clientWidth / 902, k = 34 * u / 16;
  Object.assign(m.style, { width: 722 * u / k + 'px', height: 305 * u / k + 'px', transform: `scale(${k})` });
}
addEventListener('resize', () => { sizeDetail(); const t = $('slot').querySelector('.receipt'); if (t && !$('view-draw').hidden) fit(t); });
$('close').onclick = $('close2').onclick = () => $('detail').close();
$('detail').onclick = e => { if (e.target === $('detail') || e.target === $('detail-body')) $('detail').close(); };
$('detail').onclose = () => { const id = detailId; detailId = null; $('detail-body').textContent = ''; render(); document.querySelector(`[data-id="${id}"]`)?.focus({ preventScroll: true }); };

/* ---------- BOARD ---------- */
function mini(r) {
  const b = el('button', { type: 'button', className: 'mini', 'aria-label': `${serial(r.serial)} ${r.title}${STATUS[r.status] ? ', ' + STATUS[r.status] : ''}` },
    el('span', {}, el('i', {}, serial(r.serial)), el('img', { src: `img/ink-${r.tier}.webp`, alt: '', width: 386, height: 328 }), el('b', {}, el('span', {}, r.title))));
  b.dataset.s = r.status; b.dataset.id = r.id; b.onclick = () => openDetail(r.id);
  return b;
}
function renderBoard() {
  const old = [...document.querySelectorAll('.hang')].map(h => [h.dataset.m, h.scrollLeft]);
  const list = state.receipts.filter(r => r.torn), undated = list.filter(r => !r.dueDate);
  const row = (key, label, items) => {
    const hang = el('div', { className: 'hang' }, ...items.map(mini)); hang.dataset.m = key;
    return el('section', { className: 'month' }, el('h2', {}, el('span', {}, label)), el('div', { className: 'rail' }), hang);
  };
  const byDate = (a, b) => a.dueDate.localeCompare(b.dueDate) || a.serial - b.serial;
  $('rails').replaceChildren(...(undated.length ? [row('x', CONFIG.undatedLabel, undated)] : []),
    ...MONTHS.map((m, i) => row(m, m, list.filter(r => r.dueDate && +r.dueDate.slice(5, 7) === i + 1).sort(byDate))));
  for (const [m, x] of old) { const h = document.querySelector(`.hang[data-m="${m}"]`); if (h) h.scrollLeft = x; }
}

/* ---------- 화면 전환 ---------- */
const VIEWS = { list: renderList, draw: renderDraw, board: renderBoard };
function render() { VIEWS[current](); }
function route() {
  const v = VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : 'draw';
  const changed = v !== current; current = v;
  for (const k in VIEWS) $('view-' + k).hidden = k !== v;
  for (const a of document.querySelectorAll('nav a')) a.hash === '#' + v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  if (v !== 'list') $('toast').hidden = true;
  render(); if (changed) scrollTo(0, 0);
}
addEventListener('hashchange', route);
addEventListener('storage', e => {
  if (e.key !== CONFIG.storageKey) return;
  applyState(load());
});
route();
renderSync(); Sync.start();
// 상태를 누르는 순간 바로 바뀌도록 미리 받아 둔다
addEventListener('load', () => { for (const s of ['none', 'done', 'dropped', 'change']) new Image().src = `img/paper-${s}.webp`; for (const t of CONFIG.tiers) new Image().src = `img/tier-${t}.webp`; });
document.fonts?.ready.then(() => { sizeDetail(); const t = $('slot').querySelector('.receipt'); if (t) fit(t); });
