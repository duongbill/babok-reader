const BOOK = window.BOOK, VI_HUMAN = window.VI_HUMAN || {};
const GLOSSARY = window.GLOSSARY || [];
const PDF = '../BABOK_Guide_v3_Member%20(1).pdf';
const $ = s => document.querySelector(s);
const LS = {
  get(k, d){ try{ const v = localStorage.getItem('babok.'+k); return v==null?d:JSON.parse(v);}catch(e){return d} },
  set(k, v){ try{ localStorage.setItem('babok.'+k, JSON.stringify(v)); }catch(e){ setStatus('⚠ Bộ nhớ trình duyệt đầy – hãy xuất bản dịch ra file (nút ?)'); } },
  del(k){ localStorage.removeItem('babok.'+k); }
};
const esc = s => s.replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const VI_RE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;

// ---------- index
const BYID = {}; BOOK.forEach((ch, ci) => ch.blocks.forEach(b => { b.ci = ci; BYID[b.id] = b; }));

// ---------- glossary
const GL = {}; const GLVI = {};
GLOSSARY.forEach(([en, vi, d]) => { GL[en.toLowerCase()] = {en, vi, d}; GLVI[vi.toLowerCase().replace(/\s*\(.*\)/,'')] = {en, vi, d}; });
const NOHL = new Set(['business analysis','business analyst']);
const hlTerms = GLOSSARY.map(g => g[0]).filter(t => (t.includes(' ') || t === t.toUpperCase()) && !NOHL.has(t)).sort((a, b) => b.length - a.length);
const TERM_RE = new RegExp('\\b(' + hlTerms.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')\\b', 'gi');
function lookup(s){
  const k = s.toLowerCase().trim().replace(/[.,;:()"“”]/g, '');
  return GL[k] || GL[k.replace(/ies$/, 'y')] || GL[k.replace(/s$/, '')] || GLVI[k] || null;
}
function decorate(en){
  const seen = new Set();
  return esc(en).replace(TERM_RE, m => { const k = m.toLowerCase(); if (seen.has(k)) return m; seen.add(k); return `<span class="term" data-t="${esc(k)}">${m}</span>`; });
}

// ---------- translation
// ---------- domain-aware machine translation (giữ đúng thuật ngữ ngành)
const TV = window.TERMS_VI || {ne:[], pre:[], post:[], exact:{}};
const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const NE = TV.ne.slice().sort((a, b) => b[0].length - a[0].length).map(([en, vi, f]) =>
  [new RegExp('(^|[^A-Za-z])' + reEsc(en) + '(?![A-Za-z])', 'g' + (f || '')), vi]);
function postFix(t){ for (const [re, r] of TV.post) t = t.replace(re, r); return t; }
function exactVi(en){
  const m = en.match(/^(\.\d+ )?(.*)$/); const v = TV.exact[m[2]];
  return v ? (m[1] || '') + v : null;
}
async function mtDomain(text){
  const ex = exactVi(text); if (ex) return ex;
  let q = text; for (const [re, r] of TV.pre) q = q.replace(re, r);
  const vals = [];
  for (const [re, vi] of NE) q = q.replace(re, (m, pre) => { vals.push(vi); return pre + '[T' + (vals.length - 1) + ']'; });
  let t = await mt(q, 'en', 'vi');
  t = t.replace(/\[\s*T\s*(\d+)\s*\]/gi, (m, n) => vals[+n] != null ? vals[+n] : m);
  return postFix(t);
}
function viOf(id){
  const u = LS.get('u.'+id); if (u) return {t:u, src:'bạn sửa'};
  if (VI_HUMAN[id]) return {t:VI_HUMAN[id], src:'dịch tay'};
  const m = LS.get('m.'+id); if (m) return {t:postFix(m), src:'dịch máy'};
  const b = BYID[id], ex = b && b.en && exactVi(b.en); if (ex) return {t:ex, src:'thuật ngữ'};
  return null;
}
async function mt(text, sl, tl){
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sl}&tl=${tl}&dt=t&q=` + encodeURIComponent(text);
  try{
    const r = await fetch(url); if (!r.ok) throw new Error(r.status);
    const j = await r.json(); return j[0].map(x => x[0]).join('');
  }catch(e){
    const r = await fetch(`https://api.mymemory.translated.net/get?langpair=${sl}|${tl}&q=` + encodeURIComponent(text.slice(0, 480)));
    const j = await r.json(); if (!j.responseData) throw e; return j.responseData.translatedText;
  }
}
let auto = LS.get('auto', true);
const queue = []; const queued = new Set(); let running = 0, failed = 0;
function enqueue(id, force){
  if (!force && (viOf(id) || queued.has(id))) return;
  queued.add(id); queue.push(id); pump();
}
function pump(){
  while (running < 3 && queue.length){
    const id = queue.shift(); running++;
    const b = BYID[id];
    mtDomain(b.en).then(t => { LS.set('m.'+id, t); paintVi(id); failed = 0; })
      .catch(() => { failed++; })
      .finally(() => { running--; queued.delete(id); showQ(); setTimeout(pump, failed > 3 ? 4000 : 120); });
  }
  showQ();
}
function showQ(){
  const n = queue.length + running;
  setStatus(n ? `Đang dịch ${n} đoạn…` : (failed ? '⚠ Không kết nối được dịch máy (cần Internet)' : ''));
}
function setStatus(s){ $('#status').textContent = s; }

