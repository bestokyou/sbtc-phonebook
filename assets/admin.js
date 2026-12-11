/* หลังบ้านสมุดโทรศัพท์ — จัดการหน่วยงาน บุคลากร รูปถ่าย และตั้งค่า */
(function () {
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const { esc, initials, norm, digits, photoUrl } = PB;
  const MODE = PB.hasApi() ? 'api' : 'local';
  const LOCAL_KEY = 'pb_admin_local_v1';

  let bound = false, tT;
  const S = { data: null, base: '', version: 0, unitSel: null, filter: '', pfilter: {}, editing: null };

  /* ============================ start ============================ */
  async function init() {
    if (MODE === 'api') {
      if (sessionStorage.getItem('pb_token')) {
        try { await PB.post('check'); return startApp(); } catch (e) { sessionStorage.removeItem('pb_token'); }
      }
      show('login');
    } else startApp();
  }

  function show(v) {
    $('#vLogin').classList.toggle('hidden', v !== 'login');
    $('#vApp').classList.toggle('hidden', v !== 'app');
  }

  $('#loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    $('#loginErr').textContent = ''; $('#loginBtn').disabled = true;
    $('#loginBtn').innerHTML = '<span class="spin"></span>กำลังตรวจสอบ…';
    try {
      const r = await PB.post('login', { password: $('#pw').value });
      sessionStorage.setItem('pb_token', r.token);
      S.defaultPassword = r.defaultPassword;
      startApp();
    } catch (err) { $('#loginErr').textContent = err.message; }
    $('#loginBtn').disabled = false; $('#loginBtn').textContent = 'เข้าสู่ระบบ';
  });

  async function startApp() {
    show('app');
    $('#modePill').textContent = MODE === 'api' ? 'เชื่อมต่อ Google Sheets' : 'โหมดออฟไลน์ (เก็บในเครื่อง)';
    $('#btnLogout').classList.toggle('hidden', MODE !== 'api');
    $('#pwPanel').classList.toggle('hidden', MODE !== 'api');
    bindUI();
    await reload();
  }

  async function reload() {
    try {
      if (MODE === 'api') {
        const r = await fetch(PB.CFG.API_URL + '?action=data&t=' + Date.now()).then(r => r.json());
        if (!r.ok) throw new Error(r.error);
        setData(r.data, r.data.version || 0);
      } else {
        const local = localStorage.getItem(LOCAL_KEY);
        if (local) setData(JSON.parse(local), 0);
        else setData(await fetch(PB.CFG.SEED_URL + '?t=' + Date.now()).then(r => r.json()), 0);
      }
    } catch (e) { toast('โหลดข้อมูลไม่สำเร็จ: ' + e.message, true); }
  }

  function setData(d, ver) {
    d.settings = d.settings || {}; d.units = d.units || []; d.people = d.people || []; d.entries = d.entries || [];
    delete d.version; delete d.updated;
    S.data = d; S.version = ver; S.base = JSON.stringify(d);
    $('#hdSub').textContent = d.settings._updated ? 'บันทึกล่าสุด ' + d.settings._updated : '';
    renderAll(); dirtyCheck();
  }

  function renderAll() { renderBanners(); renderUnits(); renderUnitEditor(); renderPeople(); renderSettings(); renderLists(); }

  function renderBanners() {
    let h = '';
    if (MODE === 'local') h += '<div class="banner"><span><b>ยังไม่ได้เชื่อมต่อ Google Sheets</b> — การแก้ไขจะเก็บไว้ในเบราว์เซอร์เครื่องนี้เท่านั้น เมื่อแก้เสร็จให้ไปแท็บ “สำรอง / นำเข้า” ดาวน์โหลด seed.json แล้วอัปโหลดแทนไฟล์เดิมใน GitHub (หรือใส่ API_URL ใน assets/config.js)</span></div>';
    if (MODE === 'api' && !S.data.people.length) h += '<div class="banner"><span><b>ฐานข้อมูลยังว่าง</b> — เริ่มจากข้อมูลสมุดเล่มเดิมได้เลย</span> <button class="btn sm" id="bnImport">นำเข้าข้อมูลตั้งต้น</button></div>';
    if (S.defaultPassword) h += '<div class="banner"><span><b>ยังใช้รหัสผ่านเริ่มต้นอยู่</b> — ไปแท็บ “ตั้งค่า” เพื่อเปลี่ยนรหัสผ่าน</span></div>';
    $('#banners').innerHTML = h;
    const b = $('#bnImport'); if (b) b.onclick = importSeed;
  }

  /* ============================ dirty / save ============================ */
  function dirtyCheck() {
    const dirty = JSON.stringify(S.data) !== S.base;
    $('#savebar').classList.toggle('dirty', dirty);
    $('#saveMsg').textContent = dirty ? 'มีการแก้ไขที่ยังไม่บันทึก' : 'ข้อมูลเป็นปัจจุบัน';
    $('#btnSave').disabled = !dirty; $('#btnDiscard').disabled = !dirty;
    return dirty;
  }
  function changed() { dirtyCheck(); }

  async function save() {
    const btn = $('#btnSave');
    btn.disabled = true; btn.innerHTML = '<span class="spin"></span>กำลังบันทึก…';
    try {
      if (MODE === 'api') {
        const r = await PB.post('saveAll', { data: S.data, version: S.version });
        S.version = r.version; S.data.settings._updated = r.updated;
        $('#hdSub').textContent = 'บันทึกล่าสุด ' + r.updated;
        toast('บันทึกเรียบร้อย ✓ หน้าสมุดอัปเดตแล้ว');
      } else {
        localStorage.setItem(LOCAL_KEY, JSON.stringify(S.data));
        toast('บันทึกในเครื่องแล้ว — อย่าลืมดาวน์โหลด seed.json ไปอัปโหลดขึ้น GitHub');
      }
      S.base = JSON.stringify(S.data);
    } catch (e) {
      if (e.code === 'AUTH') { toast(e.message, true); sessionStorage.removeItem('pb_token'); show('login'); }
      else toast(e.message, true);
    }
    btn.textContent = 'บันทึก'; dirtyCheck();
  }

  window.addEventListener('beforeunload', e => { if (S.data && dirtyCheck()) { e.preventDefault(); e.returnValue = ''; } });

  /* ============================ helpers ============================ */
  const unitById = id => S.data.units.find(u => u.id === id);
  const personById = id => S.data.people.find(p => p.id === id);
  const membersOf = uid => S.data.entries.filter(e => e.unitId === uid).sort((a, b) => a.order - b.order);
  const unitsOfPerson = pid => S.data.entries.filter(e => e.personId === pid).map(e => ({ e, u: unitById(e.unitId) })).filter(x => x.u);
  function nextId(prefix, list, pad) {
    const n = list.reduce((m, x) => Math.max(m, parseInt(String(x.id).replace(/\D/g, ''), 10) || 0), 0) + 1;
    return prefix + String(n).padStart(pad, '0');
  }
  function renumber(uid) { membersOf(uid).forEach((e, i) => e.order = i + 1); }
  function sortedUnits() { return S.data.units.slice().sort((a, b) => a.order - b.order); }
  function thumb(p, cls) {
    const u = photoUrl(p && p.photo);
    return '<div class="' + cls + '">' + (u ? '<img alt="" src="' + esc(u) + '" onerror="this.remove()">' : '') + (u ? '' : esc(initials(p && p.name))) + '</div>';
  }

  /* ============================ UNITS ============================ */
  function renderUnits() {
    const us = sortedUnits();
    let h = '', lastG = null;
    us.forEach((u, i) => {
      if (u.group !== lastG) { h += '<div class="ugrp">' + esc(u.group || '(ไม่ระบุฝ่าย)') + '</div>'; lastG = u.group; }
      h += '<div class="uit' + (u.id === S.unitSel ? ' on' : '') + '" data-u="' + u.id + '">' +
        '<span class="nm">' + esc(u.name) + '</span>' + (u.type === 'cover' ? '<span class="badge">ผู้บริหาร</span>' : '') +
        '<span class="ct">' + membersOf(u.id).length + '</span>' +
        '<button class="ib" data-mv="-1" ' + (i === 0 ? 'disabled' : '') + ' title="ขึ้น">▲</button>' +
        '<button class="ib" data-mv="1" ' + (i === us.length - 1 ? 'disabled' : '') + ' title="ลง">▼</button></div>';
    });
    $('#ulist').innerHTML = h || '<div class="empty">ยังไม่มีหน่วยงาน</div>';
  }

  function renderUnitEditor() {
    const u = unitById(S.unitSel);
    if (!u) { $('#uedit').innerHTML = '<div class="empty">เลือกหน่วยงานทางซ้ายเพื่อแก้ไข</div>'; return; }
    const ms = membersOf(u.id);
    $('#uedit').innerHTML =
      '<h2>แก้ไขหน่วยงาน <button class="btn sm danger" id="uDel">ลบหน่วยงาน</button></h2>' +
      '<div class="grid2"><div><label class="f">ชื่อหน่วยงาน / แผนก</label><input class="i" id="uName" value="' + esc(u.name) + '"></div>' +
      '<div><label class="f">อยู่ในฝ่าย (หัวข้อใหญ่)</label><input class="i" id="uGroup" list="grpList" value="' + esc(u.group) + '"></div></div>' +
      '<label class="f">รูปแบบหน้า</label><select class="i" id="uType">' +
      '<option value="list"' + (u.type !== 'cover' ? ' selected' : '') + '>รายชื่อ (การ์ดหลายคน)</option>' +
      '<option value="cover"' + (u.type === 'cover' ? ' selected' : '') + '>หน้าผู้บริหาร (1 คน เต็มหน้า เป็นหน้าเปิดของฝ่าย)</option></select>' +
      '<label class="f" style="margin-top:16px">สมาชิก ' + ms.length + ' คน <span class="muted" style="font-weight:400">— เรียงตามที่จะแสดงในสมุด ใส่ “หัวหน้า…” ไว้ต้นข้อความหน้าที่เพื่อไฮไลต์การ์ด</span></label>' +
      '<div id="mems">' + ms.map((e, i) => {
        const p = personById(e.personId) || { name: '(ไม่พบ)' };
        return '<div class="mem" data-pid="' + e.personId + '">' + thumb(p, 'th') +
          '<div class="who" data-edit="' + e.personId + '"><b>' + esc(p.name) + '</b><small>' + esc(p.position || '') + (p.phone ? ' • ' + esc(p.phone) : '') + '</small></div>' +
          '<input class="i" data-duty="' + e.personId + '" value="' + esc(e.duty) + '" placeholder="หน้าที่ในหน่วยงานนี้ เช่น หัวหน้างาน…">' +
          '<div class="ord"><button class="ib" data-mmv="-1" ' + (i === 0 ? 'disabled' : '') + '>▲</button><button class="ib" data-mmv="1" ' + (i === ms.length - 1 ? 'disabled' : '') + '>▼</button>' +
          '<button class="ib" data-mrm title="เอาออกจากหน่วยงาน" style="color:var(--danger)">✕</button></div></div>';
      }).join('') + '</div>' +
      '<div class="addbox"><input class="i" id="addMem" placeholder="+ พิมพ์ชื่อเพื่อเพิ่มคนเข้าหน่วยงานนี้" autocomplete="off"><div class="dd hidden" id="addDD"></div></div>';

    $('#uName').oninput = e => { u.name = e.target.value; renderUnits(); changed(); };
    $('#uGroup').oninput = e => { u.group = e.target.value; changed(); };
    $('#uGroup').onchange = () => { renderUnits(); renderLists(); };
    $('#uType').onchange = e => { u.type = e.target.value; renderUnits(); changed(); };
    $('#uDel').onclick = () => {
      if (!confirm('ลบหน่วยงาน “' + u.name + '” ? (บุคลากรไม่ถูกลบ)')) return;
      S.data.units = S.data.units.filter(x => x.id !== u.id);
      S.data.entries = S.data.entries.filter(x => x.unitId !== u.id);
      sortedUnits().forEach((x, i) => x.order = i + 1);
      S.unitSel = null; renderUnits(); renderUnitEditor(); renderPeople(); changed();
    };
    const add = $('#addMem'), dd = $('#addDD');
    add.oninput = () => {
      const q = norm(add.value);
      if (!q) { dd.classList.add('hidden'); return; }
      const inUnit = new Set(ms.map(e => e.personId));
      const found = S.data.people.filter(p => !inUnit.has(p.id) && (norm(p.name).includes(q) || digits(p.phone).includes(digits(add.value) || '@'))).slice(0, 12);
      dd.innerHTML = found.map(p => '<div data-add="' + p.id + '"><span>' + esc(p.name) + '</span><small>' + esc(p.position || '') + '</small></div>').join('') +
        '<div data-new="1"><span>สร้างบุคลากรใหม่ “' + esc(add.value.trim()) + '”</span></div>';
      dd.classList.remove('hidden');
    };
    add.onblur = () => setTimeout(() => dd.classList.add('hidden'), 200);
    dd.onmousedown = e => {
      const a = e.target.closest('[data-add],[data-new]'); if (!a) return;
      let pid = a.dataset.add;
      if (a.dataset.new) {
        const p = { id: nextId('P', S.data.people, 3), name: add.value.trim(), position: '', phone: '', photo: '' };
        S.data.people.push(p); pid = p.id;
      }
      S.data.entries.push({ unitId: u.id, personId: pid, duty: '', order: ms.length + 1 });
      renderUnitEditor(); renderUnits(); renderPeople(); changed();
      setTimeout(() => { const el = $('[data-duty="' + pid + '"]'); if (el) el.focus(); if (a.dataset.new) openPerson(pid); }, 50);
    };
  }

  function bindUnits() {
    $('#ulist').addEventListener('click', e => {
      const it = e.target.closest('.uit'); if (!it) return;
      const mv = e.target.closest('[data-mv]');
      if (mv) {
        const us = sortedUnits(), i = us.findIndex(x => x.id === it.dataset.u), j = i + +mv.dataset.mv;
        if (j < 0 || j >= us.length) return;
        [us[i], us[j]] = [us[j], us[i]]; us.forEach((x, k) => x.order = k + 1);
        renderUnits(); changed(); return;
      }
      S.unitSel = it.dataset.u; renderUnits(); renderUnitEditor();
      if (innerWidth < 860) $('#uedit').scrollIntoView({ behavior: 'smooth' });
    });
    $('#uedit').addEventListener('input', e => {
      const d = e.target.dataset.duty; if (!d) return;
      const en = S.data.entries.find(x => x.unitId === S.unitSel && x.personId === d); if (en) { en.duty = e.target.value; changed(); }
    });
    $('#uedit').addEventListener('click', e => {
      const row = e.target.closest('.mem');
      const ed = e.target.closest('[data-edit]'), th = e.target.closest('.th');
      if (ed || (th && row)) return openPerson(ed ? ed.dataset.edit : row.dataset.pid);
      if (!row) return;
      const pid = row.dataset.pid;
      if (e.target.closest('[data-mrm]')) {
        S.data.entries = S.data.entries.filter(x => !(x.unitId === S.unitSel && x.personId === pid));
        renumber(S.unitSel); renderUnitEditor(); renderUnits(); renderPeople(); changed(); return;
      }
      const mv = e.target.closest('[data-mmv]');
      if (mv) {
        const ms = membersOf(S.unitSel), i = ms.findIndex(x => x.personId === pid), j = i + +mv.dataset.mmv;
        if (j < 0 || j >= ms.length) return;
        [ms[i].order, ms[j].order] = [ms[j].order, ms[i].order];
        renderUnitEditor(); changed();
      }
    });
    $('#addUnit').onclick = () => {
      const sel = unitById(S.unitSel);
      const u = { id: nextId('U', S.data.units, 2), name: 'หน่วยงานใหม่', group: sel ? sel.group : '', type: 'list', order: 0 };
      // แทรกต่อจากหน่วยงานที่เลือก
      const us = sortedUnits(); const at = sel ? us.indexOf(sel) + 1 : us.length;
      us.splice(at, 0, u); us.forEach((x, k) => x.order = k + 1);
      S.data.units.push(u); S.unitSel = u.id;
      renderUnits(); renderUnitEditor(); changed();
      setTimeout(() => { $('#uName').select(); $('#uName').focus(); }, 30);
    };
  }

  /* ============================ PEOPLE ============================ */
  function renderPeople() {
    const q = norm($('#pq').value), qd = digits($('#pq').value), f = S.pfilter;
    let list = S.data.people.filter(p => {
      if (q && !(norm(p.name + p.position).includes(q) || (qd.length >= 3 && digits(p.phone).includes(qd)))) return false;
      if (f.nophoto && p.photo) return false;
      if (f.nophone && p.phone) return false;
      if (f.nounit && unitsOfPerson(p.id).length) return false;
      return true;
    });
    $('#pcount').textContent = 'แสดง ' + list.length + ' จาก ' + S.data.people.length + ' คน';
    $('#pgrid').innerHTML = list.map(p => {
      const n = unitsOfPerson(p.id).length;
      return '<div class="pc" data-p="' + p.id + '">' + thumb(p, 'th') + '<div class="bd"><b>' + esc(p.name) + '</b><small>' + esc(p.position || '—') + '</small>' +
        '<small' + (p.phone ? '' : ' class="warn"') + '>' + (p.phone ? esc(p.phone) : 'ยังไม่มีเบอร์') + '</small>' +
        '<small' + (n ? '' : ' class="warn"') + '>' + (n ? n + ' หน่วยงาน' : 'ไม่สังกัดหน่วยงาน (ไม่แสดงในสมุด)') + '</small></div></div>';
    }).join('') || '<div class="empty">ไม่พบ</div>';
  }

  function bindPeople() {
    $('#pq').oninput = renderPeople;
    $$('.fchip').forEach(b => b.onclick = () => { S.pfilter[b.dataset.f] = !S.pfilter[b.dataset.f]; b.classList.toggle('on'); renderPeople(); });
    $('#pgrid').onclick = e => { const c = e.target.closest('[data-p]'); if (c) openPerson(c.dataset.p); };
    $('#addPerson').onclick = () => {
      const p = { id: nextId('P', S.data.people, 3), name: '', position: '', phone: '', photo: '' };
      S.data.people.push(p); openPerson(p.id, true);
    };
  }

  /* ---------- person modal ---------- */
  function openPerson(pid, isNew) {
    const p = personById(pid); if (!p) return;
    S.editing = { id: pid, draft: Object.assign({}, p), isNew: !!isNew };
    $('#pmTitle').textContent = isNew ? 'เพิ่มบุคลากร' : 'แก้ไขบุคลากร';
    $('#pmName').value = p.name; $('#pmPos').value = p.position || ''; $('#pmPhone').value = p.phone || ''; $('#pmPhotoUrl').value = p.photo || '';
    drawPmPhoto();
    const us = unitsOfPerson(pid);
    $('#pmUnits').innerHTML = us.length ? us.map(x => '<div><span><b>' + esc(x.u.name) + '</b><br><small>' + esc(x.e.duty || '—') + '</small></span><button class="btn sm" data-gou="' + x.u.id + '">ไปที่หน่วยงาน</button></div>').join('')
      : '<div class="muted">ยังไม่สังกัดหน่วยงานใด — เพิ่มได้จากแท็บ “หน่วยงาน” (คนที่ไม่สังกัดจะไม่แสดงในสมุด)</div>';
    $('#pModal').classList.add('on');
    setTimeout(() => $('#pmName').focus(), 50);
  }
  function drawPmPhoto() {
    const u = photoUrl(S.editing.draft.photo);
    $('#pmPhoto').innerHTML = u ? '<img alt="" src="' + esc(u) + '">' : esc(initials(S.editing.draft.name || $('#pmName').value));
  }
  function closePerson(commit) {
    const ed = S.editing; if (!ed) return;
    const p = personById(ed.id);
    if (commit) {
      const name = $('#pmName').value.trim();
      if (!name) { toast('กรุณาใส่ชื่อ', true); return; }
      Object.assign(p, { name, position: $('#pmPos').value.trim(), phone: fmtPhone($('#pmPhone').value), photo: $('#pmPhotoUrl').value.trim() });
      changed();
    } else if (ed.isNew) {
      S.data.people = S.data.people.filter(x => x.id !== ed.id);
    }
    S.editing = null; $('#pModal').classList.remove('on');
    renderPeople(); renderUnitEditor(); renderLists();
  }
  function fmtPhone(s) {
    const d = digits(s);
    if (d.length === 10) return d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6);
    if (d.length === 9) return d.slice(0, 2) + '-' + d.slice(2, 5) + '-' + d.slice(5);
    return String(s || '').trim();
  }
  function bindPersonModal() {
    $('#pmX').onclick = $('#pmCancel').onclick = () => closePerson(false);
    $('#pmOk').onclick = () => closePerson(true);
    $('#pmName').oninput = () => { if (!S.editing.draft.photo) drawPmPhoto(); };
    $('#pmPhotoUrl').oninput = e => { S.editing.draft.photo = e.target.value.trim(); drawPmPhoto(); };
    $('#pmDelPhoto').onclick = () => { S.editing.draft.photo = ''; $('#pmPhotoUrl').value = ''; drawPmPhoto(); };
    $('#pmUp').onclick = () => pickImage(4 / 5, MODE === 'api' ? 480 : 240, async dataUrl => {
      const name = ($('#pmName').value || S.editing.id).trim();
      const url = await storeImage(dataUrl, S.editing.id + '_' + name);
      if (url) { S.editing.draft.photo = url; $('#pmPhotoUrl').value = url; drawPmPhoto(); }
    });
    $('#pmDel').onclick = () => {
      const p = personById(S.editing.id);
      if (!confirm('ลบ “' + (p.name || 'บุคลากรใหม่') + '” ออกจากสมุดทั้งหมด?')) return;
      S.data.people = S.data.people.filter(x => x.id !== p.id);
      S.data.entries = S.data.entries.filter(x => x.personId !== p.id);
      S.editing = null; $('#pModal').classList.remove('on');
      renderPeople(); renderUnitEditor(); renderUnits(); changed();
    };
    $('#pmUnits').onclick = e => {
      const b = e.target.closest('[data-gou]'); if (!b) return;
      closePerson(true); if (S.editing) return;
      S.unitSel = b.dataset.gou; switchTab('units'); renderUnits(); renderUnitEditor();
    };
    $('#pModal').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') closePerson(true); if (e.key === 'Escape') closePerson(false); });
  }

  /* ---------- image upload ---------- */
  function pickImage(ratio, width, cb) {
    const inp = $('#fileImg');
    inp.value = '';
    inp.onchange = () => {
      const f = inp.files[0]; if (!f) return;
      const img = new Image();
      img.onload = () => {
        const W = width, H = Math.round(width / ratio);
        let sw = img.width, sh = img.width / ratio;
        if (sh > img.height) { sh = img.height; sw = sh * ratio; }
        const sx = (img.width - sw) / 2, sy = Math.max(0, (img.height - sh) * 0.15); // เอียงไปด้านบน (ให้เห็นหน้า)
        const c = document.createElement('canvas'); c.width = W; c.height = H;
        const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
        g.drawImage(img, sx, sy, sw, sh, 0, 0, W, H);
        cb(c.toDataURL('image/jpeg', .85));
        URL.revokeObjectURL(img.src);
      };
      img.onerror = () => toast('เปิดไฟล์รูปไม่ได้', true);
      img.src = URL.createObjectURL(f);
    };
    inp.click();
  }
  async function storeImage(dataUrl, name) {
    if (MODE !== 'api') return dataUrl; // ออฟไลน์: เก็บรูปในข้อมูลเลย
    toast('กำลังอัปโหลดรูป…');
    try { const r = await PB.post('uploadPhoto', { name, dataUrl }); toast('อัปโหลดรูปแล้ว ✓ (กด “ตกลง” และ “บันทึก”)'); return r.url; }
    catch (e) { toast(e.message, true); return null; }
  }

  /* ============================ SETTINGS ============================ */
  function renderSettings() {
    $$('[data-s]').forEach(i => i.value = S.data.settings[i.dataset.s] || '');
    drawLogo();
  }
  function drawLogo() {
    const u = photoUrl(S.data.settings.logo);
    $('#logoPrev').innerHTML = u ? '<img alt="" src="' + esc(u) + '" style="object-fit:contain">' : '<img alt="" src="assets/logo.png" style="object-fit:contain">';
  }
  function bindSettings() {
    $$('[data-s]').forEach(i => i.oninput = () => { S.data.settings[i.dataset.s] = i.value; if (i.dataset.s === 'logo') drawLogo(); changed(); });
    $('#logoUp').onclick = () => pickImage(1, 300, async d => {
      const url = await storeImage(d, 'logo'); if (url) { S.data.settings.logo = url; renderSettings(); changed(); }
    });
    $('#pwSave').onclick = async () => {
      try { await PB.post('changePassword', { oldPassword: $('#pwOld').value, newPassword: $('#pwNew').value });
        toast('เปลี่ยนรหัสผ่านแล้ว ✓'); $('#pwOld').value = $('#pwNew').value = ''; S.defaultPassword = false; renderBanners(); }
      catch (e) { toast(e.message, true); }
    };
  }

  /* ============================ BACKUP ============================ */
  function bindBackup() {
    $('#dlJson').onclick = () => {
      const out = Object.assign({}, S.data);
      const blob = new Blob([JSON.stringify(out, null, 1)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'seed.json'; a.click();
    };
    $('#importSeed').onclick = importSeed;
    $('#importFile').onchange = e => {
      const f = e.target.files[0]; if (!f) return;
      f.text().then(t => {
        const d = JSON.parse(t);
        if (!d.people || !d.units) throw new Error('ไฟล์ไม่ใช่ข้อมูลสมุดโทรศัพท์');
        replaceData(d);
      }).catch(err => toast(err.message, true));
    };
  }
  async function importSeed() {
    if (S.data.people.length && !confirm('แทนที่ข้อมูลปัจจุบันทั้งหมดด้วยข้อมูลตั้งต้น?')) return;
    try { replaceData(await fetch(PB.CFG.SEED_URL + '?t=' + Date.now()).then(r => r.json())); }
    catch (e) { toast('โหลด seed.json ไม่ได้', true); }
  }
  function replaceData(d) {
    const base = S.base, ver = S.version;
    setData(d, ver); S.base = base; dirtyCheck(); renderBanners();
    toast('นำเข้าแล้ว ' + d.people.length + ' คน — กด “บันทึก” เพื่อยืนยัน');
  }

  /* ============================ misc ============================ */
  function renderLists() {
    $('#posList').innerHTML = [...new Set(S.data.people.map(p => p.position).filter(Boolean))].sort().map(v => '<option value="' + esc(v) + '">').join('');
    $('#grpList').innerHTML = [...new Set(S.data.units.map(u => u.group).filter(Boolean))].map(v => '<option value="' + esc(v) + '">').join('');
  }
  function switchTab(t) {
    $$('.tab').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
    $$('[data-pane]').forEach(p => p.classList.toggle('hidden', p.dataset.pane !== t));
  }
  function bindUI() {
    if (bound) return; bound = true;
    $$('.tab').forEach(b => b.onclick = () => switchTab(b.dataset.tab));
    bindUnits(); bindPeople(); bindPersonModal(); bindSettings(); bindBackup();
    $('#btnSave').onclick = save;
    $('#btnDiscard').onclick = () => { if (confirm('ยกเลิกการแก้ไขทั้งหมดที่ยังไม่บันทึก?')) { setData(JSON.parse(S.base), S.version); } };
    $('#btnReload').onclick = () => { if (dirtyCheck() && !confirm('มีการแก้ไขที่ยังไม่บันทึก จะโหลดใหม่และทิ้งการแก้ไข?')) return; reload(); };
    $('#btnLogout').onclick = () => { sessionStorage.removeItem('pb_token'); location.reload(); };
    document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); if (dirtyCheck()) save(); } });
  }
  function toast(msg, bad) {
    const t = $('#toastx'); t.textContent = msg; t.classList.toggle('bad', !!bad); t.classList.add('on');
    clearTimeout(tT); tT = setTimeout(() => t.classList.remove('on'), bad ? 6000 : 3500);
  }

  // เรียกท้ายไฟล์: ถ้ามีข้อมูลในเครื่อง การแสดงผลจะทำงานทันที จึงต้องให้ประกาศฟังก์ชันครบก่อน
  init();
})();
