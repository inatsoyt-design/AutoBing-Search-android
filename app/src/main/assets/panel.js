/* Auto Bing Search — bản Android.
 * Bảng điều khiển này nói chuyện với vỏ Android qua `window.Bridge`
 * (load / run / setLayout / keepAwake). Logic gõ, gõ sai, cuộn, nghỉ… port từ bản Windows.
 */
(() => {
'use strict';
const $ = s => document.querySelector(s);
const rand = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const TEST = new URLSearchParams(location.search).has('fast');   // chỉ dùng khi kiểm thử
const TM = TEST ? 0.01 : 1;                                      // hệ số thời gian

// ------------------------------------------------------------ cài đặt
const SPEEDS = ['Chậm', 'Vừa', 'Nhanh'];
const SPEED_FACTOR = { 'Chậm': 1.6, 'Vừa': 1.0, 'Nhanh': 0.55 };
const TYPO_LEVELS = ['Tắt', 'Ít', 'Vừa', 'Nhiều'];
const TYPO_RATE = { 'Tắt': 0, 'Ít': 0.05, 'Vừa': 0.12, 'Nhiều': 0.22 };
const TYPO_HINT = {
  'Tắt': 'Gõ đúng hoàn toàn.',
  'Ít': 'Thỉnh thoảng gõ nhầm dấu/phím rồi tự sửa.',
  'Vừa': 'Hay gõ nhầm dấu (huyền, sắc, hỏi, ngã, nặng) hoặc phím kế bên rồi tự sửa.',
  'Nhiều': 'Gõ sai nhiều: sai dấu, nhầm phím, gõ đúp, đảo chữ… rồi xoá gõ lại.'
};
const DEF = { theme: 'dark', max: 20, rest: 7, speed: 'Vừa', typo: 'Nhiều', ui: 1.0, custom: '',
  auto: false, cur: 0, accNames: { 1: 'Acc 1', 2: 'Acc 2', 3: 'Acc 3' }, accUse: { 1: true, 2: true, 3: true } };
const KEY = 'autobing.v1';
// Lưu cài đặt ở cả bộ nhớ native của app (bền qua các lần cập nhật) lẫn localStorage
function readStore(k) {
  let v = '';
  try { if (window.Bridge && window.Bridge.getStore) v = window.Bridge.getStore(k) || ''; } catch (e) {}
  if (!v) { try { v = localStorage.getItem(k) || ''; } catch (e) {} }
  return v;
}
function writeStore(k, v) {
  try { if (window.Bridge && window.Bridge.setStore) window.Bridge.setStore(k, v); } catch (e) {}
  try { localStorage.setItem(k, v); } catch (e) {}
}
let cfg = Object.assign({}, DEF);
try { Object.assign(cfg, JSON.parse(readStore(KEY) || '{}')); } catch (e) {}
const save = () => writeStore(KEY, JSON.stringify(cfg));

// ------------------------------------------------------------ cầu nối Android
const B = window.Bridge || null;
let evalSeq = 0;
const pending = new Map();
window.__onEval = (id, s) => {
  const r = pending.get(id);
  if (!r) return;
  pending.delete(id);
  let v = null;
  try { v = JSON.parse(s); } catch (e) { v = s; }
  r(v);
};
function runJs(js, timeoutMs = 8000) {
  return new Promise(res => {
    if (!B) return res(null);
    const id = ++evalSeq;
    pending.set(id, res);
    setTimeout(() => { if (pending.delete(id)) res(undefined); }, timeoutMs);
    B.run(id, js);
  });
}
let pageResolve = null;
window.__onPage = url => { if (pageResolve) { const r = pageResolve; pageResolve = null; r(url); } };
function waitPage(ms) {
  return new Promise(res => {
    pageResolve = res;
    setTimeout(() => { if (pageResolve === res) { pageResolve = null; res(null); } }, ms * (TEST ? 0.5 : 1));
  });
}

// ------------------------------------------------------------ trạng thái
const S = { state: 'idle', running: false, stop: false, count: 0, total: cfg.max, status: 'Bấm Bắt đầu để chạy.', t0: 0, acc: '' };
const STATES = { idle: ['Sẵn sàng', 'info'], running: ['Đang chạy', 'ok'], done: ['Hoàn tất', 'ok'], stopped: ['Đã dừng', 'warn'], error: ['Có lỗi', 'err'] };
let mode = 'open';

/** Gửi kích thước sang vỏ Android. bubble: kích thước viên thuốc; open: chiều cao nội dung. */
function sendLayout() {
  if (!B) return;
  if (mode === 'bubble') B.setLayout('bubble', Math.round(150 * cfg.ui), Math.round(44 * cfg.ui));
  else {
    const h = $('header').offsetHeight + $('main').scrollHeight + $('footer').offsetHeight + 4;
    B.setLayout('open', 0, Math.max(260, h));
  }
}
function fitOpen() {                 // đo lại sau khi cửa sổ đổi kích thước
  if (mode !== 'open') return;
  sendLayout();
  setTimeout(() => { if (mode === 'open') sendLayout(); }, 250);
  setTimeout(() => { if (mode === 'open') sendLayout(); }, 1000);
}
let leaving = false;
window.addEventListener('resize', () => setTimeout(placeAllThumbs, 30));
function layoutFor(m) {
  if (m === 'open') setTimeout(placeAllThumbs, 60);
  if (m === 'bubble') sendLayout(); else { if (B) B.setLayout('open', 0, 600); setTimeout(fitOpen, 120); }
}
function setMode(m, instant) {
  if (m === mode && !leaving) {                       // cùng chế độ: chỉ cập nhật, không chạy lại hiệu ứng
    document.body.classList.toggle('running', !!S.running);
    layoutFor(m);
    return;
  }
  if (mode === 'open' && m === 'bubble' && !instant && !leaving) {
    leaving = true;                                   // hiệu ứng thu lại rồi mới đổi sang viên thuốc
    document.body.classList.add('leave');
    setTimeout(() => { leaving = false; applyMode(m, true); }, 190);
    return;
  }
  applyMode(m, true);
}
function applyMode(m, animate) {
  mode = m;
  document.body.className = (S.running ? 'running ' : '') + 'mode-' + m + (animate ? ' enter' : '');
  layoutFor(m);
}
window.__collapse = () => setMode('bubble');
function fmtEta() {
  if (!S.running || S.count < 1) return '';
  const per = (Date.now() - S.t0) / S.count;
  const left = Math.round(per * (S.total - S.count) / 1000);
  return 'Còn khoảng ' + (left >= 60 ? Math.floor(left / 60) + ' phút ' + (left % 60) + ' giây' : left + ' giây');
}
function placeThumb(seg, animate) {
  const th = seg.querySelector('.thumb'), on = seg.querySelector('button.on');
  if (!th || !on || !on.offsetWidth) return;
  if (!animate) th.style.transition = 'none';
  th.style.width = on.offsetWidth + 'px';
  th.style.transform = 'translateX(' + on.offsetLeft + 'px)';
  if (!animate) { void th.offsetWidth; th.style.transition = ''; }
}
function buildSeg(el, items) {
  let th = el.querySelector('.thumb');
  const fresh = !th;
  if (!th) { th = document.createElement('i'); th.className = 'thumb'; }
  el.querySelectorAll('button').forEach(x => x.remove());   // giữ nguyên thanh trượt để có hiệu ứng chạy
  if (fresh) el.appendChild(th);
  for (const [lab, on, fn] of items) {
    const b = document.createElement('button');
    b.textContent = lab;
    if (on) b.className = 'on';
    b.onclick = fn;
    el.appendChild(b);
  }
  placeThumb(el, !fresh);
}
function placeAllThumbs() { document.querySelectorAll('.seg').forEach(s => placeThumb(s, false)); }
function setTxt(el, t, cls) {
  const s = String(t);
  if (el.textContent !== s) { el.textContent = s; if (el.dataset.seen) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); } }
  el.dataset.seen = '1';
}
function render() {
  const root = document.documentElement;
  root.setAttribute('data-theme', cfg.theme);
  root.style.setProperty('--ui', cfg.ui);
  setTxt($('#o-max'), cfg.max, 'bump');
  setTxt($('#o-rest'), cfg.rest, 'bump');
  for (const [id, opts, key] of [['#s-speed', SPEEDS, 'speed'], ['#s-typo', TYPO_LEVELS, 'typo']]) {
    buildSeg($(id), opts.map(o => [o, cfg[key] === o, () => { cfg[key] = o; save(); render(); }]));
  }
  buildSeg($('#s-auto'), [['Tắt', !cfg.auto, () => { if (S.running) return; cfg.auto = false; save(); render(); }],
                          ['Bật', !!cfg.auto, () => { if (S.running) return; cfg.auto = true; save(); render(); }]]);
  setTxt($('#typoHint'), TYPO_HINT[cfg.typo], 'txtchg');
  $('#custom').value = cfg.custom;
  $('#nTopics').textContent = window.TOPICS.length;
  const tot = S.running ? S.total : cfg.max;
  const cur = S.running || S.state === 'done' || S.state === 'stopped' ? S.count : 0;
  $('#cnt').textContent = cur + '/' + tot;
  const ratio = tot ? cur / tot : 0;
  $('#pct').textContent = Math.round(ratio * 100) + '%';
  $('#arc').style.strokeDashoffset = 263.9 * (1 - ratio);
  const [lab, ck] = STATES[S.state];
  $('#pillT').textContent = lab;
  $('#pill').style.setProperty('--pc', 'var(--' + ck + ')');
  setTxt($('#status'), S.status, 'txtchg');
  $('#eta').textContent = fmtEta();
  const go = $('#go');
  go.textContent = S.running ? '■ Dừng' : '▶ Bắt đầu';
  go.className = 'go' + (S.running ? ' stop' : '');
  document.body.classList.toggle('running', S.running);
  $('#bcnt').textContent = cur + '/' + tot;
  $('#bstat').textContent = (S.running && S.acc) ? S.acc : lab;
  $('#barc').style.strokeDashoffset = 87.96 * (1 - ratio);
  $('#bub').style.setProperty('--pc', 'var(--' + ck + ')');
  const bb = $('#bbtn');
  bb.textContent = S.running ? '■' : '⤢';
  bb.className = S.running ? '' : 'exp';
  bb.title = S.running ? 'Dừng' : 'Mở rộng';
  $('#noBridge').style.display = B ? 'none' : 'block';
  updateAcc();
}
function say(t) { S.status = (S.running && S.acc ? '[' + S.acc + '] ' : '') + t; $('#status').textContent = t; $('#eta').textContent = fmtEta(); }
function progress() { render(); }