// ---------- render
let curCh = -1; let io;
function viHTML(b){
  const v = viOf(b.id);
  if (!v) return {cls:'vi pending', html: auto ? 'đang chờ dịch…' : '— chưa dịch (bấm ↻) —'};
  return {cls:'vi', html: esc(v.t) + `<span class="src">${v.src}</span>`};
}
function rowHTML(b){
  if (b.t === 'fig') return `<div class="fig" id="b${b.id}"><img loading="lazy" src="${b.src}" width="${b.w}" height="${b.h}" alt="Hình minh họa trang ${b.pg}"></div>`;
  const v = viHTML(b), stars = LS.get('stars', {});
  const num = b.num ? `<span class="num">${b.num}</span>` : '';
  return `<div class="row ${b.t}${stars[b.id] ? ' star' : ''}" id="b${b.id}" data-id="${b.id}">
   <div class="en">${num}${/^h/.test(b.t) ? esc(b.en) : decorate(b.en)}</div><div class="${v.cls}">${num}${v.html}</div>
   <div class="tools"><button data-a="re" title="Dịch máy lại">↻</button><button data-a="ed" title="Sửa bản dịch">✎</button><button data-a="st" title="Đánh dấu">★</button><button data-a="pdf" title="Mở trang gốc PDF">p.${b.pg}</button></div></div>`;
}
function paintVi(id){
  const el = document.querySelector(`#b${id} > .vi`); if (!el || el.isContentEditable) return;
  const b = BYID[id], v = viHTML(b), num = b.num ? `<span class="num">${b.num}</span>` : '';
  el.className = v.cls; el.innerHTML = num + v.html;
  if (b.t === 'h2' || b.t === 'h1') buildTOC();
}
function openChapter(ci, targetId){
  if (ci !== curCh){
    curCh = ci;
    const pv = BOOK[ci - 1], nx = BOOK[ci + 1], lab = i => i < 11 ? 'Chương ' + (i + 1) : 'Phụ lục';
    const tv = c => { const h = c.blocks.find(b => b.t === 'h1'); const v = h && viOf(h.id); return v ? v.t : c.title; };
    $('#content').innerHTML = `<div class="chhead">${lab(ci)} · ${esc(BOOK[ci].title)}</div>` + BOOK[ci].blocks.map(rowHTML).join('')
      + `<div class="chnav">${pv ? `<a href="#" data-go-ch="${ci - 1}"><small>← ${lab(ci - 1)}</small>${esc(tv(pv))}</a>` : '<span style="flex:1"></span>'}${nx ? `<a href="#" class="nx" data-go-ch="${ci + 1}"><small>${lab(ci + 1)} →</small>${esc(tv(nx))}</a>` : ''}</div>`;
    if (io) io.disconnect();
    io = new IntersectionObserver(es => es.forEach(e => {
      if (e.isIntersecting && auto){ const id = +e.target.dataset.id; if (id) enqueue(id); }
    }), {root: $('#scroller'), rootMargin: '800px 0px'});
    document.querySelectorAll('#content .row').forEach(r => io.observe(r));
    markToc();
  }
  const el = targetId ? document.getElementById('b'+targetId) : null;
  if (el){ el.scrollIntoView({block:'start'}); $('#scroller').scrollTop -= 60; el.classList.add('flash'); }
  else if (!targetId) $('#scroller').scrollTop = 0;
  LS.set('pos', {ci, id: targetId || null});
  $('#side').classList.remove('open');
}
// ---------- TOC
function buildTOC(){
  const open = new Set([...document.querySelectorAll('#toc details[open]')].map(d => d.dataset.ci));
  const done = LS.get('done', {});
  $('#toc').innerHTML = BOOK.map((ch, ci) => {
    const h1 = ch.blocks.find(b => b.t === 'h1');
    const vi = h1 && viOf(h1.id);
    const secs = ch.blocks.filter(b => b.t === 'h2').map(b => {
      const v = viOf(b.id);
      return `<a href="#" data-ci="${ci}" data-id="${b.id}" title="${esc(v ? v.t : '')}"><b>${b.num || ''}</b>${esc(b.en)}</a>`;
    }).join('');
    return `<details data-ci="${ci}" ${open.has(String(ci)) ? 'open' : ''}><summary><span class="n">${ci < 11 ? ci + 1 : 'A'}</span><span>${esc(ch.title)}<span class="vi">${vi ? esc(vi.t) : ''}</span></span>${done[ci] ? '<span class="done">✓</span>' : ''}</summary>
      <a href="#" data-ci="${ci}"><b>↳</b>Đầu chương</a>${secs}</details>`;
  }).join('');
  markToc();
}
function markToc(){
  document.querySelectorAll('#toc details').forEach(d => { if (+d.dataset.ci === curCh) d.open = true; });
}
$('#toc').addEventListener('click', e => {
  const a = e.target.closest('a'); if (!a) return; e.preventDefault();
  openChapter(+a.dataset.ci, a.dataset.id ? +a.dataset.id : null);
});
// ---------- toolbar
function setView(v){
  $('#content').dataset.view = v; LS.set('view', v);
  document.querySelectorAll('#views button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
}
$('#views').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setView(b.dataset.v); });
let fs = LS.get('fs', 17);
function setFs(n){ fs = Math.max(13, Math.min(24, n)); document.documentElement.style.setProperty('--fs', fs + 'px'); LS.set('fs', fs); }
$('#fsm').onclick = () => setFs(fs - 1); $('#fsp').onclick = () => setFs(fs + 1);
function setAuto(v){ auto = v; LS.set('auto', v); $('#auto').classList.toggle('on', v); $('#auto').textContent = 'Tự dịch: ' + (v ? 'bật' : 'tắt'); }
$('#auto').onclick = () => { setAuto(!auto); if (auto){ const p = LS.get('pos', {ci:0}); curCh = -2; openChapter(p.ci, p.id); } };
$('#trch').onclick = () => { BOOK[curCh].blocks.forEach(b => b.en && enqueue(b.id)); };
$('#menu').onclick = () => $('#side').classList.toggle('open');
let theme = LS.get('theme', '');
function setTheme(t){ theme = t; if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme; LS.set('theme', t); }
const more = $('#more');
$('#bmore').onclick = e => { e.stopPropagation(); more.classList.toggle('open'); markTheme(); };
document.addEventListener('click', e => { if (!more.contains(e.target) && e.target.id !== 'bmore') more.classList.remove('open'); });
function markTheme(){ more.querySelectorAll('[data-th]').forEach(b => b.classList.toggle('on', b.dataset.th === (theme || ''))); }
more.addEventListener('click', e => { const b = e.target.closest('[data-th]'); if (b){ setTheme(b.dataset.th); markTheme(); } });
$('#fsm2').onclick = () => setFs(fs - 1); $('#fsp2').onclick = () => setFs(fs + 1);
$('#bstar2').onclick = () => { more.classList.remove('open'); $('#bstar').onclick(); };
$('#shade').onclick = () => $('#side').classList.remove('open');
$('#totop').onclick = () => { $('#scroller').scrollTop = 0; };
$('#scroller').addEventListener('scroll', () => {
  const s = $('#scroller'), p = s.scrollTop / Math.max(1, s.scrollHeight - s.clientHeight);
  $('#prog').style.width = (p * 100).toFixed(1) + '%';
  $('#totop').classList.toggle('show', s.scrollTop > 1500);
}, {passive:true});
// chạm vào đoạn (màn hình cảm ứng) để hiện công cụ ↻ ✎ ★
$('#content').addEventListener('click', e => {
  if (e.target.closest('.tools') || !matchMedia('(hover:none)').matches) return;
  if (String(window.getSelection())) return;
  const r = e.target.closest('.row'); document.querySelectorAll('.row.act').forEach(x => x !== r && x.classList.remove('act'));
  if (r) r.classList.toggle('act');
});

