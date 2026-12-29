'use strict';
/* 온라인 저장. 항상 브라우저에 먼저 저장하고, 서버에는 뒤따라 맞춘다.
   서버가 멈췄거나 오프라인이면 표시만 하고 나중에 다시 시도한다. */
const Sync = (() => {
  const { url = '', key = '' } = window.GACHA_ONLINE || {};
  const enabled = !!(url && key);
  const META = CONFIG.storageKey + '-sync', ABC = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const RETRY = [5, 15, 60, 300];
  // edit: 이 브라우저에서 바뀐 횟수, synced: 그중 서버까지 간 횟수. 다르면 아직 보낼 것이 있다.
  let mem = { code: '', rev: 0, edit: 0, synced: 0, kept: false, user: undefined };
  let status = 'idle', running = null, timer = 0, fails = 0, lastPull = 0, onChange = () => {};

  const meta = () => { try { const m = JSON.parse(localStorage.getItem(META)); if (m && typeof m === 'object') mem = { ...mem, ...m }; } catch {} return mem; };
  const put = p => { mem = { ...meta(), ...p }; try { localStorage.setItem(META, JSON.stringify(mem)); } catch {} };
  const set = s => { status = s; onChange(); };
  const hasData = s => s.goals.length + s.receipts.length > 0;
  const format = c => 'GACHA-' + c.match(/.{4}/g).join('-');
  function parse(text) {
    let c = text.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (c.length === 17 && c.startsWith('GACHA')) c = c.slice(5);
    return c.length === 12 && [...c].every(x => ABC.includes(x)) ? c : null;
  }
  const newCode = () => [...crypto.getRandomValues(new Uint8Array(12))].map(n => ABC[n % 32]).join('');

  async function rpc(name, body) {
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), 12000);
    try {
      const text = JSON.stringify(body);
      const res = await fetch(`${url.replace(/\/+$/, '')}/rest/v1/rpc/${name}`, {
        method: 'POST', signal: stop.signal, cache: 'no-store', referrerPolicy: 'no-referrer',
        keepalive: text.length < 20000, headers: { apikey: key, 'Content-Type': 'application/json' }, body: text,
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } finally { clearTimeout(t); }
  }

  /* 두 기기의 기록 합치기: 항목마다 나중에 고친 쪽을 남기고, 지운 뒤 다시 고치지 않은 항목은 지운 채로 둔다 */
  function merge(a, b) {
    const deleted = { ...a.deleted };
    for (const [id, t] of Object.entries(b.deleted)) deleted[id] = Math.max(t, deleted[id] || 0);
    const join = (x, y) => {
      const m = new Map(x.map(i => [i.id, i]));
      for (const i of y) { const o = m.get(i.id); if (!o || i.u > o.u) m.set(i.id, o ? { ...i, torn: o.torn || i.torn } : i); else if (i.torn) m.set(i.id, { ...o, torn: true }); }
      return [...m.values()];
    };
    // 지운 뒤 다시 고치지 않은 영수증은 지운 채로 둔다
    let receipts = join(a.receipts, b.receipts).filter(r => !(deleted[r.id] >= r.u)).sort((x, y) => x.serial - y.serial || x.at - y.at || (x.id < y.id ? -1 : 1)).map(r => ({ ...r }));
    const goals = join(a.goals, b.goals).map(g => ({ ...g }));
    // 두 기기에서 같은 활동을 각각 뽑았다면 먼저 뽑은 영수증을 쓰고, 기록을 남긴 영수증은 버리지 않는다
    const first = new Map();
    for (const r of [...receipts].sort((x, y) => x.at - y.at || (x.id < y.id ? -1 : 1))) if (!first.has(r.goalId)) first.set(r.goalId, r.id);
    receipts = receipts.filter(r => first.get(r.goalId) === r.id || r.memo || r.dueDate || r.status !== 'none');
    for (const g of goals) g.receiptId = first.get(g.id) || null;
    // 겹친 번호는 나중 것에 새 번호를 준다
    let next = Math.max(a.nextSerial, b.nextSerial, 1); const used = new Set();
    for (const r of receipts) { if (used.has(r.serial)) r.serial = next++; used.add(r.serial); }
    const kept = goals.filter(g => g.receiptId || !(deleted[g.id] >= g.u));
    kept.sort((x, y) => x.at - y.at || 0);
    return { version: 1, goals: kept, receipts, nextSerial: next, deleted };
  }
  // 순서만 다른 것은 같은 것으로 본다
  const same = (a, b) => {
    const k = s => JSON.stringify([s.goals, s.receipts].map(l => [...l].sort((x, y) => x.id < y.id ? -1 : 1).map(o => Object.entries(o).sort())).concat([s.nextSerial, Object.entries(s.deleted).sort()]));
    return k(a) === k(b);
  };
  function absorb(remote) {
    const m = merge(clean(remote), state), changed = !same(m, clean(remote));
    if (!same(m, state)) applyState(m);
    storeOnly();
    if (changed) put({ edit: meta().edit + 1 });
  }

  async function round() {
    let m = meta();
    if (!m.code) { if (!hasData(state)) return; put({ code: newCode(), rev: 0, edit: 1, synced: 0 }); m = meta(); }
    if (m.edit === m.synced) {
      const r = await rpc('gacha_load', { p_code: m.code, p_rev: m.rev });
      if (meta().code !== m.code) return;
      lastPull = Date.now();
      if (!r) put({ rev: 0, edit: meta().edit + 1 }); // 서버에서 사라졌으면 다시 올린다
      else if (r.data) { absorb(r.data); put({ rev: r.rev }); }
    }
    for (let i = 0; i < 4; i++) {
      m = meta(); if (m.edit === m.synced) return;
      const r = await rpc('gacha_save', { p_code: m.code, p_data: state, p_rev: m.rev });
      if (meta().code !== m.code) return;
      if (r.ok) put({ rev: r.rev, synced: m.edit });
      else { absorb(r.data); put({ rev: r.rev }); }
    }
  }
  function run() {
    if (!enabled) return Promise.resolve();
    clearTimeout(timer);
    if (running) return running;
    if (meta().code || hasData(state)) set('saving');
    return running = round().then(() => {
      fails = 0; const m = meta(); running = null; set(m.code ? 'ok' : 'idle');
      if (m.edit !== m.synced) later(1500);
    }, () => { running = null; set('wait'); later(RETRY[Math.min(fails++, RETRY.length - 1)] * 1000); });
  }
  function later(ms) { clearTimeout(timer); timer = setTimeout(run, ms); }

  /* 다른 복구 코드의 목록 열기. mode: replace(그 목록으로 바꾸기) | merge(지금 목록과 합치기) */
  async function find(code) { const r = await rpc('gacha_load', { p_code: code, p_rev: 0 }); return r && { rev: r.rev, data: clean(r.data) }; }
  async function adopt(code, found, mode, user) {
    if (running) await running;
    // 지금 목록을 온라인에 다 올려 둔 뒤에만 다른 목록으로 넘어간다
    if (hasData(state)) { await run(); const m = meta(); if (!m.code || m.edit !== m.synced) throw new Error('not saved'); }
    clearTimeout(timer);
    try { localStorage.setItem(CONFIG.storageKey + '-previous', JSON.stringify({ code: meta().code, state })); } catch {}
    const n = meta().edit;
    put({ code, rev: found.rev, edit: n, synced: n, kept: true, user });
    if (mode === 'merge') absorb(found.data); else { applyState(found.data); storeOnly(); }
    await run(); if (user === undefined) await whoami();
  }

  /* 아이디와 비밀번호. 비밀번호는 여기서 변환한 값만 보내고 어디에도 저장하지 않는다 */
  const loginId = t => { const v = t.trim().toLowerCase(); return /^[a-z0-9_]{4,20}$/.test(v) ? v : null; };
  async function secret(id, pw) {
    const enc = new TextEncoder(), k = await crypto.subtle.importKey('raw', enc.encode(pw.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('bucket-gacha-2027:' + id), iterations: 210000 }, k, 256);
    return [...new Uint8Array(bits)].map(b => b.toString(16).padStart(2, '0')).join('');
  }
  async function login(id, pw) { return rpc('gacha_login', { p_login: id, p_pass: await secret(id, pw) }); }
  async function join(id, pw) {
    await run(); const m = meta(); if (!m.code || !m.rev) throw new Error('not saved');
    const r = await rpc('gacha_join', { p_code: m.code, p_login: id, p_pass: await secret(id, pw) });
    if (r.ok) { put({ user: id }); onChange(); }
    return r;
  }
  async function whoami() {
    const { code } = meta(); if (!code) return;
    try { const u = await rpc('gacha_whoami', { p_code: code }); if (meta().code === code) { put({ user: u || '' }); onChange(); } } catch {}
  }
  // 이 기기에서만 목록을 지운다. 온라인에 다 올라간 것을 확인한 뒤에만 한다
  async function logout() {
    await run(); const m = meta(); if (m.edit !== m.synced || status !== 'ok') throw new Error('not saved');
    clearTimeout(timer);
    applyState(blank());
    for (const k of ['', '-previous', '-backup', '-sync']) try { localStorage.removeItem(CONFIG.storageKey + k); } catch {}
    mem = { code: '', rev: 0, edit: 0, synced: 0, kept: false, user: undefined }; set('idle');
  }

  function start() {
    if (!enabled) return;
    // 브라우저 쪽 목록만 비었거나 깨졌다면 서버 것을 처음부터 받아 합친다. 빈 목록으로 덮어쓰지 않기 위해서다
    if (!hasData(state) && meta().code) put({ rev: 0 });
    return run().then(() => { if (meta().user === undefined) return whoami(); });
  }

  if (enabled) {
    addEventListener('online', () => { fails = 0; run(); });
    document.addEventListener('visibilitychange', () => {
      const m = meta();
      if (document.hidden) { if (m.code && m.edit !== m.synced) run(); }
      else if (Date.now() - lastPull > 30000) { fails = 0; run(); }
    });
  }
  return {
    enabled, parse, format, find, adopt, merge, run, start, loginId, login, join, logout, hasData,
    touch() { if (!enabled) return; put({ edit: meta().edit + 1 }); if (status !== 'wait') status = 'saving'; onChange(); if (!running) later(1200); },
    keep() { put({ kept: true }); onChange(); },
    get code() { return enabled ? meta().code : ''; }, get user() { return enabled ? meta().user || '' : ''; }, setUser(u) { put({ user: u }); onChange(); }, get kept() { return meta().kept; }, get status() { return status; },
    set onChange(f) { onChange = f; },
  };
})();