// ------------------------------------------------------------ chờ có thể dừng
async function wait(sec) {
  const end = Date.now() + sec * 1000 * TM;
  while (Date.now() < end) {
    if (S.stop) return false;
    await new Promise(r => setTimeout(r, Math.min(100, Math.max(1, end - Date.now()))));
  }
  return !S.stop;
}
const F = () => SPEED_FACTOR[cfg.speed] || 1;

// ------------------------------------------------------------ tài khoản
const SLOTS = [1, 2, 3];
const accName = n => (cfg.accNames && cfg.accNames[n]) || ('Acc ' + n);
function savedMap() { try { return JSON.parse(B.listProfiles()); } catch (e) { return {}; } }
let profResolve = null;
window.__onProfile = (kind, slot, ok) => {
  if (profResolve && profResolve.kind === kind) { const r = profResolve.res; profResolve = null; r(ok); }
  else if (kind === 'saved') say(ok ? 'Đã lưu phiên đăng nhập vào ' + accName(slot) + '.'
    : 'Đã lưu ' + accName(slot) + ' nhưng chưa thấy đăng nhập Bing - hãy đăng nhập rồi bấm Lưu lại.');
  updateAcc();
};
function profCall(kind, fn) {
  return new Promise(res => {
    profResolve = { kind, res };
    setTimeout(() => { if (profResolve && profResolve.res === res) { profResolve = null; res(false); } }, 10000);
    fn();
  });
}
async function switchTo(slot) {
  say('Đang chuyển sang ' + accName(slot) + '…');
  const pg = waitPage(15000);
  const ok = await profCall('loaded', () => B.loadProfile(slot));
  if (!ok) { say(accName(slot) + ' chưa được lưu - hãy đăng nhập acc đó và bấm Lưu.'); return false; }
  cfg.cur = slot; save();
  await pg;
  return true;
}
function buildAcc() {
  const box = $('#accList');
  box.innerHTML = '';
  for (const n of SLOTS) {
    const row = document.createElement('div');
    row.className = 'acc'; row.dataset.n = n;
    row.innerHTML = '<div class="who"><input class="nm" maxlength="12"><span class="tag"></span></div>' +
      '<button class="mini" data-a="save">Lưu</button><button class="mini" data-a="go">Chuyển</button>' +
      '<button class="mini" data-a="use">Auto</button><button class="mini" data-a="del" title="Xoá">✕</button>';
    const nm = row.querySelector('.nm');
    nm.value = accName(n);
    nm.oninput = () => { cfg.accNames[n] = nm.value; save(); };
    row.querySelectorAll('button').forEach(b => b.onclick = async () => {
      if (S.running || !B) return;
      const a = b.dataset.a;
      if (a === 'save') { B.saveProfile(n); cfg.cur = n; save(); }
      else if (a === 'go') { if (await switchTo(n)) say('Đã chuyển sang ' + accName(n) + '. Nếu Bing chưa hiện đăng nhập thì đăng nhập lại rồi bấm Lưu.'); }
      else if (a === 'use') { cfg.accUse[n] = !cfg.accUse[n]; save(); updateAcc(); }
      else if (a === 'del') { B.deleteProfile(n); if (cfg.cur === n) cfg.cur = 0; save(); }
    });
    box.appendChild(row);
  }
}
function updateAcc() {
  if (!B) return;
  const saved = savedMap();
  document.querySelectorAll('#accList .acc').forEach(row => {
    const n = +row.dataset.n, has = !!saved[n];
    row.classList.toggle('saved', has);
    row.classList.toggle('cur', cfg.cur === n);
    row.querySelector('.tag').textContent = (has ? 'Đã lưu' : 'Trống') + (cfg.cur === n ? ' • đang dùng' : '');
    row.querySelector('[data-a=go]').disabled = !has || S.running;
    row.querySelector('[data-a=del]').disabled = !has || S.running;
    row.querySelector('[data-a=save]').disabled = S.running;
    const u = row.querySelector('[data-a=use]');
    u.disabled = S.running; u.classList.toggle('on', !!cfg.accUse[n]);
  });
  $('#bNew').disabled = S.running;
}