// row tools
$('#content').addEventListener('click', e => {
  const cn = e.target.closest('[data-go-ch]'); if (cn){ e.preventDefault(); openChapter(+cn.dataset.goCh); return; }
  const btn = e.target.closest('.tools button'); if (!btn) return;
  const row = btn.closest('.row'), id = +row.dataset.id, b = BYID[id];
  const a = btn.dataset.a;
  if (a === 're'){ LS.del('m.'+id); LS.del('u.'+id); paintVi(id); enqueue(id, true); }
  if (a === 'pdf') window.open(PDF + '#page=' + b.pg, '_blank');
  if (a === 'st'){ const s = LS.get('stars', {}); if (s[id]) delete s[id]; else s[id] = Date.now(); LS.set('stars', s); row.classList.toggle('star', !!s[id]); }
  if (a === 'ed'){
    const vi = row.querySelector('.vi'); const v = viOf(id);
    vi.className = 'vi'; vi.textContent = v ? v.t : ''; vi.contentEditable = 'true'; vi.focus();
    vi.onblur = () => { vi.contentEditable = 'false'; const t = vi.textContent.trim(); if (t) LS.set('u.'+id, t); paintVi(id); };
    vi.onkeydown = ev => { if (ev.key === 'Enter' && !ev.shiftKey){ ev.preventDefault(); vi.blur(); } if (ev.key === 'Escape'){ vi.textContent = v ? v.t : ''; vi.blur(); } };
  }
});

