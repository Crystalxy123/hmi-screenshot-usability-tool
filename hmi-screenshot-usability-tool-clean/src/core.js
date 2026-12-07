'use strict';
/* ================= utilities ================= */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clone = o => JSON.parse(JSON.stringify(o));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const round1 = v => (v == null || isNaN(v)) ? '' : Math.round(v * 10) / 10;
function isoLocal(d = new Date()) {
  const off = -d.getTimezoneOffset(), sg = off >= 0 ? '+' : '-';
  const p = n => String(Math.floor(Math.abs(n))).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}${sg}${p(off / 60)}:${p(off % 60)}`;
}
function uuid() {
  try { if (crypto.randomUUID) return crypto.randomUUID(); } catch (e) { }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
}
function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seedStr) { let a = hashStr(seedStr); return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function shuffle(arr, rand) { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
const median = a => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const VLABEL = { old: '旧界面', new: '新界面' };

/* ================= modal helpers (no native dialogs) ================= */
function modal({ title, body = '', ok = '确定', cancel = '取消', danger = false, input = null }) {
  return new Promise(res => {
    const bg = document.createElement('div'); bg.className = 'modal-bg';
    bg.innerHTML = `<div class="modal"><h3>${esc(title)}</h3><div>${body}</div>
      ${input ? `<input type="${input.type || 'text'}" style="width:100%;margin-top:10px" placeholder="${esc(input.placeholder || '')}">` : ''}
      <div class="row">${cancel ? `<button data-a="c">${esc(cancel)}</button>` : ''}<button class="${danger ? 'danger' : 'pri'}" data-a="o">${esc(ok)}</button></div></div>`;
    document.body.appendChild(bg);
    const inp = $('input', bg); if (inp) setTimeout(() => inp.focus(), 30);
    const done = v => { bg.remove(); res(v); };
    bg.addEventListener('click', e => { const a = e.target.dataset.a; if (a === 'c') done(input ? null : false); if (a === 'o') done(input ? inp.value : true); });
    if (inp) inp.addEventListener('keydown', e => { if (e.key === 'Enter') done(inp.value); if (e.key === 'Escape') done(null); });
  });
}
const toast = (msg, ms = 2200) => { const d = document.createElement('div'); d.textContent = msg; d.style.cssText = 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);background:#1f2633;color:#fff;padding:9px 18px;border-radius:8px;z-index:2000;font-size:14px'; document.body.appendChild(d); setTimeout(() => d.remove(), ms); };

/* ================= storage (IndexedDB, memory fallback) ================= */
const DB = {
  db: null, ok: false, mem: { kv: {}, sessions: {}, trials: {} },
  async open() {
    try {
      this.db = await new Promise((res, rej) => {
        const r = indexedDB.open(typeof DB_NAME === 'string' ? DB_NAME : 'hmi_experiment', 1);
        r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('kv'); d.createObjectStore('sessions', { keyPath: 'session_id' }); const t = d.createObjectStore('trials', { keyPath: 'trial_uid' }); t.createIndex('session', 'session_id'); };
        r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); r.onblocked = () => rej(new Error('blocked'));
      });
      this.ok = true;
    } catch (e) { console.warn('IndexedDB unavailable', e); this.ok = false; }
  },
  _tx(store, mode, fn) {
    return new Promise((res, rej) => {
      const t = this.db.transaction(store, mode), s = t.objectStore(store); let out; const r = fn(s);
      if (r) r.onsuccess = () => { out = r.result; };
      t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
    });
  },
  keyOf(store, v) { return store === 'sessions' ? v.session_id : v.trial_uid; },
  async get(store, key) { if (!this.ok) return clone(this.mem[store][key] ?? null); return (await this._tx(store, 'readonly', s => s.get(key))) ?? null; },
  async put(store, val, key) { if (!this.ok) { this.mem[store][key ?? this.keyOf(store, val)] = clone(val); return; } return this._tx(store, 'readwrite', s => key === undefined ? s.put(val) : s.put(val, key)); },
  async del(store, key) { if (!this.ok) { delete this.mem[store][key]; return; } return this._tx(store, 'readwrite', s => s.delete(key)); },
  async all(store) { if (!this.ok) return Object.values(this.mem[store]).map(clone); return this._tx(store, 'readonly', s => s.getAll()); },
  async clear(store) { if (!this.ok) { this.mem[store] = {}; return; } return this._tx(store, 'readwrite', s => s.clear()); },
};

/* ================= config & images ================= */
let CFG = null; const IMG_OVR = {};
async function loadConfig() {
  const saved = await DB.get('kv', 'config');
  const has = k => Object.prototype.hasOwnProperty.call(BUILTIN_IMAGES, k);
  const fits = c => c && Array.isArray(c.screens) && c.screens.length > 0 &&
    c.screens.every(sc => sc.images && has(sc.images.old) && has(sc.images.new)) &&
    (c.practice || []).every(pr => has(pr.image));
  CFG = fits(saved) ? saved : clone(DEFAULT_CONFIG);
  const keys = Object.keys(BUILTIN_IMAGES);
  for (const k of keys) { const o = await DB.get('kv', 'img:' + k); if (o) IMG_OVR[k] = o; }
}
async function saveConfig() { await DB.put('kv', CFG, 'config'); }
const IMG = k => IMG_OVR[k] || BUILTIN_IMAGES[k];
const screenById = id => CFG.screens.find(s => s.screen_id === id);
function assignmentFor(pid) {
  let a = CFG.assignment.find(x => x.participant_id === pid);
  if (a) return a;
  const n = parseInt(String(pid).replace(/\D/g, ''), 10) || 1;
  const base = CFG.assignment[(n - 1) % Math.min(4, CFG.assignment.length)];
  return { participant_id: pid, blocks: clone(base.blocks) };
}
const orderLabel = a => a.blocks.map(b => `${VLABEL[b.version]}·${b.set}`).join(' → ');
const imgCache = {};
async function preload(keys) {
  await Promise.all(keys.map(async k => {
    if (imgCache[k] && imgCache[k].src === IMG(k)) return;
    const im = new Image(); im.decoding = 'sync'; im.src = IMG(k); im.draggable = false;
    try { await im.decode(); } catch (e) { await new Promise(r => { im.onload = r; im.onerror = r; }); }
    imgCache[k] = im;
  }));
}

/* ================= CSV / ZIP ================= */
function toCSV(cols, rows) {
  const q = v => { if (v === null || v === undefined) return ''; const s = String(v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return '﻿' + [cols.join(','), ...rows.map(r => cols.map(c => q(r[c])).join(','))].join('\r\n') + '\r\n';
}
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(u8) { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC_T[(c ^ u8[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function makeZip(files) { // [{name, text}] -> Blob (stored, utf-8 names)
  const enc = new TextEncoder(); const parts = [], central = []; let off = 0;
  const d = new Date(); const dt = ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xFFFF; const dd = (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xFFFF;
  for (const f of files) {
    const name = enc.encode(f.name), data = enc.encode(f.text), crc = crc32(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
    lh.setUint16(10, dt, true); lh.setUint16(12, dd, true); lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true);
    lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
    parts.push(lh, name, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
    ch.setUint16(12, dt, true); ch.setUint16(14, dd, true); ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true);
    ch.setUint16(28, name.length, true); ch.setUint32(42, off, true);
    central.push(ch, name);
    off += 30 + name.length + data.length;
  }
  const csize = central.reduce((s, p) => s + (p.byteLength ?? p.length), 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, csize, true); end.setUint32(16, off, true);
  return new Blob([...parts, ...central, end], { type: 'application/zip' });
}
function download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); }
const stamp = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`; };