// ------------------------------------------------------------ gõ sai
const VN_ROWS = ['aàáảãạ', 'ăằắẳẵặ', 'âầấẩẫậ', 'eèéẻẽẹ', 'êềếểễệ', 'iìíỉĩị', 'oòóỏõọ', 'ôồốổỗộ', 'ơờớởỡợ', 'uùúủũụ', 'ưừứửữự', 'yỳýỷỹỵ'];
const VN_ROW = {};
for (const r of VN_ROWS) for (const c of r) VN_ROW[c] = r;
const QROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
const NEIGH = {};
QROWS.forEach((row, r) => [...row].forEach((k, i) => {
  const l = [];
  for (const [dr, di] of [[0, -1], [0, 1], [-1, 0], [-1, 1], [1, -1], [1, 0]]) {
    const rr = r + dr, ii = i + di;
    if (rr >= 0 && rr < QROWS.length && ii >= 0 && ii < QROWS[rr].length) l.push(QROWS[rr][ii]);
  }
  NEIGH[k] = l;
}));
const isAlpha = c => c.toLowerCase() !== c.toUpperCase();
function wchoice(items) {   // [[value, weight], ...]
  let t = items.reduce((a, b) => a + b[1], 0), x = Math.random() * t;
  for (const [v, w] of items) { if ((x -= w) < 0) return v; }
  return items[items.length - 1][0];
}
/** Trả về [chuỗi gõ sai, số ký tự gốc bị thay] hoặc null. */
function typoFor(ch, nxt) {
  const o = [];
  if (VN_ROW[ch]) o.push(['tone', 7]);                       // sai dấu
  if (NEIGH[ch]) o.push(['near', 4]);                        // nhầm phím kế bên
  if (isAlpha(ch)) o.push(['dup', 2]);                       // gõ đúp
  if (isAlpha(ch) && nxt && isAlpha(nxt) && nxt !== ch) o.push(['swap', 2]);  // đảo chữ
  if (!o.length) return null;
  const k = wchoice(o);
  if (k === 'tone') return [pick([...VN_ROW[ch]].filter(x => x !== ch)), 1];
  if (k === 'near') return [pick(NEIGH[ch]), 1];
  if (k === 'dup') return [ch + ch, 1];
  return [nxt + ch, 2];
}