// remember position + chapter done
let saveT;
$('#scroller').addEventListener('scroll', () => {
  clearTimeout(saveT); saveT = setTimeout(() => {
    const top = $('#scroller').getBoundingClientRect().top + 80;
    const rows = document.querySelectorAll('#content .row');
    let id = null; for (const r of rows){ if (r.getBoundingClientRect().bottom > top){ id = +r.dataset.id; break; } }
    LS.set('pos', {ci: curCh, id});
    const s = $('#scroller'); if (s.scrollTop + s.clientHeight > s.scrollHeight - 200){ const d = LS.get('done', {}); if (!d[curCh]){ d[curCh] = 1; LS.set('done', d); buildTOC(); } }
    document.querySelectorAll('#toc a.cur').forEach(a => a.classList.remove('cur'));
    const hs = BOOK[curCh].blocks.filter(b => b.t === 'h2' && b.id <= id); const h = hs[hs.length - 1];
    if (h){ const a = document.querySelector(`#toc a[data-id="${h.id}"]`); if (a) a.classList.add('cur'); }
  }, 250);
});

// ---------- selection translate popup
const pop = $('#pop');
let popSel = '';
// ---------- tô sáng từ tương ứng ở cột bên kia
const HL_OK = !!(window.CSS && CSS.highlights && window.Highlight);
function colText(col){ // text nodes, bỏ qua số mục/nhãn nguồn
  const nodes = [], w = document.createTreeWalker(col, NodeFilter.SHOW_TEXT, {acceptNode: n => n.parentElement.closest('.num,.src') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT});
  let s = '', n; while ((n = w.nextNode())){ nodes.push([n, s.length]); s += n.data; }
  return {s, nodes};
}
function rangeAt(ct, a, b){
  const r = document.createRange(); let set = 0;
  for (const [n, o] of ct.nodes){
    if (!set && a < o + n.data.length){ r.setStart(n, a - o); set = 1; }
    if (set && b <= o + n.data.length){ r.setEnd(n, b - o); return r; }
  }
  return null;
}
function candRe(c, toVi){
  c = c.toLowerCase().replace(/[.,;:!?()"“”]/g, ' ').trim(); if (!c) return null;
  let ws = c.split(/\s+/);
  if (!toVi) ws = ws.map(w => { if (w.length < 4) return reEsc(w); const st = w.replace(/(ies|es|ed|ing|e|y|s)$/, ''); return reEsc(st.length >= 3 ? st : w) + '[a-z]*'; });
  else ws = ws.map(reEsc);
  try { return new RegExp('(?<![\\p{L}\\p{N}])' + ws.join('\\s+') + '(?![\\p{L}\\p{N}])', 'giu'); } catch(e){ return null; }
}
function localCands(text, toVi){
  const k = text.toLowerCase().trim(), out = [];
  const g = lookup(text); if (g) out.push(toVi ? g.vi.replace(/\s*\(.*\)/, '') : g.en);
  for (const [en, vi] of TV.ne){
    if (toVi && en.toLowerCase() === k) out.push(vi);
    if (!toVi && vi.toLowerCase() === k) out.push(en);
  }
  return out;
}
async function mtAlts(text, sl, tl){
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sl}&tl=${tl}&dt=t&dt=bd&dt=at&q=` + encodeURIComponent(text);
  const out = [];
  try{
    const j = await (await fetch(url)).json();
    (j[1] || []).forEach(p => (p[1] || []).forEach(w => out.push(w)));
    (j[5] || []).forEach(p => (p[2] || []).forEach(a => out.push(a[0])));
  }catch(e){}
  return out;
}
let pairCtx = null;
function clearPair(){ if (HL_OK){ CSS.highlights.delete('pair'); CSS.highlights.delete('pairsrc'); } pairCtx = null; }
function pairHighlight(cands){
  if (!HL_OK || !pairCtx) return false;
  const {dst, rel, srcRange} = pairCtx, ct = colText(dst), toVi = dst.classList.contains('vi');
  let best = null, seen = new Set();
  cands.forEach((c, i) => {
    if (!c) return; const key = c.toLowerCase(); if (seen.has(key)) return; seen.add(key);
    const re = candRe(c, toVi); if (!re) return; let m;
    while ((m = re.exec(ct.s))){
      if (!m[0].trim()) { re.lastIndex++; continue; }
      const score = Math.abs(m.index / Math.max(1, ct.s.length) - rel) + i * 0.04 - Math.min(m[0].length, 30) * 0.003;
      if (!best || score < best.score) best = {score, a: m.index, b: m.index + m[0].length};
    }
  });
  if (!best) return false;
  const r = rangeAt(ct, best.a, best.b); if (!r) return false;
  CSS.highlights.set('pair', new Highlight(r));
  if (srcRange) CSS.highlights.set('pairsrc', new Highlight(srcRange));
  return true;
}
function setupPair(sel){
  clearPair();
  const an = sel.anchorNode && (sel.anchorNode.nodeType === 3 ? sel.anchorNode.parentElement : sel.anchorNode);
  const src = an && an.closest('#content .row > .en, #content .row > .vi'); if (!src) return null;
  const dst = src.parentElement.querySelector(src.classList.contains('en') ? ':scope > .vi' : ':scope > .en'); if (!dst) return null;
  const range = sel.getRangeAt(0), pre = document.createRange(); pre.selectNodeContents(src); pre.setEnd(range.startContainer, range.startOffset);
  const tot = src.textContent.length || 1;
  pairCtx = {dst, rel: pre.toString().length / tot, srcRange: range.cloneRange()};
  return src.classList.contains('vi');
}

async function showPop(text, rect, ctxId, fromVi){
  popSel = text;
  const pairOn = !!pairCtx;
  if (pairOn && text.length <= 80){
    const toVi = !fromVi;
    let cands = localCands(text, toVi);
    pairHighlight(cands);
    (async () => {
      const [main, alts] = await Promise.all([
        (fromVi ? mt(text, 'vi', 'en') : mtDomain(text)).catch(() => ''),
        mtAlts(text, fromVi ? 'vi' : 'en', fromVi ? 'en' : 'vi')]);
      if (popSel !== text) return;
      const ext = [];
      [main, ...alts].forEach(c => { if (!c) return; ext.push(c); const w = c.split(/\s+/); if (w.length > 2){ ext.push(w.slice(1).join(' ')); ext.push(w.slice(0, -1).join(' ')); } });
      pairHighlight(cands.concat(ext));
    })();
  }
  const isVi = fromVi != null ? fromVi : VI_RE.test(text);
  const g = lookup(text);
  const one = !isVi && /^[A-Za-z-]+$/.test(text.trim());
  pop.innerHTML = `<div class="q">${esc(text)}</div>
   ${g ? `<div class="g"><b>${esc(isVi ? g.en : g.vi)}</b>${g.d ? ' — ' + esc(g.d) : ''}<br><small>Thuật ngữ BABOK: ${esc(g.en)}</small></div>` : ''}
   <div class="a">…</div>
   <div class="acts"><button data-p="say">🔊 Nghe</button><button data-p="save">＋ Sổ từ</button><button data-p="copy">Sao chép</button>
   ${one ? `<a target="_blank" href="https://dictionary.cambridge.org/dictionary/english-vietnamese/${encodeURIComponent(text.trim().toLowerCase())}">Cambridge ↗</a>` : ''}</div>`;
  pop.style.display = 'block';
  const W = pop.offsetWidth, H = pop.offsetHeight;
  let x = Math.min(window.innerWidth - W - 10, Math.max(10, rect.left + rect.width / 2 - W / 2));
  let y = rect.bottom + 10; if (y + H > window.innerHeight - 10) y = Math.max(10, rect.top - H - 10);
  pop.style.left = x + 'px'; pop.style.top = y + 'px';
  pop.dataset.ctx = ctxId || '';
  pop.dataset.vi = isVi ? '1' : '';
  try{
    const t = isVi ? await mt(text, 'vi', 'en') : await mtDomain(text);
    if (popSel === text){ pop.querySelector('.a').textContent = t; pop.dataset.ans = t; }
  }catch(e){ if (popSel === text) pop.querySelector('.a').textContent = g ? '' : '(Không có mạng – chỉ tra được thuật ngữ có sẵn)'; }
}
function hidePop(){ pop.style.display = 'none'; popSel = ''; clearPair(); }
document.addEventListener('mouseup', e => {
  if (pop.contains(e.target) || e.target.closest('.tools') || e.target.closest('#drawer')) return;
  setTimeout(() => {
    const sel = window.getSelection(); const text = sel.toString().replace(/\s+/g, ' ').trim();
    if (!text || text.length > 1500 || !$('#content').contains(sel.anchorNode)){ if (!pop.contains(e.target)) hidePop(); return; }
    if (sel.anchorNode.parentElement && sel.anchorNode.parentElement.closest('[contenteditable=true]')) return;
    const row = sel.anchorNode.parentElement.closest('.row');
    const fromVi = setupPair(sel);
    showPop(text, sel.getRangeAt(0).getBoundingClientRect(), row && row.dataset.id, fromVi == null ? VI_RE.test(text) : fromVi);
  }, 10);
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') { hidePop(); $('#drawer').classList.remove('open'); } });
$('#scroller').addEventListener('scroll', () => { if (pop.style.display === 'block' && !pop.matches(':hover')) hidePop(); }, {passive:true});
function say(text, vi){
  const u = new SpeechSynthesisUtterance(text); u.lang = vi ? 'vi-VN' : 'en-US'; u.rate = .95;
  const v = speechSynthesis.getVoices().find(v => v.lang.startsWith(vi ? 'vi' : 'en')); if (v) u.voice = v;
  speechSynthesis.cancel(); speechSynthesis.speak(u);
}
pop.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const vi = !!pop.dataset.vi;
  if (b.dataset.p === 'say') say(popSel, vi);
  if (b.dataset.p === 'copy') navigator.clipboard.writeText(popSel + ' — ' + (pop.dataset.ans || ''));
  if (b.dataset.p === 'save'){
    const words = LS.get('vocab', []);
    const g = lookup(popSel);
    const en = vi ? (pop.dataset.ans || (g && g.en) || '') : popSel, vn = vi ? popSel : (pop.dataset.ans || (g && g.vi) || '');
    const ctx = pop.dataset.ctx ? BYID[pop.dataset.ctx] : null;
    words.unshift({en, vi: vn, ctx: ctx ? ctx.en.slice(0, 220) : '', id: ctx ? ctx.id : null, at: Date.now(), box: 0});
    LS.set('vocab', words); b.textContent = '✓ Đã lưu';
  }
});
// glossary hover tooltip
const tip = $('#tip');
$('#content').addEventListener('mouseover', e => {
  const t = e.target.closest('.term'); if (!t){ tip.style.display = 'none'; return; }
  const g = GL[t.dataset.t]; if (!g) return;
  tip.innerHTML = `<b>${esc(g.vi)}</b>${g.d ? '<br>' + esc(g.d) : ''}`;
  const r = t.getBoundingClientRect(); tip.style.display = 'block';
  tip.style.left = Math.min(window.innerWidth - tip.offsetWidth - 8, r.left) + 'px';
  tip.style.top = (r.top - tip.offsetHeight - 6 < 0 ? r.bottom + 6 : r.top - tip.offsetHeight - 6) + 'px';
});

// ---------- drawer (vocab / stars / help)
function drawer(title, html, acts){ $('#dtitle').textContent = title; $('#dbody').innerHTML = html; $('#dacts').innerHTML = acts || ''; $('#drawer').classList.add('open'); }
$('#dclose').onclick = () => $('#drawer').classList.remove('open');
function vocabView(){
  const w = LS.get('vocab', []);
  drawer(`Sổ từ (${w.length})`, w.length ? w.map((x, i) => `<div class="w"><button data-del="${i}">✕</button><b>${esc(x.en)}</b> → <span class="t">${esc(x.vi)}</span>${x.ctx ? `<small>${x.id ? `<a href="#" data-go="${x.id}">↗</a> ` : ''}${esc(x.ctx)}…</small>` : ''}</div>`).join('')
    : '<p class="help">Chưa có từ nào. Bôi đen một từ/cụm từ trong sách rồi bấm “＋ Sổ từ”.</p>',
    '<button id="flash">Ôn tập</button> <button id="csv">Xuất CSV</button>');
}
function flashView(){
  const w = LS.get('vocab', []); if (!w.length) return;
  w.sort((a, b) => (a.box || 0) - (b.box || 0) || Math.random() - .5);
  let i = 0, shown = false;
  const draw = () => {
    const x = w[i];
    drawer(`Ôn tập ${i + 1}/${w.length}`, `<div class="card" id="card"><div class="f">${esc(x.en)}</div>${shown ? `<div class="b">${esc(x.vi)}</div><small class="help">${esc(x.ctx || '')}</small>` : '<small class="help">Bấm để xem nghĩa</small>'}</div>
     <div style="display:flex;gap:8px;justify-content:center"><button id="again">Chưa nhớ</button><button id="good">Đã nhớ ✓</button><button id="sayw">🔊</button></div><p class="help">Từ “chưa nhớ” sẽ được ưu tiên ở lần ôn sau.</p>`, '<button id="back">← Sổ từ</button>');
    $('#card').onclick = () => { shown = !shown; draw(); };
    const next = d => { x.box = Math.max(0, (x.box || 0) + d); const all = LS.get('vocab', []); const k = all.find(y => y.at === x.at); if (k){ k.box = x.box; LS.set('vocab', all); } i = (i + 1) % w.length; shown = false; draw(); };
    $('#again').onclick = () => next(-1); $('#good').onclick = () => next(1); $('#sayw').onclick = () => say(x.en);
  };
  draw();
}
$('#drawer').addEventListener('click', e => {
  const t = e.target;
  if (t.dataset.del != null){ const w = LS.get('vocab', []); w.splice(+t.dataset.del, 1); LS.set('vocab', w); vocabView(); }
  if (t.dataset.go){ e.preventDefault(); const b = BYID[t.dataset.go]; openChapter(b.ci, b.id); }
  if (t.id === 'flash') flashView();
  if (t.id === 'back') vocabView();
  if (t.id === 'csv'){
    const rows = [['English', 'Tiếng Việt', 'Ngữ cảnh']].concat(LS.get('vocab', []).map(x => [x.en, x.vi, x.ctx]));
    const csv = '\ufeff' + rows.map(r => r.map(c => '"' + String(c || '').replace(/"/g, '""') + '"').join(',')).join('\n');
    dl('so-tu-babok.csv', csv, 'text/csv');
  }
  if (t.id === 'exp'){
    const out = {}; for (let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if (k.startsWith('babok.')) out[k] = localStorage.getItem(k); }
    dl('babok-du-lieu-ca-nhan.json', JSON.stringify(out), 'application/json');
  }
  if (t.id === 'imp'){
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json';
    inp.onchange = async () => { const o = JSON.parse(await inp.files[0].text()); Object.entries(o).forEach(([k, v]) => k.startsWith('babok.') && localStorage.setItem(k, v)); location.reload(); };
    inp.click();
  }
});
function dl(name, data, type){ const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], {type})); a.download = name; a.click(); }
$('#bvocab').onclick = vocabView;
$('#bstar').onclick = () => {
  const s = LS.get('stars', {}); const ids = Object.keys(s).sort((a, b) => s[b] - s[a]);
  drawer(`Đoạn đã đánh dấu (${ids.length})`, ids.length ? ids.map(id => { const b = BYID[id]; const v = viOf(id);
    return `<div class="w"><small><a href="#" data-go="${id}">↗ ${esc(BOOK[b.ci].title)} · tr.${b.pg}</a></small>${esc(b.en.slice(0, 200))}${v ? `<small>${esc(v.t.slice(0, 200))}</small>` : ''}</div>`; }).join('')
    : '<p class="help">Rê chuột vào một đoạn và bấm ★ để đánh dấu.</p>');
};
$('#bhelp').onclick = () => {
  let n = 0; for (let i = 0; i < localStorage.length; i++) if (localStorage.key(i).startsWith('babok.m.')) n++;
  const total = Object.keys(BYID).filter(id => BYID[id].en).length, human = Object.keys(VI_HUMAN).length;
  drawer('Hướng dẫn', `<div class="help">
  <p><b>Bôi đen</b> bất kỳ từ/câu nào (tiếng Anh hoặc tiếng Việt) → hiện bản dịch chiều ngược lại, kèm nghĩa thuật ngữ BABOK nếu có, nút 🔊 nghe phát âm và lưu vào Sổ từ.</p>
  <p>Từ có <span class="term">gạch chấm</span> là thuật ngữ BABOK – rê chuột để xem nghĩa chuẩn.</p>
  <p>Rê chuột vào đoạn văn: <kbd>↻</kbd> dịch lại · <kbd>✎</kbd> tự sửa bản dịch (Enter để lưu) · <kbd>★</kbd> đánh dấu · <kbd>p.N</kbd> mở trang gốc trong PDF.</p>
  <p>Nhãn nhỏ cạnh bản dịch cho biết nguồn: <i>dịch tay</i> (đã biên dịch kỹ), <i>dịch máy</i> (Google Dịch, tự động khi cuộn tới, cần Internet), <i>bạn sửa</i>.</p>
  <p>Tiến độ: ${human} đoạn dịch tay · ${n} đoạn dịch máy đã lưu · tổng ${total} đoạn.</p>
  <p>Mọi bản dịch, sổ từ, đánh dấu được lưu trong trình duyệt này. Nên sao lưu định kỳ:</p>
  <p><button id="exp">Xuất dữ liệu cá nhân</button> <button id="imp">Nhập dữ liệu</button></p>
  <p><button onclick="forgetPack()">Xoá gói sách khỏi trình duyệt này</button></p>
  <p>Lưu ý: bản BABOK này là bản tặng hội viên IIBA, <b>không được phát tán</b> – chỉ dùng để tự học.</p></div>`);
};

// ---------- search
let st;
$('#q').addEventListener('input', () => {
  clearTimeout(st); st = setTimeout(() => {
    const q = $('#q').value.trim().toLowerCase(), box = $('#results');
    if (q.length < 2){ box.classList.remove('show'); return; }
    const res = [];
    for (const ch of BOOK) for (const b of ch.blocks){
      if (!b.en) continue; const v = viOf(b.id);
      const hit = b.en.toLowerCase().indexOf(q) >= 0 ? b.en : (v && v.t.toLowerCase().indexOf(q) >= 0 ? v.t : null);
      if (hit){ res.push([b, hit]); if (res.length >= 150) break; }
    }
    const mk = s => { const i = s.toLowerCase().indexOf(q); const a = Math.max(0, i - 50); return (a ? '…' : '') + esc(s.slice(a, i)) + '<mark>' + esc(s.slice(i, i + q.length)) + '</mark>' + esc(s.slice(i + q.length, i + q.length + 80)) + '…'; };
    box.innerHTML = `<p class="help" style="padding:0 8px">${res.length}${res.length >= 150 ? '+' : ''} kết quả</p>` + res.map(([b, s]) => `<a href="#" data-ci="${b.ci}" data-id="${b.id}"><small>${esc(BOOK[b.ci].title)} · tr.${b.pg}</small>${mk(s)}</a>`).join('');
    box.classList.add('show');
  }, 200);
});
$('#results').addEventListener('click', e => { const a = e.target.closest('a'); if (!a) return; e.preventDefault(); openChapter(+a.dataset.ci, +a.dataset.id); });

// ---------- init
setTheme(theme); setFs(fs); { const mob = matchMedia('(max-width:900px)').matches; let v = LS.get('view', mob ? 'inter' : 'par'); if (mob && v === 'par') v = 'inter'; setView(v); } setAuto(auto);
// cảm ứng: chọn chữ bằng nhấn giữ không phát mouseup → theo dõi selectionchange
if (matchMedia('(pointer:coarse)').matches){
  let selT, last = '';
  document.addEventListener('selectionchange', () => {
    clearTimeout(selT); selT = setTimeout(() => {
      const sel = window.getSelection(); const text = sel.toString().replace(/\s+/g, ' ').trim();
      if (!text || text === last || !$('#content').contains(sel.anchorNode)) { if (!text) last = ''; return; }
      last = text; const row = sel.anchorNode.parentElement.closest('.row');
      const fromVi = setupPair(sel);
      showPop(text, sel.getRangeAt(0).getBoundingClientRect(), row && row.dataset.id, fromVi == null ? VI_RE.test(text) : fromVi);
    }, 450);
  });
}
buildTOC();
const hm = location.hash.match(/ch=(\d+)/);
const pos = hm ? {ci: +hm[1] - 1, id: null} : LS.get('pos', {ci: 0, id: null});
openChapter(pos.ci || 0, pos.id);
