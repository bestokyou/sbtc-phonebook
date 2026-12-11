/*
 * ตั้งค่าเว็บ — แก้ไฟล์นี้ไฟล์เดียวหลังติดตั้ง Apps Script เสร็จ
 *
 * API_URL : ลิงก์ Web app ของ Apps Script (ลงท้ายด้วย /exec)
 *           ถ้าเว้นว่าง เว็บจะใช้ข้อมูลจากไฟล์ data/seed.json แทน (ดูได้ แต่แก้ผ่านหลังบ้านไม่ได้)
 */
window.PB_CONFIG = {
  API_URL: '',
  SEED_URL: 'data/seed.json',
  COLLEGE: 'วิทยาลัยเทคนิคสิงห์บุรี',
};