// ------------------------------------------------------------ thao tác trên trang Bing
const FIND = "(document.querySelector('#sb_form_q')||document.querySelector('textarea[name=q],input[name=q]'))";
const jsFocus = () => `(function(){var e=${FIND};if(!e)return 'noinput';e.focus();return 'ok'})()`;
const jsSet = v => `(function(v){var e=${FIND};if(!e)return 'noinput';` +
  `var p=e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;` +
  `Object.getOwnPropertyDescriptor(p,'value').set.call(e,v);` +
  `e.dispatchEvent(new Event('input',{bubbles:true}));return 'ok'})(${JSON.stringify(v)})`;
const jsSubmit = () => `(function(){var e=${FIND};if(!e)return 'noinput';var f=e.form||document.getElementById('sb_form');` +
  `if(f&&f.requestSubmit){f.requestSubmit();return 'ok'}if(f){f.submit();return 'ok'}` +
  `e.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',keyCode:13,bubbles:true}));return 'ok'})()`;
const jsScroll = dy => `(function(){window.scrollBy(0,${dy});return Math.round(window.scrollY)})()`;

let buf = [];                       // nội dung ô tìm kiếm (mỗi phần tử 1 ký tự)
async function setBuf() { return (await runJs(jsSet(buf.join('')))) === 'ok'; }
async function typeChars(s) {
  for (const ch of s) {
    if (S.stop) return false;
    buf.push(ch);
    if (!(await setBuf())) return false;
    let d = rand(0.06, 0.2);
    if (Math.random() < 0.12) d += rand(0.3, 0.8);
    if (!(await wait(d * F()))) return false;
  }
  return true;
}
async function backspace(n) {
  for (let i = 0; i < n; i++) {
    buf.pop();
    if (!(await setBuf())) return false;
    if (!(await wait(rand(0.04, 0.12) * F()))) return false;
  }
  return true;
}
/** Gõ `text` vào ô tìm kiếm, có gõ sai rồi tự sửa. Trả về true nếu xong. */
async function humanType(text) {
  const rate = TYPO_RATE[cfg.typo] || 0;
  const t = [...text];
  buf = [];
  let i = 0, cool = 0;
  while (i < t.length) {
    if (S.stop) return false;
    const ch = t[i], nxt = t[i + 1] || '';
    let wrong = null;
    if (rate && cool <= 0 && ch.trim() && Math.random() < rate) wrong = typoFor(ch, nxt);
    if (!wrong) {
      if (!(await typeChars(ch))) return false;
      i++; cool--;
      continue;
    }
    const [bad, used] = wrong;
    const extra = t.slice(i + used, i + used + pick([0, 0, 0, 1, 1, 2, 3])).join('');
    if (!(await typeChars(bad + extra))) return false;
    if (!(await wait(rand(0.25, 0.8) * F()))) return false;      // “nhận ra mình gõ sai”
    if (!(await backspace([...bad].length + [...extra].length))) return false;
    if (!(await wait(rand(0.1, 0.3) * F()))) return false;
    if (!(await typeChars(t.slice(i, i + used).join('') + extra))) return false;
    i += used + [...extra].length;
    cool = 3;
  }
  return true;
}
async function smoothScroll(total, dur) {
  const steps = Math.max(8, Math.round(dur * 12));
  for (let i = 0; i < steps; i++) {
    if (S.stop) return false;
    await runJs(jsScroll(Math.round(total / steps)), 3000);
    if (!(await wait((dur / steps) * rand(0.8, 1.2)))) return false;
  }
  return true;
}

