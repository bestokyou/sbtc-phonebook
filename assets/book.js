/* สมุดโทรศัพท์แบบพลิกหน้า — สร้างหน้าหนังสือจากข้อมูล (ไม่ใช้ภาพ) */
(function () {
  const $ = s => document.querySelector(s);
  const { esc, initials, digits, norm, photoUrl, PREFIX } = window.PB;

  const BASE = {
    land: { w: 1000, h: 750, cols: 2, rows: 4, tocRows: 17 },   // จอกว้าง: 2 หน้าคู่ หน้าละ 2 คอลัมน์ × 4 คน
    port: { w: 600, h: 920, cols: 1, rows: 5, tocRows: 24 },    // มือถือ: ทีละหน้า หน้าละ 5 คน
  };

  let D = null;                 // ข้อมูลดิบ
  let M = null;                 // model: units, groups, persons
  let mode = null, pages = [], loc = {}, flip = null, curIdx = 0;
  const START_HASH = location.hash;

  /* ======================= boot ======================= */
  PB.loadData().then(({ data, source }) => {
    D = data;
    if (source === 'seed' && PB.hasApi()) console.info('ใช้ข้อมูลสำรองจาก seed.json');
    buildModel();
    applyBranding();
    mount();
    bindUI();
    handleDeepLink();
    setTimeout(() => $('#boot').classList.add('hide'), 200);
  }).catch(e => {
    $('#bootErr').textContent = 'โหลดข้อมูลไม่สำเร็จ: ' + e.message;
  });

  function applyBranding() {
    const s = D.settings || {};
    $('#title').textContent = s.title || 'สมุดโทรศัพท์บุคลากร';
    $('#subtitle').textContent = s.subtitle || PB.CFG.COLLEGE || '';
    document.title = (s.title || 'สมุดโทรศัพท์') + ' ' + (s.subtitle || '');
    if (s.logo) $('#logo').innerHTML = '<img alt="" src="' + esc(photoUrl(s.logo)) + '">';
  }

  /* ======================= model ======================= */
  function buildModel() {
    const persons = {};
    (D.people || []).forEach(p => persons[p.id] = Object.assign({ units: [] }, p));
    const units = (D.units || []).slice().sort((a, b) => (+a.order || 0) - (+b.order || 0));
    const byUnit = {};
    units.forEach(u => byUnit[u.id] = []);
    (D.entries || []).slice().sort((a, b) => (+a.order || 0) - (+b.order || 0)).forEach(e => {
      if (!byUnit[e.unitId] || !persons[e.personId]) return;
      byUnit[e.unitId].push({ person: persons[e.personId], duty: e.duty || '' });
    });
    const groups = [];
    units.forEach(u => {
      const g = u.group || 'อื่น ๆ';
      let G = groups.find(x => x.name === g);
      if (!G) groups.push(G = { name: g, units: [] });
      G.units.push(u);
      u.members = byUnit[u.id];
    });
    M = { persons, units, groups };
  }

  /* ======================= pagination ======================= */
  function paginate(md) {
    const B = BASE[md];
    const content = [];
    M.groups.forEach(G => {
      const covers = G.units.filter(u => u.type === 'cover');
      const lists = G.units.filter(u => u.type !== 'cover');
      if (covers.length) covers.forEach(u => content.push({ kind: 'cover', group: G.name, unit: u }));
      else if (lists.length > 1) content.push({ kind: 'divider', group: G.name, units: lists });
      const cols = [];
      lists.forEach(u => {
        const m = u.members;
        if (!m.length) { cols.push({ unit: u, items: [], cont: false }); return; }
        for (let i = 0; i < m.length; i += B.rows) cols.push({ unit: u, items: m.slice(i, i + B.rows), cont: i > 0 });
      });
      for (let i = 0; i < cols.length; i += B.cols) content.push({ kind: 'list', group: G.name, cols: cols.slice(i, i + B.cols) });
    });

    // สารบัญ
    const lines = [];
    M.groups.forEach(G => {
      lines.push({ t: 'g', group: G });
      G.units.filter(u => u.type !== 'cover').forEach(u => lines.push({ t: 'u', unit: u }));
    });
    const perToc = B.tocRows * B.cols;
    const tocCount = Math.max(1, Math.ceil(lines.length / perToc));
    const offset = 1 + tocCount; // หน้าปก + สารบัญ

    const out = [{ kind: 'front' }];
    for (let i = 0; i < tocCount; i++) out.push({ kind: 'toc', lines: lines.slice(i * perToc, (i + 1) * perToc), part: i });
    content.forEach(c => out.push(c));
    out.push({ kind: 'back' });

    // ตำแหน่งของแต่ละคน/หน่วยงาน
    const L = {}, firstOfUnit = {}, firstOfGroup = {};
    out.forEach((pg, idx) => {
      if (pg.group && firstOfGroup[pg.group] == null) firstOfGroup[pg.group] = idx;
      if (pg.kind === 'cover') {
        firstOfUnit[pg.unit.id] = idx;
        pg.unit.members.forEach(m => L[pg.unit.id + '|' + m.person.id] = idx);
      }
      if (pg.kind === 'list') pg.cols.forEach(c => {
        if (firstOfUnit[c.unit.id] == null) firstOfUnit[c.unit.id] = idx;
        c.items.forEach(m => L[c.unit.id + '|' + m.person.id] = idx);
      });
    });
    lines.forEach(l => l.page = l.t === 'g' ? firstOfGroup[l.group.name] : firstOfUnit[l.unit.id]);
    return { pages: out, loc: L, firstOfUnit, firstOfGroup };
  }

  /* ======================= render ======================= */
  function photo(p, cls) {
    const u = photoUrl(p.photo);
    return '<div class="' + cls + '">' + (u ? '<img loading="lazy" alt="" src="' + esc(u) + '" onerror="this.remove()">' : '') + esc(initials(p.name)) + '</div>';
  }
  function photoOnly(p, cls) {
    const u = photoUrl(p.photo);
    return '<div class="' + cls + '">' + (u ? '<img loading="lazy" alt="" src="' + esc(u) + '" onerror="this.parentNode.textContent=\'' + esc(initials(p.name)) + '\'">' : esc(initials(p.name))) + '</div>';
  }
  function isHead(duty) { return /^หัวหน้า/.test(duty || ''); }
  function dutyHtml(d) { return esc(d).replace(/\s*\/\s*/g, ' • '); }

  function card(u, m) {
    const p = m.person;
    return '<button class="card' + (isHead(m.duty) && u.members[0] === m ? ' head' : '') + '" id="c_' + u.id + '_' + p.id + '" data-pid="' + p.id + '">' +
      photoOnly(p, 'pf') +
      '<div class="in"><div class="nm">' + esc(p.name) + '</div>' +
      (p.position ? '<div class="ps">' + esc(p.position) + '</div>' : '') +
      (m.duty ? '<div class="dt">' + dutyHtml(m.duty) + '</div>' : '') +
      (p.phone ? '<div class="ph">☎ ' + esc(p.phone) + '</div>' : '') +
      '</div></button>';
  }

  function ribbon(text, cont, extraCls) {
    const long = text.length > 28 ? ' long' : '';
    return '<div class="ribbon' + long + (extraCls || '') + '">' + esc(text) + (cont ? '<small>(ต่อ)</small>' : '') + '</div>';
  }

  function foot(pg, n) {
    const s = D.settings || {};
    return '<div class="pfoot"><span>' + esc(pg.group || s.subtitle || '') + '</span><b>' + n + '</b></div>';
  }

  function renderPage(pg, idx, md) {
    const n = idx + 1, B = BASE[md];
    const s = D.settings || {};
    let h = '';
    if (pg.kind === 'front' || pg.kind === 'back') {
      const logo = s.logo ? '<img alt="" src="' + esc(photoUrl(s.logo)) + '">' : '☎';
      if (pg.kind === 'front') {
        h = '<div class="front"><div class="seal">' + logo + '</div><h2>' + esc(s.title || 'สมุดโทรศัพท์บุคลากร') + '</h2><h3>' + esc(s.subtitle || '') + '</h3>' +
          (s.year ? '<div class="yr">' + esc(s.year) + '</div>' : '') + '<div class="hint">ปัดหรือกดลูกศรเพื่อเปิดอ่าน ›</div></div>';
      } else {
        h = '<div class="back"><div class="front"><div class="seal">' + logo + '</div><h2>' + esc(s.subtitle || '') + '</h2>' +
          (s.phone ? '<p>โทรศัพท์ ' + esc(s.phone) + '</p>' : '') + (s.footer ? '<p style="font-size:15px;opacity:.75">' + esc(s.footer) + '</p>' : '') +
          (D.updated ? '<p style="font-size:13px;opacity:.6">ปรับปรุงข้อมูล ' + esc(D.updated) + '</p>' : '') + '</div></div>';
      }
      return '<div class="sheet ' + md + '">' + h + '</div>';
    }
    if (pg.kind === 'toc') {
      const per = B.tocRows;
      let cols = '';
      for (let c = 0; c < B.cols; c++) {
        const part = pg.lines.slice(c * per, (c + 1) * per);
        cols += '<div class="tc">' + part.map(l => l.t === 'g'
          ? '<button class="toc-g" data-go="' + l.page + '"><span>' + esc(l.group.name) + '</span><span>' + (l.page + 1) + '</span></button>'
          : '<button class="toc-u" data-go="' + l.page + '"><span class="t">' + esc(l.unit.name) + '</span><span class="dots"></span><span class="n">' + (l.page + 1) + '</span></button>').join('') + '</div>';
      }
      h = '<div class="frame"></div>' + ribbon(pg.part ? 'สารบัญ (ต่อ)' : 'สารบัญ', false) + '<div class="tocp">' + cols + '</div>' + foot({ group: '' }, n);
      return '<div class="sheet ' + md + '" style="--rb:1">' + h.replace('class="ribbon', 'style="left:50%;transform:translateX(-50%)" class="ribbon') + '</div>';
    }
    if (pg.kind === 'cover') {
      const m = pg.unit.members[0];
      const p = m ? m.person : { name: '—', id: '' };
      h = '<div class="frame"></div><div class="cv"><div class="ornament"></div>' +
        '<button class="cvbtn" id="c_' + pg.unit.id + '_' + p.id + '" data-pid="' + p.id + '">' +
        photoOnly(p, 'big') +
        '<div class="txt"><div class="grp">' + esc(pg.group) + '</div><div class="pn">' + esc(p.name) + '</div>' +
        (p.position ? '<div class="pp">' + esc(p.position) + '</div>' : '') +
        (p.phone ? '<div class="pt">☎ ' + esc(p.phone) + '</div>' : '') + '</div></button></div>' + foot(pg, n);
      return '<div class="sheet ' + md + '">' + h + '</div>';
    }
    if (pg.kind === 'divider') {
      h = '<div class="frame"></div><div class="dv"><h2>' + esc(pg.group) + '</h2><div class="ul">' +
        pg.units.map(u => '<span>' + esc(u.name) + '</span>').join('') + '</div></div>' + foot(pg, n);
      return '<div class="sheet ' + md + '">' + h + '</div>';
    }
    // list
    const same = pg.cols.length === 2 && pg.cols[0].unit.id === pg.cols[1].unit.id;
    h = '<div class="frame"></div>';
    if (md === 'port' || same) {
      const c0 = pg.cols[0];
      h += ribbon(c0.unit.name, c0.cont).replace('class="ribbon', 'style="left:50%;transform:translateX(-50%)" class="ribbon');
    }
    pg.cols.forEach((c, i) => {
      h += '<div class="col c' + i + '">';
      if (md === 'land' && !same) h += ribbon(c.unit.name, c.cont);
      h += '<div class="cards">' + (c.items.length ? c.items.map(m => card(c.unit, m)).join('') : '<div class="emptycol">ยังไม่มีรายชื่อ</div>') + '</div></div>';
    });
    h += foot(pg, n);
    return '<div class="sheet ' + md + '">' + h + '</div>';
  }

  /* ======================= mount flipbook ======================= */
  function stageBox() {
    const st = $('#stage'), cs = getComputedStyle(st);
    return {
      W: st.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight),
      H: st.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom),
    };
  }
  function pickMode() {
    const { W, H } = stageBox();
    return (W < 760 || W / H < 1.05) ? 'port' : 'land';
  }
  function sizeFor(md) {
    const { W, H } = stageBox(), B = BASE[md];
    const ratio = B.h / B.w;
    let pw = md === 'land' ? W / 2 : W;
    if (pw * ratio > H) pw = H / ratio;
    pw = Math.floor(pw);
    return { pw, ph: Math.floor(pw * ratio) };
  }

  let lastSize = '';
  function mount(keepKey) {
    const md = pickMode();
    const sz = sizeFor(md);
    lastSize = md + sz.pw;
    mode = md;
    const P = paginate(md);
    pages = P.pages; loc = P.loc; M.firstOfUnit = P.firstOfUnit; M.firstOfGroup = P.firstOfGroup;

    if (flip) { try { flip.destroy(); } catch (e) {} flip = null; }
    const wrap = $('#bookWrap');
    wrap.innerHTML = '<div id="book"></div>';
    wrap.style.width = (md === 'land' ? sz.pw * 2 : sz.pw) + 'px';
    wrap.style.setProperty('--sc', sz.pw / BASE[md].w);
    const book = $('#book');
    book.innerHTML = pages.map((pg, i) =>
      '<div class="page"' + (pg.kind === 'front' || pg.kind === 'back' ? ' data-density="hard"' : '') + '>' + renderPage(pg, i, md) + '</div>').join('');

    flip = new St.PageFlip(book, {
      width: sz.pw, height: sz.ph, size: 'fixed',
      showCover: true, usePortrait: true, drawShadow: true, maxShadowOpacity: .4,
      flippingTime: 700, mobileScrollSupport: false, clickEventForward: true,
      disableFlipByClick: true, showPageCorners: true, swipeDistance: 25,
    });
    flip.loadFromHTML(book.querySelectorAll('.page'));
    flip.on('flip', e => onPage(e.data));

    $('#slider').max = pages.length;
    $('#pgTotal').textContent = '/ ' + pages.length;
    buildDrawerToc();

    let start = 0;
    if (keepKey && loc[keepKey] != null) start = loc[keepKey];
    else if (typeof keepKey === 'number') start = Math.min(keepKey, pages.length - 1);
    if (start) flip.turnToPage(start);
    onPage(start);
  }

  function currentKey() {
    const pg = pages[curIdx];
    if (!pg) return curIdx;
    if (pg.kind === 'list') { const c = pg.cols[0]; if (c.items[0]) return c.unit.id + '|' + c.items[0].person.id; }
    if (pg.kind === 'cover' && pg.unit.members[0]) return pg.unit.id + '|' + pg.unit.members[0].person.id;
    return curIdx;
  }

  let rT;
  window.addEventListener('resize', () => {
    clearTimeout(rT);
    rT = setTimeout(() => {
      const md = pickMode(), sz = sizeFor(md);
      if (md + sz.pw !== lastSize) mount(currentKey());
    }, 250);
  });

  function visiblePair(i) {
    const n = pages.length;
    if (flip && flip.getOrientation() === 'landscape' && i > 0) {
      const a = i % 2 ? i : i - 1;
      return [a, a + 1 < n ? a + 1 : null];
    }
    return [i, null];
  }

  function onPage(i) {
    curIdx = i;
    const [a, b] = visiblePair(i);
    $('#goPage').value = b != null ? (a + 1) + '-' + (b + 1) : (a + 1);
    $('#slider').value = a + 1;
    const lbl = [pages[a], b != null ? pages[b] : null].filter(Boolean).map(pageLabel).filter(Boolean);
    $('#sectLbl').textContent = [...new Set(lbl)].join(' • ');
    document.querySelectorAll('.dtoc a').forEach(x => {
      const p = +x.dataset.go;
      x.classList.toggle('cur', p === a || p === b);
    });
    try { history.replaceState(null, '', '#p=' + (a + 1)); } catch (e) {}
  }
  function pageLabel(pg) {
    if (pg.kind === 'list') return pg.cols.map(c => c.unit.name).filter((v, i, s) => s.indexOf(v) === i).join(' / ');
    if (pg.kind === 'cover' || pg.kind === 'divider') return pg.group;
    if (pg.kind === 'toc') return 'สารบัญ';
    return '';
  }

  function goTo(idx, opt) {
    opt = opt || {};
    if (idx == null || !flip) return;
    const [a, b] = visiblePair(curIdx);
    const alreadyVisible = idx === a || idx === b;
    if (!alreadyVisible) {
      if (Math.abs(idx - curIdx) > 6 || opt.instant) { flip.turnToPage(idx); onPage(idx); }
      else flip.flip(idx, 'top');
    }
    if (opt.cardId) setTimeout(() => {
      const el = document.getElementById(opt.cardId);
      if (el) { el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }
    }, alreadyVisible ? 30 : 850);
  }

  /* ======================= drawer TOC ======================= */
  function buildDrawerToc() {
    let h = '';
    M.groups.forEach(G => {
      h += '<div class="grp" data-go="' + M.firstOfGroup[G.name] + '">' + esc(G.name) + '</div>';
      G.units.filter(u => u.type !== 'cover').forEach(u => {
        const p = M.firstOfUnit[u.id];
        h += '<a data-go="' + p + '"><span>' + esc(u.name) + '</span><span>หน้า ' + (p + 1) + '</span></a>';
      });
    });
    $('#dtoc').innerHTML = h;
  }
  function openDrawer() { $('#drawer').classList.add('on'); $('#shade').classList.add('on'); }
  function closeDrawer() { $('#drawer').classList.remove('on'); $('#shade').classList.remove('on'); }

  /* ======================= search ======================= */
  let kb = -1, lastQ = '';
  function runSearch() {
    const raw = $('#q').value.trim();
    $('#searchBox').classList.toggle('has', !!raw);
    const box = $('#results');
    if (!raw) { box.classList.remove('open'); return; }
    if (raw === lastQ && box.classList.contains('open')) return;
    lastQ = raw; kb = -1;
    const q = norm(raw), qd = digits(raw);

    const units = M.units.filter(u => norm(u.name).includes(q) || norm(u.group).includes(q)).slice(0, 8);
    const hits = [];
    Object.values(M.persons).forEach(p => {
      const ms = memberships(p.id);
      if (!ms.length) return;
      const first = norm(p.name.replace(PREFIX, ''));
      let sc = 0;
      if (first.startsWith(q)) sc = 100;
      else if (norm(p.name).includes(q)) sc = 80;
      else if (qd.length >= 3 && digits(p.phone).includes(qd)) sc = 70;
      else if (q.length >= 2 && norm(p.position + ' ' + ms.map(m => m.unit.name + ' ' + m.duty).join(' ')).includes(q)) sc = 40;
      if (sc) hits.push({ p, ms, sc });
    });
    hits.sort((a, b) => b.sc - a.sc || a.ms[0].page - b.ms[0].page);

    let h = '<div class="rs-head">พบ ' + hits.length + ' คน' + (units.length ? ' • ' + units.length + ' หน่วยงาน' : '') + '</div>';
    if (units.length) {
      h += '<div class="rs-sec">หน่วยงาน / แผนก</div>';
      units.forEach(u => {
        const pg = u.type === 'cover' ? M.firstOfGroup[u.group] : M.firstOfUnit[u.id];
        h += '<div class="ri" data-go="' + pg + '" data-label="' + esc(u.name) + '"><div class="av sec">§</div><div class="bd"><div class="nm">' + hl(u.name, raw) +
          '</div><div class="sub">' + esc(u.group) + ' • หน้า ' + (pg + 1) + ' • ' + u.members.length + ' คน</div></div></div>';
      });
    }
    if (hits.length) {
      h += '<div class="rs-sec">บุคลากร</div>';
      hits.slice(0, 60).forEach(({ p, ms }) => {
        h += '<div class="ri" data-pid="' + p.id + '" data-go="' + ms[0].page + '" data-card="' + ms[0].cardId + '">' + photoOnly(p, 'av') +
          '<div class="bd"><div class="nm">' + hl(p.name, raw) + '</div><div class="sub">' + hl(p.position || '', raw) + '</div>' +
          '<div class="chips">' + ms.map(m => '<button class="chip" data-pid="' + p.id + '" data-go="' + m.page + '" data-card="' + m.cardId + '">หน้า ' + (m.page + 1) + ' · ' + esc(shortU(m.unit.name)) + '</button>').join('') + '</div></div>' +
          (p.phone ? '<a class="tel" href="tel:' + digits(p.phone) + '" onclick="event.stopPropagation()">☎ ' + hl(p.phone, raw) + '</a>' : '') + '</div>';
      });
    }
    if (!hits.length && !units.length) h += '<div class="empty">ไม่พบ “' + esc(raw) + '”<br><small>ลองพิมพ์แค่ชื่อต้น หรือเลขท้ายเบอร์ 4 ตัว</small></div>';
    box.innerHTML = h;
    box.classList.add('open');
  }
  function shortU(n) { return String(n).replace(/^แผนกวิชา/, 'แผนก'); }

  function memberships(pid) {
    const out = [];
    M.units.forEach(u => u.members.forEach(m => {
      if (m.person.id === pid) {
        const page = loc[u.id + '|' + pid];
        if (page != null) out.push({ unit: u, duty: m.duty, page, cardId: 'c_' + u.id + '_' + pid });
      }
    }));
    return out.sort((a, b) => a.page - b.page);
  }

  function pick(el) {
    $('#results').classList.remove('open'); $('#q').blur();
    const go = +el.dataset.go;
    goTo(go, { cardId: el.dataset.card });
    if (el.dataset.pid) {
      const p = M.persons[el.dataset.pid];
      const m = memberships(p.id).find(x => x.page === go);
      toast('<b>' + esc(p.name) + '</b><span>หน้า ' + (go + 1) + (m ? ' · ' + esc(m.unit.name) : '') + '</span>', p.phone);
    } else toast('<b>' + esc(el.dataset.label || '') + '</b><span>เปิดไปหน้า ' + (go + 1) + '</span>');
  }

  /* ======================= person modal ======================= */
  function openPerson(pid) {
    const p = M.persons[pid]; if (!p) return;
    const ms = memberships(pid);
    $('#mBox').innerHTML = '<button class="x" id="mX">✕</button><div class="pd">' + photoOnly(p, 'big') +
      '<h3>' + esc(p.name) + '</h3><div class="ps">' + esc(p.position || '') + '</div>' +
      (p.phone ? '<div class="acts"><a class="call" href="tel:' + digits(p.phone) + '">☎ โทร ' + esc(p.phone) + '</a><button class="copy" data-copy="' + esc(p.phone) + '">คัดลอกเบอร์</button></div>' : '') +
      '<div class="units">' + ms.map(m => '<div class="u" data-go="' + m.page + '" data-card="' + m.cardId + '"><div><b>' + esc(m.unit.name) + '</b><small>' + esc(m.duty || m.unit.group) + '</small></div><span class="go">หน้า ' + (m.page + 1) + ' ›</span></div>').join('') + '</div></div>';
    $('#modal').classList.add('on');
  }
  function closeModal() { $('#modal').classList.remove('on'); }

  let tT;
  function toast(html, phone) {
    $('#toastTxt').innerHTML = html;
    const t = $('#toastTel');
    if (phone) { t.style.display = ''; t.href = 'tel:' + digits(phone); t.textContent = '☎ ' + phone; } else t.style.display = 'none';
    $('#toast').classList.add('on');
    clearTimeout(tT); tT = setTimeout(() => $('#toast').classList.remove('on'), 9000);
  }

  /* ======================= UI ======================= */
  function bindUI() {
    const q = $('#q'); let t;
    q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(runSearch, 120); });
    q.addEventListener('focus', () => { if (q.value.trim()) { lastQ = ''; runSearch(); } });
    q.addEventListener('keydown', e => {
      const items = [...document.querySelectorAll('#results .ri')];
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault(); if (!items.length) return;
        kb = (kb + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        items.forEach((x, k) => x.classList.toggle('kb', k === kb)); items[kb].scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter') { const el = items[kb >= 0 ? kb : 0]; if (el) pick(el); }
      else if (e.key === 'Escape') { $('#results').classList.remove('open'); q.blur(); }
    });
    $('#clr').onclick = () => { q.value = ''; runSearch(); q.focus(); };
    $('#results').addEventListener('click', e => { const el = e.target.closest('[data-go]'); if (el) pick(el); });
    document.addEventListener('click', e => { if (!e.target.closest('#searchBox')) $('#results').classList.remove('open'); });

    // คลิกภายในหนังสือ: การ์ดคน / สารบัญ
    $('#bookWrap').addEventListener('click', e => {
      const go = e.target.closest('[data-go]');
      if (go) { goTo(+go.dataset.go); return; }
      const c = e.target.closest('[data-pid]');
      if (c && c.dataset.pid) openPerson(c.dataset.pid);
    });

    $('#navPrev').onclick = $('#fPrev').onclick = () => flip.flipPrev();
    $('#navNext').onclick = $('#fNext').onclick = () => flip.flipNext();
    $('#fFirst').onclick = () => goTo(0);
    $('#fLast').onclick = () => goTo(pages.length - 1);
    $('#slider').addEventListener('input', e => { const i = +e.target.value - 1; flip.turnToPage(i); onPage(i); });
    const gp = $('#goPage');
    gp.addEventListener('focus', () => gp.select());
    gp.addEventListener('keydown', e => { if (e.key === 'Enter') { const n = parseInt(gp.value, 10); if (n >= 1 && n <= pages.length) { goTo(n - 1); gp.blur(); } } });

    $('#btnToc').onclick = openDrawer; $('#tocClose').onclick = closeDrawer; $('#shade').onclick = closeDrawer;
    $('#dtoc').addEventListener('click', e => { const a = e.target.closest('[data-go]'); if (a) { closeDrawer(); goTo(+a.dataset.go); } });
    $('#mShade').onclick = closeModal;
    $('#mBox').addEventListener('click', e => {
      if (e.target.id === 'mX') return closeModal();
      const cp = e.target.closest('[data-copy]');
      if (cp) { navigator.clipboard && navigator.clipboard.writeText(cp.dataset.copy); cp.textContent = 'คัดลอกแล้ว ✓'; return; }
      const u = e.target.closest('[data-go]');
      if (u) { closeModal(); goTo(+u.dataset.go, { cardId: u.dataset.card }); }
    });
    $('#toastX').onclick = () => $('#toast').classList.remove('on');
    $('#btnFull').onclick = () => { const d = document; if (!d.fullscreenElement) (d.documentElement.requestFullscreen || function () {}).call(d.documentElement); else d.exitFullscreen(); };
    document.addEventListener('keydown', e => {
      if (e.target.tagName === 'INPUT') return;
      if (e.key === 'ArrowRight') flip.flipNext();
      else if (e.key === 'ArrowLeft') flip.flipPrev();
      else if (e.key === '/') { e.preventDefault(); q.focus(); }
      else if (e.key === 'Escape') { closeDrawer(); closeModal(); }
    });
  }

  window.addEventListener('hashchange', () => {
    const m = /p=(\d+)/.exec(location.hash);
    if (m && pages.length) goTo(Math.min(+m[1] - 1, pages.length - 1));
  });

  // ลิงก์ตรง: #p=12  หรือ ?q=ชื่อ  หรือ ?id=P001
  function handleDeepLink() {
    const u = new URL(location.href);
    const id = u.searchParams.get('id'), qq = u.searchParams.get('q');
    const m = /p=(\d+)/.exec(START_HASH);
    if (id && M.persons[id]) { const ms = memberships(id); if (ms[0]) goTo(ms[0].page, { instant: true, cardId: ms[0].cardId }); openPerson(id); }
    else if (m) goTo(Math.min(+m[1] - 1, pages.length - 1), { instant: true });
    if (qq) { $('#q').value = qq; runSearch(); }
  }

  function hl(text, raw) {
    const s = String(text || ''), q = raw.trim(); if (!q) return esc(s);
    const i = s.toLowerCase().indexOf(q.toLowerCase());
    if (i < 0) return esc(s);
    return esc(s.slice(0, i)) + '<mark>' + esc(s.slice(i, i + q.length)) + '</mark>' + esc(s.slice(i + q.length));
  }
})();
