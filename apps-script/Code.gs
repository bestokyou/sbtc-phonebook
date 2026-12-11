/**
 * สมุดโทรศัพท์บุคลากร — Backend API (Google Sheets + Apps Script)
 * หน้าเว็บอยู่บน GitHub Pages แล้วเรียก API นี้
 *
 * GET  ?action=data            → ข้อมูลทั้งหมด (สาธารณะ)
 * POST {action:'login', password}
 * POST {action:'saveAll', token, data, version}       บันทึกทั้งชุด (กันเขียนทับด้วยเลขเวอร์ชัน)
 * POST {action:'uploadPhoto', token, name, dataUrl}   อัปโหลดรูปขึ้น Drive คืนลิงก์รูป
 * POST {action:'changePassword', token, oldPassword, newPassword}
 *
 * ติดตั้ง: ดู README.md
 * ไม่มีรหัสผ่านในโค้ด: ตั้งเองที่ การตั้งค่าโปรเจกต์ → พร็อพเพอร์ตี้ของสคริปต์ ชื่อ NEW_PASSWORD
 */

const TOKEN_HOURS = 8;

const T = {
  settings: { name: 'ตั้งค่า', cols: ['key', 'value'] },
  units:    { name: 'หน่วยงาน', cols: ['id', 'name', 'group', 'type', 'order'] },
  people:   { name: 'บุคลากร', cols: ['id', 'name', 'position', 'phone', 'photo'] },
  entries:  { name: 'สังกัด', cols: ['unitId', 'personId', 'duty', 'order'] },
  log:      { name: 'บันทึกการแก้ไข', cols: ['เวลา', 'การกระทำ', 'รายละเอียด'] },
};

/* ============================ HTTP ============================ */

function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) || 'data';
    if (action === 'data') return json_({ ok: true, data: getData_() });
    if (action === 'ping') return json_({ ok: true, version: version_() });
    return json_({ ok: false, error: 'unknown action' });
  } catch (err) {
    return json_({ ok: false, error: String(err.message || err) });
  }
}

function doPost(e) {
  let body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'รูปแบบข้อมูลไม่ถูกต้อง' }); }
  try {
    switch (body.action) {
      case 'login': return json_(login_(body.password));
      case 'saveAll': auth_(body.token); return json_(saveAll_(body.data, body.version));
      case 'uploadPhoto': auth_(body.token); return json_(uploadPhoto_(body.name, body.dataUrl));
      case 'changePassword': auth_(body.token); return json_(changePassword_(body.oldPassword, body.newPassword));
      case 'check': auth_(body.token); return json_({ ok: true });
      default: return json_({ ok: false, error: 'unknown action' });
    }
  } catch (err) {
    return json_({ ok: false, error: String(err.message || err), code: err.code || '' });
  }
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/* ============================ AUTH ============================ */

function hash_(s) {
  const salt = PropertiesService.getScriptProperties().getProperty('SALT') || '';
  const raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + String(s), Utilities.Charset.UTF_8);
  return raw.map(b => ('0' + (b & 0xff).toString(16)).slice(-2)).join('');
}

function login_(password) {
  const props = PropertiesService.getScriptProperties();
  ensurePassword_();
  // หน่วงเล็กน้อยกันเดารหัสรัว ๆ
  const fails = Number(CacheService.getScriptCache().get('fails') || 0);
  if (fails >= 10) throw new Error('ใส่รหัสผิดหลายครั้ง กรุณารอ 10 นาที');
  if (hash_(password) !== props.getProperty('PASS_HASH')) {
    CacheService.getScriptCache().put('fails', String(fails + 1), 600);
    Utilities.sleep(800);
    return { ok: false, error: 'รหัสผ่านไม่ถูกต้อง' };
  }
  const token = Utilities.getUuid();
  CacheService.getScriptCache().put('tok_' + token, '1', TOKEN_HOURS * 3600);
  log_('เข้าสู่ระบบ', '');
  return { ok: true, token: token, version: version_() };
}

function auth_(token) {
  if (!token || !CacheService.getScriptCache().get('tok_' + token)) {
    const e = new Error('หมดเวลาเข้าสู่ระบบ กรุณาเข้าสู่ระบบใหม่'); e.code = 'AUTH'; throw e;
  }
}

function ensurePassword_() {
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('SALT')) props.setProperty('SALT', Utilities.getUuid());
  if (!props.getProperty('PASS_HASH') || props.getProperty('NEW_PASSWORD')) applyNewPassword_();
}