// ------------------------------------------------------------ sinh từ khoá
const used = new Set();
function allTopics() {
  const mine = cfg.custom.split('\n').map(s => s.trim()).filter(Boolean);
  return mine.length ? window.TOPICS.concat(mine, mine) : window.TOPICS;   // chủ đề riêng được ưu tiên hơn chút
}
// Nhớ các chủ đề/từ khoá đã dùng qua các lần mở app: lần sau chạy khác lần trước,
// hết chủ đề thì mới xoay vòng lại từ đầu.
const HKEY = 'autobing.hist';
let hist = { t: [], q: [] };
try { const h = JSON.parse(readStore(HKEY) || 'null'); if (h && h.t && h.q) hist = h; } catch (e) {}
function saveHist() {
  hist.q = hist.q.slice(-1500); writeStore(HKEY, JSON.stringify(hist));
}
function genQuery() {
  const tp = allTopics();
  let fresh = tp.filter(t => !hist.t.includes(t));
  if (!fresh.length) { hist.t = []; fresh = tp; }
  for (let i = 0; i < 40; i++) {
    const t = pick(fresh);
    const q = t + ' ' + pick(window.DETAILS);
    if (!used.has(q) && !hist.q.includes(q)) { used.add(q); hist.t.push(t); hist.q.push(q); saveHist(); return q; }
  }
  const t = pick(tp);
  const q = t + ' ' + pick(window.DETAILS) + ' ' + Math.floor(rand(1, 999));
  hist.q.push(q); saveHist();
  return q;
}