/* ================= scoring & export tables ================= */
const TLX_DIMS = [
  ['mental', '脑力需求', '完成刚才的任务需要多少思考、观察和搜索？', '很低', '很高'],
  ['physical', '体力需求', '需要多少体力操作（移动鼠标、点击）？', '很低', '很高'],
  ['temporal', '时间需求', '你感到的时间压力有多大？', '很低', '很高'],
  ['performance', '绩效', '你认为自己完成得有多成功？', '完美', '失败'],
  ['effort', '努力程度', '为达到这个表现，你付出了多少努力？', '很低', '很高'],
  ['frustration', '挫败感', '你感到多少烦躁、紧张或沮丧？', '很低', '很高'],
];
const SUS_Q = ['我愿意经常使用这个界面。', '我觉得这个界面不必要地复杂。', '我觉得这个界面容易使用。', '我觉得需要有技术人员的帮助才能使用这个界面。', '我觉得这个界面的各部分整合得很好。', '我觉得这个界面有太多不一致的地方。', '我认为大多数人能很快学会使用这个界面。', '我觉得这个界面用起来很笨拙。', '使用这个界面时我很有信心。', '我需要先学很多东西才能使用这个界面。'];
const rtlx = t => mean(TLX_DIMS.map(d => t[d[0]]));
const susScore = q => q.reduce((s, v, i) => s + (i % 2 === 0 ? v - 1 : 5 - v), 0) * 2.5;