/** ตั้งรหัสจากพร็อพเพอร์ตี้ NEW_PASSWORD แล้วลบค่านั้นทิ้ง (เก็บไว้เฉพาะค่าแฮช) */
function applyNewPassword_() {
  const props = PropertiesService.getScriptProperties();
  const p = String(props.getProperty('NEW_PASSWORD') || '');
  if (p.length < 6) throw new Error('ยังไม่ได้ตั้งรหัสผ่าน: เพิ่มพร็อพเพอร์ตี้ NEW_PASSWORD (อย่างน้อย 6 ตัวอักษร) ในการตั้งค่าโปรเจกต์ Apps Script');
  props.setProperty('PASS_HASH', hash_(p));
  props.deleteProperty('NEW_PASSWORD');
}

function changePassword_(oldP, newP) {
  const props = PropertiesService.getScriptProperties();
  if (hash_(oldP) !== props.getProperty('PASS_HASH')) throw new Error('รหัสผ่านเดิมไม่ถูกต้อง');
  if (!newP || String(newP).length < 6) throw new Error('รหัสผ่านใหม่ต้องยาวอย่างน้อย 6 ตัวอักษร');
  props.setProperty('PASS_HASH', hash_(newP));
  log_('เปลี่ยนรหัสผ่าน', '');
  return { ok: true };
}

/** ใช้ในกรณีลืมรหัส: เพิ่มพร็อพเพอร์ตี้ NEW_PASSWORD แล้วกด Run ในหน้า Apps Script */
function resetPassword() {
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('SALT')) props.setProperty('SALT', Utilities.getUuid());
  applyNewPassword_();
  Logger.log('ตั้งรหัสผ่านใหม่แล้ว');
}

/* ============================ DATA ============================ */

function getData_() {
  const cache = CacheService.getScriptCache();
  const hit = getChunked_(cache, 'DATA');
  if (hit) return hit;
  const settings = {};
  readTable_('settings').forEach(r => { if (r.key) settings[r.key] = r.value; });
  const data = {
    settings: settings,
    units: readTable_('units').map(u => Object.assign(u, { order: Number(u.order) || 0, type: u.type || 'list' })),
    people: readTable_('people'),
    entries: readTable_('entries').map(e => Object.assign(e, { order: Number(e.order) || 0 })),
    updated: settings._updated || '',
    version: version_(),
  };
  putChunked_(cache, 'DATA', data, 21600);
  return data;
}

function saveAll_(data, baseVersion) {
  if (!data || !Array.isArray(data.people) || !Array.isArray(data.units) || !Array.isArray(data.entries)) {
    throw new Error('ข้อมูลไม่ครบ');
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const cur = version_();
    if (baseVersion != null && Number(baseVersion) !== cur) {
      const e = new Error('มีผู้อื่นแก้ข้อมูลไปก่อนแล้ว — กดโหลดข้อมูลใหม่แล้วแก้อีกครั้ง'); e.code = 'CONFLICT'; throw e;
    }
    const ids = new Set(data.people.map(p => p.id));
    const uids = new Set(data.units.map(u => u.id));
    const entries = data.entries.filter(e => ids.has(e.personId) && uids.has(e.unitId));

    const now = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'd/M/yyyy HH:mm');
    const settings = Object.assign({}, data.settings || {}, { _updated: now });
    writeTable_('settings', Object.keys(settings).map(k => ({ key: k, value: settings[k] })));
    writeTable_('units', data.units);
    writeTable_('people', data.people);
    writeTable_('entries', entries);

    const v = cur + 1;
    PropertiesService.getScriptProperties().setProperty('VERSION', String(v));
    clearCache();
    log_('บันทึกข้อมูล', data.people.length + ' คน, ' + data.units.length + ' หน่วยงาน' + (data.note ? ' — ' + data.note : ''));
    return { ok: true, version: v, updated: now };
  } finally {
    lock.releaseLock();
  }
}

function version_() { return Number(PropertiesService.getScriptProperties().getProperty('VERSION') || 0); }

/* ============================ PHOTO ============================ */