// ------------------------------------------------------------ một lượt tìm kiếm
async function oneSearch(q, first) {
  if (first) {
    say('Đang mở bing.com…');
    B.load('https://www.bing.com/');
    await waitPage(15000);
    if (!(await wait(rand(1.5, 2.5)))) return false;
  }
  if ((await runJs(jsFocus())) !== 'ok') {           // không thấy ô tìm kiếm -> mở lại trang chủ
    B.load('https://www.bing.com/');
    await waitPage(15000);
    if (!(await wait(1.5))) return false;
    if ((await runJs(jsFocus())) !== 'ok') return false;
  }
  await runJs(jsSet(''));
  say('Đang gõ: ' + q);
  if (!(await humanType(q))) return false;
  if (!(await wait(rand(0.25, 0.6) * F()))) return false;
  say('Đang tải kết quả…');
  const pg = waitPage(12000);
  if ((await runJs(jsSubmit())) !== 'ok') return false;
  await pg;
  if (!(await wait(rand(3.0, 4.5)))) return false;
  say('Đang cuộn xuống…');
  const down = Math.round(rand(1100, 2200));
  if (!(await smoothScroll(down, rand(1.5, 2.5)))) return false;
  if (!(await wait(rand(1.8, 3.5)))) return false;
  say('Đang cuộn lên…');
  if (!(await smoothScroll(-(down + Math.round(rand(100, 300))), rand(1.2, 2.0)))) return false;
  return await wait(rand(0.8, 1.5));
}