const COLS = {
  participants: ['participant_id', 'session_id', 'order', 'set_old', 'set_new', 'grade_major', 'dcs_experience', 'preference_raw', 'preference_new', 'comment', 'started_at', 'finished_at', 'total_duration_s', 'completed'],
  trials: ['participant_id', 'session_id', 'block_index', 'version', 'task_set', 'trial_index', 'screen_id', 'screen_category', 'task_type', 'prompt', 'success', 'completion_ms', 'first_click_ms', 'first_click_correct', 'error_clicks', 'timeout', 'interrupted', 'mouse_path_px', 'display_w', 'display_h', 'timestamp'],
  tlx: ['participant_id', 'session_id', 'block_index', 'version', 'task_set', 'mental', 'physical', 'temporal', 'performance', 'effort', 'frustration', 'rtlx', 'submitted_at'],
  sus: ['participant_id', 'session_id', 'block_index', 'version', 'task_set', 'q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q7', 'q8', 'q9', 'q10', 'sus_score', 'submitted_at'],
  events: ['participant_id', 'session_id', 'block_index', 'trial_index', 'event_type', 't_ms', 'x_norm', 'y_norm', 'hit', 'detail'],
};
async function gatherData(includeReset = false) {
  const sessions = (await DB.all('sessions')).filter(s => includeReset || s.status !== 'reset');
  const ids = new Set(sessions.map(s => s.session_id));
  const trials = (await DB.all('trials')).filter(t => ids.has(t.session_id));
  trials.sort((a, b) => a.participant_id.localeCompare(b.participant_id) || a.block_index - b.block_index || a.trial_index - b.trial_index || (a.created_ms || 0) - (b.created_ms || 0));
  sessions.sort((a, b) => a.participant_id.localeCompare(b.participant_id) || a.created_at.localeCompare(b.created_at));
  return { sessions, trials };
}
function buildTables({ sessions, trials }) {
  const participants = [], tlx = [], sus = [], events = [];
  for (const s of sessions) {
    const b1 = s.blocks[0], b2 = s.blocks[1];
    const raw = s.pref?.raw ?? null;
    const pnew = raw == null ? null : (b2.version === 'new' ? raw : 8 - raw);
    const dur = s.started_ms && s.finished_ms ? Math.round((s.finished_ms - s.started_ms) / 1000) : null;
    participants.push({
      participant_id: s.participant_id, session_id: s.session_id, order: b1.version === 'old' ? 'old_first' : 'new_first',
      set_old: s.blocks.find(b => b.version === 'old').set, set_new: s.blocks.find(b => b.version === 'new').set,
      grade_major: s.demo?.grade_major ?? '', dcs_experience: s.demo?.dcs_experience ?? '', preference_raw: raw, preference_new: pnew,
      comment: s.pref?.comment ?? '', started_at: s.started_at ?? '', finished_at: s.finished_at ?? '', total_duration_s: dur, completed: s.status === 'completed' ? 1 : 0,
    });
    for (const b of s.blocks) {
      const t = s.tlx?.[b.block_index];
      if (t) tlx.push({ participant_id: s.participant_id, session_id: s.session_id, block_index: b.block_index, version: b.version, task_set: b.set, ...t.values, rtlx: round1(rtlx(t.values)), submitted_at: t.submitted_at });
      const q = s.sus?.[b.block_index];
      if (q) { const row = { participant_id: s.participant_id, session_id: s.session_id, block_index: b.block_index, version: b.version, task_set: b.set, sus_score: susScore(q.values), submitted_at: q.submitted_at }; q.values.forEach((v, i) => row['q' + (i + 1)] = v); sus.push(row); }
    }
  }
  for (const t of trials) for (const e of (t.events || [])) events.push({ participant_id: t.participant_id, session_id: t.session_id, block_index: t.block_index, trial_index: t.trial_index, ...e });
  return { participants, trials, tlx, sus, events };
}
async function exportZip() {
  const data = await gatherData(false);
  const T = buildTables(data);
  const all = await gatherData(true);
  const files = Object.keys(COLS).map(k => ({ name: k + '.csv', text: toCSV(COLS[k], T[k]) }));
  files.push({ name: 'backup.json', text: JSON.stringify({ type: 'hmi_experiment_backup', exported_at: isoLocal(), config: CFG, sessions: all.sessions, trials: all.trials }) });
  download(makeZip(files), `hmi_exp_${stamp()}.zip`);
  await DB.put('kv', isoLocal(), 'last_export');
}