function uploadPhoto_(name, dataUrl) {
  const m = /^data:(image\/[a-z+]+);base64,(.+)$/.exec(dataUrl || '');
  if (!m) throw new Error('ไฟล์รูปไม่ถูกต้อง');
  const bytes = Utilities.base64Decode(m[2]);
  if (bytes.length > 2 * 1024 * 1024) throw new Error('รูปใหญ่เกิน 2MB');
  const folder = photoFolder_();
  const file = folder.createFile(Utilities.newBlob(bytes, m[1], (name || 'photo') + '_' + Date.now() + '.jpg'));
  try {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (err) {
    throw new Error('บัญชีนี้ไม่อนุญาตให้แชร์ไฟล์แบบสาธารณะ รูปจะไม่แสดงบนเว็บ — ให้ติดตั้ง Apps Script ด้วยบัญชี Gmail ส่วนตัว หรือใส่ลิงก์รูปเอง');
  }
  log_('อัปโหลดรูป', name || '');
  return { ok: true, url: 'https://lh3.googleusercontent.com/d/' + file.getId() + '=w600', fileId: file.getId() };
}

function photoFolder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('PHOTO_FOLDER');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  const f = DriveApp.createFolder('สมุดโทรศัพท์ - รูปบุคลากร');
  props.setProperty('PHOTO_FOLDER', f.getId());
  return f;
}

/* ============================ SHEETS ============================ */

function ss_() { return SpreadsheetApp.getActive(); }

function sheet_(k) {
  const def = T[k];
  let sh = ss_().getSheetByName(def.name);
  if (!sh) {
    sh = ss_().insertSheet(def.name);
    sh.getRange(1, 1, 1, def.cols.length).setValues([def.cols])
      .setFontWeight('bold').setBackground('#7a1c2c').setFontColor('#ffffff');
    sh.setFrozenRows(1);
  }
  return sh;
}

function readTable_(k) {
  const sh = sheet_(k), cols = T[k].cols;
  if (sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, cols.length).getDisplayValues()
    .filter(r => r.some(v => v !== ''))
    .map(r => { const o = {}; cols.forEach((c, i) => o[c] = r[i]); return o; });
}

function writeTable_(k, rows) {
  const sh = sheet_(k), cols = T[k].cols;
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, Math.max(cols.length, sh.getLastColumn())).clearContent();
  if (!rows.length) return;
  // เก็บทุกช่องเป็นข้อความ (เบอร์โทรจะไม่หาย 0 นำหน้า)
  sh.getRange(2, 1, rows.length, cols.length).setNumberFormat('@')
    .setValues(rows.map(r => cols.map(c => r[c] == null ? '' : String(r[c]))));
}

function log_(action, detail) {
  try {
    const sh = sheet_('log');
    sh.insertRowAfter(1);
    sh.getRange(2, 1, 1, 3).setValues([[new Date(), action, detail]]);
    if (sh.getLastRow() > 500) sh.deleteRows(501, sh.getLastRow() - 500);
  } catch (e) {}
}

/* ============================ MENU / SETUP ============================ */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('📖 สมุดโทรศัพท์')
    .addItem('ติดตั้งครั้งแรก (สร้างชีต)', 'setup')
    .addItem('ล้างแคช (หลังแก้ในชีตโดยตรง)', 'clearCache')
    .addItem('รีเซ็ตรหัสผ่านหลังบ้าน', 'resetPassword')
    .addToUi();
}

function setup() {
  Object.keys(T).forEach(sheet_);
  ensurePassword_();
  const first = ss_().getSheets()[0];
  if (first.getName() === 'Sheet1' || first.getName() === 'ชีต1') { if (first.getLastRow() === 0) ss_().deleteSheet(first); }
  clearCache();
  try { ss_().toast('พร้อมใช้งาน — Deploy เป็น Web app แล้วนำลิงก์ไปใส่ใน assets/config.js', 'สมุดโทรศัพท์', 10); } catch (e) {}
}

function clearCache() {
  const c = CacheService.getScriptCache();
  const n = Number(c.get('DATA_n') || 0);
  const keys = ['DATA_n'];
  for (let i = 0; i < n; i++) keys.push('DATA_' + i);
  c.removeAll(keys);
}

function putChunked_(cache, key, obj, ttl) {
  const s = JSON.stringify(obj), size = 90000, parts = {};
  let n = 0;
  for (let i = 0; i < s.length; i += size) parts[key + '_' + (n++)] = s.slice(i, i + size);
  parts[key + '_n'] = String(n);
  try { cache.putAll(parts, ttl); } catch (e) {}
}

function getChunked_(cache, key) {
  const n = Number(cache.get(key + '_n') || 0);
  if (!n) return null;
  const keys = []; for (let i = 0; i < n; i++) keys.push(key + '_' + i);
  const got = cache.getAll(keys); let s = '';
  for (let i = 0; i < n; i++) { if (got[key + '_' + i] == null) return null; s += got[key + '_' + i]; }
  try { return JSON.parse(s); } catch (e) { return null; }
}