// ------------------------------------------------------------ vòng chạy chính
function finish(msg, st) {
  S.running = false; S.state = st; S.status = msg; S.acc = '';
  if (B) B.keepAwake(false);
  render();
  if (st === 'error') setMode('open');
}
/** Chạy cfg.max lượt cho tài khoản đang đăng nhập. Trả về 'done' | 'stopped' | 'error'. */
async function runBatch() {
  S.count = 0; S.total = cfg.max; S.t0 = Date.now(); used.clear();
  render();
  let fails = 0, first = true;
  while (S.count < S.total && !S.stop) {
    const ok = await oneSearch(genQuery(), first);
    if (S.stop) break;
    if (!ok) {
      fails++; first = true;
      if (fails >= 4) { S.status = 'Thử 4 lần liên tiếp đều lỗi - kiểm tra mạng/trang Bing rồi chạy lại.'; return 'error'; }
      continue;
    }
    fails = 0; first = false;
    S.count++; progress();
    if (S.count >= S.total) break;
    if (S.count % cfg.rest === 0) {
      const end = Date.now() + rand(45, 120) * 1000 * TM;
      while (Date.now() < end && !S.stop) {
        say('Đủ ' + cfg.rest + ' lượt, đang nghỉ (' + Math.ceil((end - Date.now()) / (1000 * TM)) + 's)…');
        await new Promise(r => setTimeout(r, 300));
      }
    } else {
      const p = rand(5, 11);
      say('Xong lượt ' + S.count + '. Đợi ' + p.toFixed(1) + 's…');
      await wait(p);
    }
  }
  return S.stop ? 'stopped' : 'done';
}
async function runAll() {
  S.running = true; S.stop = false; S.state = 'running'; S.acc = '';
  if (B) B.keepAwake(true);
  setMode('bubble');
  render();
  try {
    const saved = savedMap();
    const queue = cfg.auto ? SLOTS.filter(n => saved[n] && cfg.accUse[n]) : [0];   // 0 = acc đang đăng nhập
    if (!queue.length) return finish('Chưa có acc nào để chạy - mở bảng, mục Tài khoản: đăng nhập rồi bấm Lưu (và bật Auto).', 'error');
    for (let qi = 0; qi < queue.length; qi++) {
      const slot = queue[qi];
      S.acc = slot ? accName(slot) : '';
      if (slot) {
        render();
        if (!(await switchTo(slot))) return finish(accName(slot) + ' chưa nạp được - đăng nhập lại acc đó và bấm Lưu.', 'error');
        if (!(await wait(rand(2, 3.5)))) return finish('Đã dừng.', 'stopped');
      }
      const r = await runBatch();
      if (r === 'error') return finish(S.status, 'error');
      if (r === 'stopped') return finish('Đã dừng' + (S.acc ? ' ở ' + S.acc : '') + ', lượt ' + S.count + '/' + S.total + '.', 'stopped');
      if (qi < queue.length - 1) {
        const p = rand(20, 40);
        say('Xong ' + S.acc + '. Đợi ' + Math.round(p) + 's rồi chuyển sang acc kế…');
        if (!(await wait(p))) return finish('Đã dừng.', 'stopped');
      }
    }
    S.acc = '';
    finish(queue.length > 1 ? 'Hoàn tất ' + queue.length + ' tài khoản.' : 'Hoàn tất ' + S.count + '/' + S.total + ' lượt.', 'done');
  } catch (e) {
    finish('Lỗi: ' + (e && e.message ? e.message : e), 'error');
  }
}

