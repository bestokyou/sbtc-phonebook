/* ตัวช่วยที่ใช้ร่วมกันทั้งหน้าสมุด (index.html) และหลังบ้าน (admin.html) */
(function () {
  const CFG = window.PB_CONFIG || {};
  const CACHE_KEY = 'pb_data_v1';

  function hasApi() { return !!(CFG.API_URL && /^https:\/\//.test(CFG.API_URL)); }

  async function fetchJson(url, opt) {
    const r = await fetch(url, opt);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }

  /** โหลดข้อมูลสมุด: API → ถ้าพังใช้ seed.json */
  async function loadData() {
    if (hasApi()) {
      try {
        const res = await fetchJson(CFG.API_URL + '?action=data&t=' + Date.now());
        if (res && res.ok) { saveCache(res.data); return { data: res.data, source: 'api' }; }
        throw new Error(res && res.error || 'API error');
      } catch (e) {
        console.warn('API โหลดไม่ได้ ใช้ข้อมูลสำรอง', e);
        const c = readCache();
        if (c) return { data: c, source: 'cache' };
      }
    }
    const seed = await fetchJson(CFG.SEED_URL + '?t=' + Date.now());
    return { data: seed, source: 'seed' };
  }

  function readCache() { try { return JSON.parse(localStorage.getItem(CACHE_KEY)); } catch (e) { return null; } }
  function saveCache(d) { try { localStorage.setItem(CACHE_KEY, JSON.stringify(d)); } catch (e) {} }

  /**
   * เรียก API แบบ POST
   * ใช้ Content-Type text/plain เพื่อไม่ให้เบราว์เซอร์ส่ง preflight (Apps Script ไม่รองรับ OPTIONS)
   */
  async function post(action, payload) {
    if (!hasApi()) throw new Error('ยังไม่ได้ตั้งค่า API_URL ใน assets/config.js');
    const body = Object.assign({ action: action, token: sessionStorage.getItem('pb_token') || '' }, payload || {});
    const res = await fetchJson(CFG.API_URL, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body),
    });
    if (!res.ok) {
      const err = new Error(res.error || 'เกิดข้อผิดพลาด');
      err.code = res.code; throw err;
    }
    return res;
  }

  function photoUrl(p) {
    if (!p) return '';
    if (/^(https?:|data:)/.test(p)) return p;
    return p; // path ใน repo เช่น photos/P001.jpg
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  const PREFIX = /^(นางสาว|นาง|นาย|ว่าที่\s*ร้อยตรี|ว่าที่\s*ร\.?\s*ต\.?|ดร\.|ผศ\.|รศ\.)\s*/;
  function initials(name) { return String(name || '').replace(PREFIX, '').trim().charAt(0) || '?'; }
  function digits(s) { return String(s || '').replace(/\D/g, ''); }
  function norm(s) { return String(s || '').toLowerCase().replace(/ํา/g, 'ำ').replace(/[\s\-\.]/g, ''); }

  window.PB = { CFG, hasApi, loadData, readCache, saveCache, post, photoUrl, esc, initials, digits, norm, PREFIX };
})();
