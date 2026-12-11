/* สมุดโทรศัพท์บุคลากร — แสดงทีละหน้าจากข้อมูล (การแบ่งหน้าและเลขหน้าเหมือนเดิม) */
(function () {
  const $ = s => document.querySelector(s);
  const { esc, initials, digits, norm, photoUrl, PREFIX } = window.PB;

  // จำนวนต่อหน้า: เลขหน้าใน #p= ขึ้นกับค่าเหล่านี้ อย่าเปลี่ยนโดยไม่ตั้งใจ
  const BASE = {
    land: { cols: 2, rows: 4, tocRows: 17 },   // จอกว้าง
    port: { cols: 1, rows: 5, tocRows: 24 },   // มือถือ / จอแนวตั้ง
  };

  let D = null;                 // ข้อมูลดิบ
  let M = null;                 // model: units, groups, persons
  let mode = null, pages = [], loc = {}, curIdx = 0;
  const START_HASH = location.hash;
  const wide = window.matchMedia('(min-width: 1100px)');

  const icon = n => '<svg class="icon" aria-hidden="true"><use href="#i-' + n + '"/></svg>';

  // ไอคอนประจำหน่วยงาน เลือกจากคำในชื่อ
  const ICONS = [
    [/ผู้บริหาร|บุคลากร|บริหารงานทั่วไป/, 'users'], [/การเงิน|บัญชี/, 'calc'], [/ประชาสัมพันธ์/, 'mega'],
    [/ทะเบียน|ปกครอง|ประกัน|มาตรฐาน|รักษาความ/, 'shield'], [/พัสดุ|แผนงาน|งบประมาณ|วัดผล|ผลิต|ธุรกิจ/, 'chart'],
    [/คอมพิวเตอร์|สารสนเทศ|ดิจิทัล|ข้อมูล|สื่อ/, 'monitor'], [/อาคาร|สถานที่|ก่อสร้าง/, 'building'],
    [/วิทยบริการ|ห้องสมุด|สามัญ/, 'book'], [/วิจัย|นวัตกรรม|สิ่งประดิษฐ์|โครงการ/, 'bulb'],
    [/ช่าง|เทคนิคพื้นฐาน|ซ่อม/, 'wrench'], [/สำนักงาน|เอกสาร/, 'doc'],
    [/วิชา|หลักสูตร|การเรียน|แนะแนว|ทวิภาคี|กิจกรรม|นักเรียน/, 'cap'], [/ทรัพยากร|ความร่วมมือ|สวัสดิการ/, 'users'],
  ];
  const iconFor = name => (ICONS.find(x => x[0].test(name)) || [0, 'unit'])[1];

  /* ======================= boot ======================= */
  PB.loadData().then(({ data, source }) => {
    D = data;
    if (source === 'seed' && PB.hasApi()) console.info('ใช้ข้อมูลสำรองจาก seed.json');
    buildModel();
    applyBranding();
    mount();
    bindUI();
    handleDeepLink();
  }).catch(e => {
    console.error(e);
    $('#view').innerHTML = '<div class="empty"><b>โหลดข้อมูลไม่สำเร็จ</b><p>' + esc(e.message) + '</p><div class="acts" style="justify-content:center"><button class="btn pri" onclick="location.reload()">ลองอีกครั้ง</button></div></div>';
  });

  function applyBranding() {
    const s = D.settings || {};
    $('#title').textContent = s.title || 'สมุดโทรศัพท์บุคลากร';
    $('#subtitle').textContent = s.subtitle || PB.CFG.COLLEGE || '';
    document.title = (s.title || 'สมุดโทรศัพท์') + ' ' + (s.subtitle || '');
    if (s.logo) $('#logo').src = photoUrl(s.logo);
  }
  function logoSrc() { return (D.settings || {}).logo ? photoUrl(D.settings.logo) : 'assets/logo.png'; }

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
  function photo(p, size) {
    const u = photoUrl(p.photo), i = esc(initials(p.name));
    return '<div class="photo ' + size + '" data-i="' + i + '">' + (u ? '<img loading="lazy" decoding="async" alt="" src="' + esc(u) + '">' : i) + '</div>';
  }
  // รูปเสีย → แสดงอักษรแรกของชื่อแทน
  document.addEventListener('error', e => {
    const box = e.target.tagName === 'IMG' && e.target.closest('.photo');
    if (box) box.textContent = box.dataset.i;
  }, true);

  // ตัดบรรทัดเฉพาะตรงช่องว่าง ไม่ให้นามสกุลขาดกลางคำ
  function nameHtml(n) { return String(n).split(/\s+/).map(w => '<span class="w">' + esc(w) + '</span>').join(' '); }
  function isHead(duty) { return /^หัวหน้า/.test(duty || ''); }
  function dutyHtml(d) { return esc(d).replace(/\s*\/\s*/g, ' • '); }
  function unitCount(g) {
    const ids = new Set();
    g.units.forEach(u => u.members.forEach(m => ids.add(m.person.id)));
    return ids.size;
  }

  function card(u, m) {
    const p = m.person;
    return '<article class="card' + (isHead(m.duty) && u.members[0] === m ? ' head' : '') + '" id="c_' + u.id + '_' + p.id + '">' +
      '<button class="open" data-pid="' + p.id + '" aria-label="ดูข้อมูล ' + esc(p.name) + '"></button>' +
      photo(p, 'md') +
      '<div class="body"><h3 class="nm">' + nameHtml(p.name) + '</h3>' +
      (p.position ? '<div class="ps">' + esc(p.position) + '</div>' : '') +
      (m.duty ? '<div class="dt">' + dutyHtml(m.duty) + '</div>' : '') +
      (p.phone ? '<a class="tel" href="tel:' + digits(p.phone) + '" aria-label="โทรหา ' + esc(p.name) + ' ' + esc(p.phone) + '">' + icon('phone') + esc(p.phone) + '</a>'
        : '<span class="nophone">ยังไม่มีเบอร์โทร</span>') +
      '</div></article>';
  }

  function tile(go, name, sub) {
    return '<button class="tile" data-go="' + go + '"><span class="ico">' + icon(iconFor(name)) + '</span><span class="tx"><b>' + esc(name) + '</b><small>' + esc(sub) + '</small></span>' + icon('next') + '</button>';
  }
  function unitTiles(units) {
    return '<div class="tiles">' + units.map(u => tile(M.firstOfUnit[u.id], u.name, u.members.length + ' คน')).join('') + '</div>';
  }

  function head(title, trail) {
    return '<nav class="crumbs" aria-label="ตำแหน่งปัจจุบัน"><button data-go="0">' + icon('home') + 'หน้าหลัก</button>' +
      (trail || [title]).map(t => icon('next') + '<span>' + esc(t) + '</span>').join('') + '</nav>' +
      '<h1 class="title">' + esc(title) + '</h1>';
  }

  function renderFront() {
    const s = D.settings || {};
    const execs = M.units.filter(u => u.type === 'cover' && u.members[0]);
    const total = Object.keys(M.persons).length;
    return '<div class="hero"><img src="' + esc(logoSrc()) + '" alt="" width="112" height="112"><div>' +
      '<h1>' + esc(s.title || 'สมุดโทรศัพท์บุคลากร') + '</h1><p>' + esc(s.subtitle || '') + '</p>' +
      '<div class="meta">' + (s.year ? '<span>' + esc(s.year) + '</span>' : '') +
      '<span>บุคลากร ' + total + ' คน • ' + M.units.length + ' หน่วยงาน</span>' +
      (s.phone ? '<a href="tel:' + digits(s.phone) + '">' + icon('phone') + 'วิทยาลัย ' + esc(s.phone) + '</a>' : '') + '</div></div></div>' +
      (execs.length ? '<section class="block"><h2>ผู้บริหารสถานศึกษา</h2><div class="execs">' + execs.map(u => {
        const p = u.members[0].person;
        return '<button class="exec" data-pid="' + p.id + '">' + photo(p, '') + '<b>' + nameHtml(p.name) + '</b><small>' + esc(p.position || u.name) + '</small></button>';
      }).join('') + '</div></section>' : '') +
      '<section class="block"><h2>เลือกดูตามฝ่ายและแผนก</h2><div class="tiles">' +
      M.groups.map(G => {
        const lists = G.units.filter(u => u.type !== 'cover').length;
        return tile(M.firstOfGroup[G.name], G.name, (lists ? lists + ' หน่วยงาน • ' : '') + unitCount(G) + ' คน');
      }).join('') + '</div></section>';
  }

  function renderToc(pg) {
    return head('สารบัญ' + (pg.part ? ' (ต่อ)' : ''), ['สารบัญ']) + '<div class="index">' + pg.lines.map(l => {
      const name = l.t === 'g' ? l.group.name : l.unit.name;
      return '<button class="' + (l.t === 'g' ? 'grp' : '') + '" data-go="' + l.page + '"><span>' + esc(name) + '</span><span class="n">' + (l.page + 1) + '</span></button>';
    }).join('') + '</div>';
  }

  function renderCover(pg) {
    const m = pg.unit.members[0];
    const p = m ? m.person : null;
    const others = M.units.filter(u => u.group === pg.group && u.type !== 'cover');
    return head(pg.group) +
      (p ? '<div class="profile" id="c_' + pg.unit.id + '_' + p.id + '">' + photo(p, 'lg') + '<div class="info">' +
        '<h2>' + nameHtml(p.name) + '</h2>' + (p.position ? '<div class="ps">' + esc(p.position) + '</div>' : '') +
        (p.phone ? '<div class="num"><span class="dot">' + icon('phone') + '</span>' + esc(p.phone) + '</div>' : '') +
        '<div class="acts">' + (p.phone ? '<a class="btn pri" href="tel:' + digits(p.phone) + '">' + icon('phone') + 'โทร</a>' : '') +
        '<button class="btn" data-pid="' + p.id + '">' + icon('info') + 'ดูเพิ่มเติม</button></div></div></div>'
        : '<div class="none">ยังไม่มีรายชื่อ</div>') +
      (others.length ? '<section class="block"><h2>หน่วยงานในฝ่าย</h2>' + unitTiles(others) + '</section>' : '');
  }

  function renderDivider(pg) {
    return head(pg.group) + '<section class="block"><h2>หน่วยงานในฝ่าย (' + pg.units.length + ')</h2>' + unitTiles(pg.units) + '</section>';
  }

  function renderList(pg) {
    // สองคอลัมน์ของหน่วยงานเดียวกัน = หัวข้อเดียว
    const secs = [];
    pg.cols.forEach(c => {
      const last = secs[secs.length - 1];
      if (last && last.unit.id === c.unit.id) last.items = last.items.concat(c.items);
      else secs.push({ unit: c.unit, items: c.items.slice(), cont: c.cont });
    });
    const names = secs.map(s => s.unit.name);
    return '<nav class="crumbs" aria-label="ตำแหน่งปัจจุบัน"><button data-go="0">' + icon('home') + 'หน้าหลัก</button>' +
      icon('next') + '<button data-go="' + M.firstOfGroup[pg.group] + '">' + esc(pg.group) + '</button>' +
      (names.length === 1 && names[0] !== pg.group ? icon('next') + '<span>' + esc(names[0]) + '</span>' : '') + '</nav>' +
      secs.map(s =>
      '<section class="sec" id="u_' + s.unit.id + '"><div class="sec-hd"><h2>' + esc(s.unit.name) + (s.cont ? ' (ต่อ)' : '') + '</h2>' +
      '<span class="count">' + s.unit.members.length + ' คน</span></div>' +
      (s.items.length ? '<div class="grid">' + s.items.map(m => card(s.unit, m)).join('') + '</div>' : '<div class="none">ยังไม่มีรายชื่อ</div>') +
      '</section>').join('');
  }

  function renderBack() {
    const s = D.settings || {};
    return '<div class="closing"><img src="' + esc(logoSrc()) + '" alt="" width="128" height="128">' +
      '<h1 class="title">' + esc(s.subtitle || '') + '</h1>' +
      (s.footer ? '<p class="eyebrow">' + esc(s.footer) + '</p>' : '') +
      '<div class="acts" style="justify-content:center">' + (s.phone ? '<a class="btn pri" href="tel:' + digits(s.phone) + '">' + icon('phone') + 'โทร ' + esc(s.phone) + '</a>' : '') +
      '<button class="btn" data-go="0">กลับหน้าแรก</button></div>' +
      (D.updated ? '<p class="updated">ปรับปรุงข้อมูล ' + esc(D.updated) + '</p>' : '') + '</div>';
  }

  const RENDER = { front: renderFront, toc: renderToc, cover: renderCover, divider: renderDivider, list: renderList, back: renderBack };

  /* ======================= mount ======================= */
  // เกณฑ์เดียวกับรุ่นเดิม เพื่อให้อุปกรณ์เดิมได้เลขหน้าเดิม
  function pickMode() {
    const small = innerWidth <= 640;
    const W = innerWidth - (small ? 12 : 128);
    const H = innerHeight - (small ? 178 : 156);
    return (W < 760 || W / H < 1.05) ? 'port' : 'land';
  }

  function mount(keepKey) {
    mode = pickMode();
    const P = paginate(mode);
    pages = P.pages; loc = P.loc; M.firstOfUnit = P.firstOfUnit; M.firstOfGroup = P.firstOfGroup;
    $('#pgTotal').textContent = '/ ' + pages.length;
    buildToc();

    let start = 0;
    if (keepKey && loc[keepKey] != null) start = loc[keepKey];
    else if (typeof keepKey === 'number') start = Math.min(keepKey, pages.length - 1);
    show(start);
  }

  function show(i, opt) {
    curIdx = Math.max(0, Math.min(i, pages.length - 1));
    const pg = pages[curIdx], view = $('#view');
    view.innerHTML = RENDER[pg.kind](pg);
    view.classList.remove('enter'); void view.offsetWidth; view.classList.add('enter');
    if (!(opt && opt.keepScroll)) window.scrollTo(0, 0);
    onPage();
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
    rT = setTimeout(() => { if (pages.length && pickMode() !== mode) mount(currentKey()); }, 250);
  });

  function onPage() {
    const n = curIdx + 1;
    $('#goPage').value = n;
    $('#bar').style.transform = 'scaleX(' + (n / pages.length) + ')';
    $('#fPrev').disabled = curIdx === 0;
    $('#fNext').disabled = curIdx === pages.length - 1;
    const pg = pages[curIdx];
    // รายชื่อลำดับที่เท่าไรถึงเท่าไรของทั้งเล่ม
    const size = x => x.kind === 'list' ? x.cols.reduce((a, c) => a + c.items.length, 0) : x.kind === 'cover' ? x.unit.members.length : 0;
    const total = pages.reduce((a, x) => a + size(x), 0), before = pages.slice(0, curIdx).reduce((a, x) => a + size(x), 0);
    $('#range').textContent = size(pg) ? 'แสดง ' + (before + 1) + (size(pg) > 1 ? ' - ' + (before + size(pg)) : '') + ' จาก ' + total + ' รายการ' : 'หน้า ' + n + ' จาก ' + pages.length;
    // หน้าแรก หน้าสุดท้าย และรอบหน้าปัจจุบัน
    const last = pages.length, from = Math.max(2, Math.min(n - 1, last - 4)), want = [1];
    for (let k = from; k <= Math.min(last - 1, from + 3 - (n > 2 && n < last - 1 ? 1 : 0)); k++) want.push(k);
    want.push(last);
    $('#nums').innerHTML = want.map((k, i) => (i && k - want[i - 1] > 1 ? '<span>…</span>' : '') +
      '<button class="btn' + (k === n ? ' pri" aria-current="page' : '') + '" data-go="' + (k - 1) + '">' + k + '</button>').join('');
    $('#sectLbl').textContent = 'หน้า ' + n + ' ' + pageLabel(pg);
    const onUnits = pg.kind === 'list' ? pg.cols.map(c => c.unit.id) : [];
    let first = null;
    document.querySelectorAll('#dtoc button').forEach(b => {
      const cur = b.dataset.unit ? onUnits.includes(b.dataset.unit)
        : b.dataset.group ? (pg.kind === 'cover' || pg.kind === 'divider') && pg.group === b.dataset.group
        : +b.dataset.go === curIdx;
      b.classList.toggle('cur', cur);
      if (cur) { b.setAttribute('aria-current', 'page'); first = first || b; } else b.removeAttribute('aria-current');
    });
    if (first) {
      const box = $('#dtoc'), r = first.getBoundingClientRect(), br = box.getBoundingClientRect();
      if (r.top < br.top || r.bottom > br.bottom) box.scrollTop += r.top - br.top - br.height / 3;
    }
    try { history.replaceState(null, '', '#p=' + n); } catch (e) {}
  }
  function pageLabel(pg) {
    if (pg.kind === 'list') return pg.cols.map(c => c.unit.name).filter((v, i, s) => s.indexOf(v) === i).join(' / ');
    if (pg.kind === 'cover' || pg.kind === 'divider') return pg.group;
    if (pg.kind === 'toc') return 'สารบัญ';
    return '';
  }

  function goTo(idx, opt) {
    opt = opt || {};
    if (idx == null || !pages.length) return;
    if (idx !== curIdx) show(idx);
    const target = (opt.cardId && document.getElementById(opt.cardId)) || (opt.anchor && document.getElementById(opt.anchor));
    if (!target) { if (!opt.cardId) window.scrollTo(0, 0); return; }
    requestAnimationFrame(() => {
      target.scrollIntoView({ block: opt.cardId ? 'center' : 'start' });
      if (opt.cardId) { target.classList.remove('flash'); void target.offsetWidth; target.classList.add('flash'); }
    });
  }
  const step = d => { if (curIdx + d >= 0 && curIdx + d < pages.length) show(curIdx + d); };

  /* ======================= สารบัญ ======================= */
  function buildToc() {
    const item = (go, name, extra, ic, count) => '<button' + extra + ' data-go="' + go + '">' + icon(ic) + '<span class="t">' + esc(name) + '</span>' +
      (count == null ? '' : '<span class="n" title="' + count + ' คน">' + count + '</span>') + '</button>';
    let h = item(0, 'หน้าหลัก', '', 'home');
    M.groups.forEach(G => {
      h += item(M.firstOfGroup[G.name], G.name, ' class="grp" data-group="' + esc(G.name) + '"', iconFor(G.name), unitCount(G));
      G.units.filter(u => u.type !== 'cover').forEach(u => h += item(M.firstOfUnit[u.id], u.name, ' class="sub" data-unit="' + u.id + '"', iconFor(u.name), u.members.length));
    });
    $('#dtoc').innerHTML = h;
  }
  // จอกว้าง: ปุ่มสารบัญซ่อน/แสดงแถบข้าง  จอแคบ: เปิดเป็นแผงเลื่อน
  function tocOpen() { return wide.matches ? !document.body.classList.contains('side-off') : document.body.classList.contains('drawer-on'); }
  function setToc(on) {
    if (wide.matches) document.body.classList.toggle('side-off', !on);
    else {
      document.body.classList.toggle('drawer-on', on);
      $('#shade').classList.toggle('on', on);
      if (on) setTimeout(() => $('#tocClose').focus(), 60);
    }
    $('#btnToc').setAttribute('aria-expanded', String(on));
  }
  function closeDrawer() { if (!wide.matches && tocOpen()) { setToc(false); $('#btnToc').focus(); } }
  wide.addEventListener('change', () => {
    document.body.classList.remove('drawer-on'); $('#shade').classList.remove('on');
    $('#btnToc').setAttribute('aria-expanded', String(tocOpen()));
  });

  /* ======================= search ======================= */
  let kb = -1, lastQ = '';
  function runSearch() {
    const raw = $('#q').value.trim();
    $('#searchBox').classList.toggle('has', !!raw);
    const box = $('#results');
    if (!raw) { openResults(false); lastQ = ''; return; }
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
        h += '<div class="ri" role="option" data-go="' + pg + '" data-anchor="u_' + u.id + '" data-label="' + esc(u.name) + '"><div class="photo sm">' + icon('unit') + '</div><div class="bd"><div class="nm">' + hl(u.name, raw) +
          '</div><div class="sub">' + esc(u.group) + ' • หน้า ' + (pg + 1) + ' • ' + u.members.length + ' คน</div></div></div>';
      });
    }
    if (hits.length) {
      h += '<div class="rs-sec">บุคลากร</div>';
      hits.slice(0, 60).forEach(({ p, ms }) => {
        h += '<div class="ri" role="option" data-pid="' + p.id + '" data-go="' + ms[0].page + '" data-card="' + ms[0].cardId + '">' + photo(p, 'sm') +
          '<div class="bd"><div class="nm">' + hl(p.name, raw) + '</div><div class="sub">' + hl(p.position || '', raw) + '</div>' +
          '<div class="chips">' + ms.map(m => '<button class="chip" data-pid="' + p.id + '" data-go="' + m.page + '" data-card="' + m.cardId + '">หน้า ' + (m.page + 1) + ' · ' + esc(shortU(m.unit.name)) + '</button>').join('') + '</div></div>' +
          (p.phone ? '<a class="call" href="tel:' + digits(p.phone) + '" onclick="event.stopPropagation()">' + icon('phone') + hl(p.phone, raw) + '</a>' : '') + '</div>';
      });
    }
    if (!hits.length && !units.length) h = '<div class="empty">' + icon('search') + '<b>ไม่พบ “' + esc(raw) + '”</b>ลองพิมพ์แค่ชื่อต้น หรือเลขท้ายเบอร์ 4 ตัว</div>';
    box.innerHTML = h;
    box.querySelectorAll('.ri').forEach((el, k) => el.id = 'opt' + k);
    box.scrollTop = 0;
    openResults(true);
  }
  function openResults(on) {
    $('#results').classList.toggle('open', on);
    $('#q').setAttribute('aria-expanded', String(on));
    if (!on) $('#q').removeAttribute('aria-activedescendant');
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
    openResults(false); $('#q').blur();
    const go = +el.dataset.go;
    goTo(go, { cardId: el.dataset.card, anchor: el.dataset.anchor });
    if (el.dataset.pid) {
      const p = M.persons[el.dataset.pid];
      const m = memberships(p.id).find(x => x.page === go);
      toast('<b>' + esc(p.name) + '</b><span>หน้า ' + (go + 1) + (m ? ' · ' + esc(m.unit.name) : '') + '</span>', p.phone);
    } else toast('<b>' + esc(el.dataset.label || '') + '</b><span>เปิดไปหน้า ' + (go + 1) + '</span>');
  }

  /* ======================= person dialog ======================= */
  function openPerson(pid) {
    const p = M.persons[pid]; if (!p) return;
    const ms = memberships(pid);
    $('#mBox').innerHTML = '<button class="iconbtn x" id="mX" aria-label="ปิด">' + icon('x') + '</button><div class="pd">' + photo(p, 'lg') +
      '<h3>' + nameHtml(p.name) + '</h3><div class="ps">' + esc(p.position || '') + '</div>' +
      (p.phone ? '<div class="acts"><a class="btn pri" href="tel:' + digits(p.phone) + '">' + icon('phone') + 'โทร ' + esc(p.phone) + '</a><button class="btn" data-copy="' + esc(p.phone) + '">' + icon('copy') + '<span>คัดลอกเบอร์</span></button></div>' : '') +
      '<div class="units">' + ms.map(m => '<button data-go="' + m.page + '" data-card="' + m.cardId + '"><span><b>' + esc(m.unit.name) + '</b><small>' + (m.duty ? dutyHtml(m.duty) : esc(m.unit.group)) + '</small></span><span class="go">หน้า ' + (m.page + 1) + '</span></button>').join('') + '</div></div>';
    const d = $('#modal');
    if (!d.open) d.showModal();
  }
  function closeModal() { const d = $('#modal'); if (d.open) d.close(); }

  let tT;
  function toast(html, phone) {
    $('#toastTxt').innerHTML = html;
    const t = $('#toastTel');
    t.hidden = !phone;
    if (phone) { t.href = 'tel:' + digits(phone); t.innerHTML = icon('phone') + esc(phone); }
    $('#toast').classList.add('on');
    clearTimeout(tT); tT = setTimeout(() => $('#toast').classList.remove('on'), 7000);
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
        items.forEach((x, k) => { x.classList.toggle('kb', k === kb); x.setAttribute('aria-selected', String(k === kb)); });
        q.setAttribute('aria-activedescendant', items[kb].id);
        items[kb].scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter') { const el = items[kb >= 0 ? kb : 0]; if (el && $('#results').classList.contains('open')) pick(el); }
      else if (e.key === 'Escape') { openResults(false); q.blur(); }
    });
    $('#clr').onclick = () => { q.value = ''; runSearch(); q.focus(); };
    $('#results').addEventListener('click', e => { const el = e.target.closest('[data-go]'); if (el) pick(el); });
    document.addEventListener('click', e => { if (!e.target.closest('#searchBox')) openResults(false); });
    $('#searchBox').addEventListener('focusout', e => { if (e.relatedTarget && !$('#searchBox').contains(e.relatedTarget)) openResults(false); });

    // คลิกในเนื้อหา: บัตรบุคคล / ลิงก์ไปหน้า
    $('#view').addEventListener('click', e => {
      const go = e.target.closest('[data-go]');
      if (go) { goTo(+go.dataset.go); return; }
      const c = e.target.closest('[data-pid]');
      if (c) openPerson(c.dataset.pid);
    });

    $('#home').onclick = () => goTo(0);
    $('#fPrev').onclick = () => step(-1);
    $('#fNext').onclick = () => step(1);
    $('#nums').addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) goTo(+b.dataset.go); });
    const gp = $('#goPage');
    const jump = () => { const n = parseInt(gp.value, 10); if (n >= 1 && n <= pages.length) goTo(n - 1); else gp.value = curIdx + 1; };
    gp.addEventListener('focus', () => gp.select());
    gp.addEventListener('keydown', e => { if (e.key === 'Enter') { jump(); gp.blur(); } });
    gp.addEventListener('change', jump);

    $('#btnToc').setAttribute('aria-expanded', String(tocOpen()));
    $('#btnToc').onclick = e => { e.stopPropagation(); openResults(false); setToc(!tocOpen()); };
    $('#tocClose').onclick = $('#shade').onclick = closeDrawer;
    $('#dtoc').addEventListener('click', e => { const a = e.target.closest('[data-go]'); if (a) { closeDrawer(); goTo(+a.dataset.go, { anchor: a.dataset.unit && 'u_' + a.dataset.unit }); } });

    $('#modal').addEventListener('click', e => {
      if (e.target === $('#modal') || e.target.closest('#mX')) return closeModal();
      const cp = e.target.closest('[data-copy]');
      if (cp) {
        const done = ok => cp.querySelector('span').textContent = ok ? 'คัดลอกแล้ว' : 'คัดลอกไม่ได้';
        if (navigator.clipboard) navigator.clipboard.writeText(cp.dataset.copy).then(() => done(true), () => done(false)); else done(false);
        return;
      }
      const u = e.target.closest('[data-go]');
      if (u) { closeModal(); goTo(+u.dataset.go, { cardId: u.dataset.card }); }
    });
    $('#toastX').onclick = () => $('#toast').classList.remove('on');
    $('#btnFull').onclick = () => { const d = document; if (!d.fullscreenElement) (d.documentElement.requestFullscreen || function () {}).call(d.documentElement); else d.exitFullscreen(); };

    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') closeDrawer();
      if (e.target.tagName === 'INPUT' || $('#modal').open || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'ArrowRight') step(1);
      else if (e.key === 'ArrowLeft') step(-1);
      else if (e.key === '/') { e.preventDefault(); q.focus(); }
    });

    // ปัดซ้าย/ขวาเพื่อเปลี่ยนหน้า (เหมือนรุ่นเดิม)
    let sx = 0, sy = 0;
    $('#view').addEventListener('touchstart', e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
    $('#view').addEventListener('touchend', e => {
      const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 2) step(dx < 0 ? 1 : -1);
    }, { passive: true });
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