// ------------------------------------------------------------ gắn sự kiện
$('#go').onclick = () => {
  if (S.running) { S.stop = true; say('Đang dừng…'); return; }
  if (!B) { render(); return; }
  runAll();
};
document.querySelectorAll('.step button').forEach(b => b.onclick = () => {
  if (S.running) return;
  const k = b.dataset.k, d = +b.dataset.d;
  const [lo, hi] = k === 'max' ? [5, 200] : [1, 50];
  cfg[k] = Math.max(lo, Math.min(hi, cfg[k] + d));
  S.total = cfg.max; save(); render();
});
$('#custom').oninput = e => { cfg.custom = e.target.value; save(); };
$('#bTheme').onclick = () => { cfg.theme = cfg.theme === 'dark' ? 'light' : 'dark'; save(); render(); };
const setUi = v => { cfg.ui = Math.round(Math.max(0.7, Math.min(1.5, v)) * 20) / 20; save(); render(); setTimeout(fitOpen, 60); };
$('#bUp').onclick = () => setUi(cfg.ui + 0.1);
$('#bDn').onclick = () => setUi(cfg.ui - 0.1);
$('#bNew').onclick = async () => {
  if (S.running || !B) return;
  await profCall('cleared', () => B.clearSession());
  cfg.cur = 0; save(); updateAcc();
  say('Đã đăng xuất. Đăng nhập acc mới trên Bing (bảng đã thu gọn), rồi chạm viên thuốc để mở bảng và bấm Lưu.');
  setMode('bubble');
};
$('#bMin').onclick = () => setMode('bubble');
$('#bub').onclick = () => setMode('open');                       // chạm viên thuốc -> mở bảng
$('#bbtn').onclick = e => {                                      // nút nhỏ: dừng (khi chạy) hoặc mở rộng
  if (S.running) { e.stopPropagation(); S.stop = true; say('Đang dừng…'); }
};
document.querySelector('details').addEventListener('toggle', () => setTimeout(fitOpen, 50));

// ===== cập nhật phần mềm =====
const U = { url: '', busy: false };
function updShow(txt, withBtn) {
  const box = $('#updBox');
  if (box.style.display !== 'block') { box.classList.remove('show'); void box.offsetWidth; box.classList.add('show'); }
  box.style.display = 'block';
  $('#updTxt').textContent = txt;
  $('#updGo').style.display = withBtn ? 'block' : 'none';
  setTimeout(fitOpen, 50);
}
window.__onUpdate = s => {
  let r = {}; try { r = JSON.parse(s); } catch (e) {}
  const man = U.manual; U.manual = false;
  if (r.error) { if (man) updShow('Không kiểm tra được cập nhật (' + r.error + ').', false); return; }
  if (r.newer) {
    U.url = r.url;
    const tags = (r.tags || '').trim();
    let t = 'Đã có bản cập nhật' + (tags ? ' ' + tags : '') + ' (v' + r.name + ')';
    if (r.note) t += '\n' + r.note;
    updShow(t, true);
  } else if (man) {
    updShow('Bạn đang dùng bản mới nhất.', false);
  }
};
window.__onUpdateMsg = (kind, msg) => {
  U.busy = kind === 'progress';
  if (kind === 'progress') updShow('Đang tải bản cập nhật… ' + msg + '%', false);
  else if (kind === 'ready') updShow('Đã tải xong - bấm "Cài đặt" trên màn hình hiện ra.', false);
  else if (kind === 'perm') updShow(msg, true);
  else updShow('Lỗi cập nhật: ' + msg, true);
};
function checkUpd(manual) { if (B && B.checkUpdate) { U.manual = !!manual; B.checkUpdate(); } }
$('#updGo').onclick = () => { if (B && U.url && !U.busy) B.installUpdate(U.url); };
$('#updChk').onclick = () => checkUpd(true);
try { if (B && B.appVersion) $('#ver').textContent = JSON.parse(B.appVersion()).name; } catch (e) {}
setTimeout(() => checkUpd(false), 2500);

buildAcc();
render();
applyMode('open', true);
if (B) setTimeout(() => setMode('open'), 400);   // gửi lại kích thước khi vỏ Android đã sẵn sàng
window.__app = { S, cfg, humanType, typoFor, genQuery };   // phục vụ kiểm thử
})();
