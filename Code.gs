/**
 * 보결 신청 — 서버 코드 (Google Apps Script)
 *
 * 구글 시트의 [확장 프로그램 → Apps Script]에 붙여 넣어 씁니다.
 * 처음 실행하면 시트에 '신청', '막은 시간', '휴일', '설정', '알림 기기' 탭이 자동으로 생기고,
 * '휴일' 탭에는 2026~2027년 법정 공휴일, 겨울방학·봄방학, 2027학년도 학사달력의 재량휴업일·여름방학·학년말방학이
 * 미리 채워져요. 다른 재량휴업일·임시공휴일은 그 탭에 줄을 더하고,
 * 방학처럼 며칠 이어지는 기간은 '끝 날짜' 칸까지 적으면 그 사이 날이 모두 휴일이 돼요.
 * 보결전담 비밀번호는 '설정' 탭에 무작위 6자리로 적힙니다. 그 칸에서 언제든 바꿀 수 있어요.
 * 앱 알림(웹 푸시)에 쓰는 열쇠는 처음 한 번 자동으로 만들어져 스크립트 속성에 보관돼요.
 */

const SHEET_REQ = '신청';
const SHEET_BLK = '막은 시간';
const SHEET_SET = '설정';
const SHEET_DEV = '알림 기기';
const SHEET_HOL = '휴일';
const TZ = 'Asia/Seoul';
const KEEP_DAYS = 180; // 페이지에 보여 줄 지난 신청 기간(일). 시트에는 모두 남아요.
const HEAD_REQ = ['ID', '날짜', '교시', '학년', '반', '선생님', '과목', '사유', '수업 안내', '상태', '보결전담 메모', '신청 시각', '처리 시각', '취소 코드', '메일', '알림 기기'];
const HEAD_DEV = ['기기 ID', '알림 주소', '보결전담', '등록 시각'];
const HEAD_HOL = ['날짜', '이름', '끝 날짜'];
/** 처음 만들 때 '휴일' 탭에 채워 두는 법정 공휴일(대체공휴일 포함, 우주항공청 월력요항 기준)과 방학. 세 번째 값은 기간의 끝 날짜예요. */
const DEF_HOL = [['2026-01-01','신정'],['2026-02-16','설날 연휴'],['2026-02-17','설날'],['2026-02-18','설날 연휴'],['2026-03-01','삼일절'],['2026-03-02','대체공휴일(삼일절)'],['2026-05-01','노동절'],['2026-05-05','어린이날'],['2026-05-24','부처님오신날'],['2026-05-25','대체공휴일(부처님오신날)'],['2026-06-03','지방선거일'],['2026-06-06','현충일'],['2026-07-17','제헌절'],['2026-08-15','광복절'],['2026-08-17','대체공휴일(광복절)'],['2026-09-24','추석 연휴'],['2026-09-25','추석'],['2026-09-26','추석 연휴'],['2026-10-03','개천절'],['2026-10-05','대체공휴일(개천절)'],['2026-10-09','한글날'],['2026-12-25','성탄절'],['2026-12-31','겨울방학','2027-01-31'],['2027-01-01','신정'],['2027-02-06','설날 연휴'],['2027-02-07','설날'],['2027-02-08','설날 연휴'],['2027-02-09','대체공휴일(설날)'],['2027-02-15','봄방학','2027-02-28'],['2027-03-01','삼일절'],['2027-05-01','노동절'],['2027-05-03','대체공휴일(노동절)'],['2027-05-04','재량휴업일'],['2027-05-05','어린이날'],['2027-05-13','부처님오신날'],['2027-05-14','재량휴업일'],['2027-06-06','현충일'],['2027-07-17','제헌절'],['2027-07-19','대체공휴일(제헌절)'],['2027-07-28','여름방학','2027-08-16'],['2027-08-15','광복절'],['2027-08-16','대체공휴일(광복절)'],['2027-09-14','추석 연휴'],['2027-09-15','추석'],['2027-09-16','추석 연휴'],['2027-09-17','재량휴업일'],['2027-10-03','개천절'],['2027-10-04','대체공휴일(개천절)'],['2027-10-09','한글날'],['2027-10-11','대체공휴일(한글날)'],['2027-12-25','성탄절'],['2027-12-27','대체공휴일(성탄절)'],['2027-12-30','학년말방학','2028-02-29']];
const HEAD_BLK = ['날짜', '교시', '사유'];
const DEF_TIMES = ['09:00', '09:50', '10:50', '11:40', '13:20', '14:10'];
const DEF_CLS = 12; // 학년별 반 수를 정하지 않았을 때 신청서에서 고를 수 있는 반 수
const DEF_PER = [6, 6, 6, 6, 6]; // 학년별 요일(월~금) 수업 교시 수를 정하지 않았을 때
const ST_CODE = { '대기': 'wait', '확정': 'ok', '반려': 'no', '취소': 'cx' };
const ST_NAME = { wait: '대기', ok: '확정', no: '반려', cx: '취소' };

/** 웹 앱 주소로 들어오면 페이지(index.html)를 보여 줘요. */
function doGet() {
  ensure_();
  return HtmlService.createHtmlOutputFromFile('index')
    .setTitle('보결 신청')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** 페이지를 다른 곳(예: GitHub Pages)에 올렸을 때 쓰는 통로예요. */
function doPost(e) {
  let out;
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    out = handle_(body.action, body);
  } catch (err) {
    out = { ok: false, error: msg_(err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/** 페이지에서 google.script.run.api(...)로 부르는 함수예요. */
function api(action, json) {
  try {
    return JSON.stringify(handle_(action, JSON.parse(json || '{}')));
  } catch (err) {
    return JSON.stringify({ ok: false, error: msg_(err) });
  }
}

/** 편집기에서 한 번 실행하세요. 시트 탭을 만들고 권한(시트, 메일 보내기)을 승인받아요. */
function setup() {
  ensure_();
  Logger.log('오늘 보낼 수 있는 메일: ' + MailApp.getRemainingDailyQuota() + '통');
  Logger.log('앱 알림 열쇠: ' + (vapid_().pub ? '준비됨' : '없음'));
  UrlFetchApp.getRequest('https://fcm.googleapis.com/'); // 외부 주소로 알림을 보내는 권한을 미리 승인받아요
  Logger.log('보결전담 비밀번호: ' + settingsGet_().pin + "  ('설정' 탭에서 바꿀 수 있어요)");
}

function msg_(err) {
  const m = String((err && err.message) || err || '');
  return /[가-힣]/.test(m) ? m : '서버에서 처리하지 못했어요. 잠시 뒤 다시 해 주세요. (' + m + ')';
}

function handle_(action, d) {
  d = d || {};
  // 몇 초마다 오는 '바뀐 것 있나요?' 물음은 시트를 열지 않고 바로 답해요
  if (action === 'list' && d.since && String(d.since) === String(CacheService.getScriptCache().get('ver') || '')) return { ok: true, same: true };
  ensure_();
  if (action === 'list') return { ok: true, state: full_() };
  if (action === 'inbox') return inbox_(d);
  if (action === 'login') { needPin_(d.pin); return { ok: true, state: full_() }; }

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  let info = null;
  try {
    if (action === 'create') { if (d.direct) needPin_(d.pin); info = create_(d); } // direct: 보결전담이 바로 잡는 보결이라 비밀번호가 필요해요
    else if (action === 'cancel') cancel_(d);
    else if (action === 'restore') restore_(d);
    else if (action === 'subscribe') subscribe_(d);
    else if (action === 'unsubscribe') unsubscribe_(d);
    else {
      needPin_(d.pin);
      if (action === 'decide') decide_(d);
      else if (action === 'remove') remove_(d);
      else if (action === 'block') block_(d);
      else if (action === 'unblock') unblock_(d);
      else if (action === 'blockMany') info = blockMany_(d);
      else if (action === 'settings') settingsSave_(d);
      else throw new Error('알 수 없는 요청이에요');
    }
    SpreadsheetApp.flush();
    const cache = CacheService.getScriptCache();
    cache.remove('state');
    cache.put('ver', newVer_(), 21600); // 내용이 바뀌었다고 표시해 두면 다른 기기들이 몇 초 안에 새로 불러가요
  } finally {
    lock.releaseLock();
  }
  return { ok: true, state: full_(), info: info };
}

/** 화면에 보낼 전체 내용 + 지금 버전 표시. */
function full_() {
  const s = state_();
  s.ver = ver_();
  return s;
}

/** 내용이 바뀔 때마다 새로 정하는 버전 표시예요. 없으면 새로 만들어요. */
function ver_() {
  const cache = CacheService.getScriptCache();
  let v = cache.get('ver');
  if (!v) { v = newVer_(); cache.put('ver', v, 21600); }
  return v;
}

function newVer_() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

/* ---------- 읽기 ---------- */

function state_() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('state');
  if (hit) return JSON.parse(hit);
  const s = build_();
  try { cache.put('state', JSON.stringify(s), 15); } catch (e) { /* 너무 크면 캐시 없이 */ }
  return s;
}

function build_() {
  const ss = SpreadsheetApp.getActive();
  const tz = ss.getSpreadsheetTimeZone();
  const from = Utilities.formatDate(new Date(Date.now() - KEEP_DAYS * 864e5), TZ, 'yyyy-MM-dd');
  const requests = rows_(SHEET_REQ, HEAD_REQ.length).map(r => ({
    id: String(r[0]), date: day_(r[1], tz), p: Number(r[2]), g: Number(r[3]), c: Number(r[4]),
    who: String(r[5]), subj: String(r[6]), why: String(r[7]), memo: String(r[8]),
    st: ST_CODE[String(r[9]).trim()] || 'wait', note: String(r[10]),
    at: r[11] instanceof Date ? r[11].getTime() : 0
  })).filter(r => r.id && r.date >= from && r.st !== 'no' && r.st !== 'cx'); // 반려·취소된 신청은 보여 주지 않아요
  const blocks = rows_(SHEET_BLK, HEAD_BLK.length)
    .map(r => ({ date: day_(r[0], tz), p: Number(r[1]), note: String(r[2]) }))
    .filter(b => /^\d{4}-\d{2}-\d{2}$/.test(b.date) && b.p >= 1 && b.p <= 6);
  const s = settingsGet_();
  let vapid = '';
  try { vapid = vapid_().pub; } catch (e) { /* 알림 열쇠를 못 만들면 앱 알림만 꺼져요 */ }
  const holidays = holidays_(rows_(SHEET_HOL, HEAD_HOL.length), tz, from);
  return { requests, blocks, holidays, settings: { school: s.school, name: s.name, times: s.times, classes: s.classes, periods: s.periods }, vapid };
}

/**
 * '휴일' 탭의 줄을 날짜 하나하나로 펼쳐요. '끝 날짜'가 있으면 시작~끝 사이 날이 모두 휴일이에요.
 * 같은 날이 겹치면 하루짜리 휴일 이름(예: 방학 중 신정)을 먼저 써요.
 */
function holidays_(rows, tz, from) {
  const ymd = /^\d{4}-\d{2}-\d{2}$/, out = [], seen = {};
  const one = [], many = [];
  rows.forEach(r => {
    const a = day_(r[0], tz), b = day_(r[2], tz), name = String(r[1]).trim() || '휴일';
    if (!ymd.test(a)) return;
    if (ymd.test(b) && b > a) many.push([a, b, name]); else one.push([a, a, name]);
  });
  one.concat(many).forEach(([a, b, name]) => {
    for (let t = Date.parse(a + 'T00:00:00Z'), n = 0; n < 400; n++, t += 864e5) {
      const d = new Date(t).toISOString().slice(0, 10);
      if (d > b) break;
      if (d >= from && !seen[d]) { seen[d] = 1; out.push({ date: d, name: name }); }
    }
  });
  return out.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));
}

function rows_(name, width) {
  const sh = SpreadsheetApp.getActive().getSheetByName(name);
  const n = sh.getLastRow();
  return n < 2 ? [] : sh.getRange(2, 1, n - 1, width).getValues();
}

function day_(v, tz) {
  return v instanceof Date ? Utilities.formatDate(v, tz, 'yyyy-MM-dd') : String(v).trim();
}

/* ---------- 쓰기 ---------- */

/**
 * 보결 신청을 시트에 적어요.
 * d.direct가 있으면 보결전담 선생님이 전화 등으로 부탁받아 직접 잡는 보결이에요. 처음부터 '확정'으로 적고,
 * 같은 반이 이미 '대기'로 신청해 둔 교시는 새 줄을 만들지 않고 그 신청을 확정해요.
 */
function create_(d) {
  const direct = !!d.direct;
  const items = Array.isArray(d.items) ? d.items.slice(0, 6) : [];
  if (!items.length) throw new Error('신청할 교시를 골라 주세요');
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  const cur = build_();
  const ids = {}, now = new Date(), toOk = [], rows = [];
  cur.requests.forEach(r => { ids[r.id] = 1; });

  items.forEach(it => {
    const date = String(it.date || ''), p = Number(it.p), g = Number(it.g), c = Number(it.c);
    const who = clean_(it.who, 20), memo = clean_(it.memo, 600); // 과목·사유는 받지 않아요(시트의 그 칸은 비워 둬요)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < today) throw new Error('지난 날짜는 신청할 수 없어요');
    const dow = new Date(date + 'T12:00:00Z').getUTCDay();
    if (dow === 0 || dow === 6) throw new Error('주말은 신청할 수 없어요');
    const hol = cur.holidays.find(h => h.date === date);
    if (hol) throw new Error(hol.name + '(이)라 신청할 수 없어요');
    if (!(p >= 1 && p <= 6 && g >= 1 && g <= 6 && c >= 1 && c <= 20) || !who) throw new Error('신청 내용을 다시 확인해 주세요');
    if (c > cur.settings.classes[g - 1]) throw new Error(g + '학년은 ' + cur.settings.classes[g - 1] + '반까지 있어요. 반을 다시 골라 주세요');
    const slot = cur.requests.filter(r => r.date === date && r.p === p);
    const okR = slot.find(r => r.st === 'ok');
    if (okR) throw new Error(p + (okR.g === g && okR.c === c ? '교시는 이미 같은 반 보결로 확정돼 있어요' : '교시는 방금 다른 반 보결이 확정됐어요'));
    if (cur.blocks.some(b => b.date === date && b.p === p)) throw new Error(p + '교시는 보결 불가 시간이에요');
    const same = slot.find(r => r.g === g && r.c === c && r.st === 'wait');
    if (same && direct) { toOk.push(same.id); return; }
    if (same) throw new Error(p + '교시는 이미 같은 반으로 신청돼 있어요');
    const mail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(it.mail || '').trim()) ? String(it.mail).trim().slice(0, 100) : '';
    const dev = /^[a-f0-9]{16,64}$/.test(String(it.dev || '')) ? String(it.dev) : '';
    let id = String(it.id || '');
    if (!/^[a-z0-9]{8,24}$/.test(id) || ids[id]) id = Utilities.getUuid().replace(/-/g, '').slice(0, 12);
    ids[id] = 1;
    rows.push([id, date, p, g, c, who, '', '', memo, direct ? '확정' : '대기', '', now, direct ? now : '', direct ? '' : String(it.token || '').slice(0, 64), direct ? '' : mail, direct ? '' : dev]);
  });

  // 같은 반이 먼저 올려 둔 대기 신청은 확정으로 바꾸고, 그 선생님께 확정 소식을 보내요
  toOk.forEach(id => {
    const f = find_(id);
    f.sh.getRange(f.row, 10, 1, 2).setValues([['확정', '']]);
    f.sh.getRange(f.row, 13).setValue(now);
    notify_(f.rec, 'ok');
  });

  const sh = SpreadsheetApp.getActive().getSheetByName(SHEET_REQ);
  rows.forEach(r => sh.appendRow(r));

  // 선생님이 보낸 신청이면 보결전담 선생님 기기로 '새 신청' 알림
  if (!direct && rows.length) {
    const r0 = rows[0], ps = rows.map(r => r[2]).sort().join('·');
    pushToMgr_({ title: '새 보결 신청', body: r0[5] + ' 선생님 · ' + when_(r0[1], ps) + ' · ' + r0[3] + '-' + r0[4], tag: 'new_' + r0[0] });
  }
  return { made: rows.map(r => r[0]), confirmed: toOk };
}

function cancel_(d) {
  const f = find_(d.id);
  const real = settingsGet_().pin;
  const okTok = d.token && String(f.rec[13]) === String(d.token);
  const okPin = real && String(d.pin == null ? '' : d.pin).trim() === real;
  if (!okTok && !okPin) throw new Error('이 신청은 처음 신청한 기기에서만 취소할 수 있어요');
  drop_(f, 'cx');
}

function decide_(d) {
  const s = String(d.s);
  if (!ST_NAME[s] || s === 'cx') throw new Error('알 수 없는 처리예요');
  const f = find_(d.id);
  if (String(f.rec[9]).trim() === '취소') throw new Error('이미 취소된 신청이에요');
  const prev = String(f.rec[9]).trim();
  if (s === 'no') { notify_(f.rec, 'no'); drop_(f, 'no'); return; } // 반려하면 메일을 보내고 바로 지워요
  if (s === 'ok') {
    const tz = SpreadsheetApp.getActive().getSpreadsheetTimeZone();
    const date = day_(f.rec[1], tz), p = Number(f.rec[2]), cur = build_();
    if (cur.requests.some(r => r.id !== String(f.rec[0]) && r.date === date && r.p === p && r.st === 'ok')) throw new Error('같은 시간에 이미 확정된 보결이 있어요');
    if (cur.blocks.some(b => b.date === date && b.p === p)) throw new Error('보결 불가로 막아 둔 시간이에요');
  }
  f.sh.getRange(f.row, 10, 1, 2).setValues([[ST_NAME[s], '']]);
  f.sh.getRange(f.row, 13).setValue(s === 'wait' ? '' : new Date());
  if (s === 'ok' && prev !== '확정') notify_(f.rec, 'ok');
  if (s === 'wait' && prev === '확정') notify_(f.rec, 'unok');
}

function remove_(d) {
  drop_(find_(d.id), 'rm');
}

/** 신청 행을 지우고, 15분 동안 '되돌리기'로 살릴 수 있게 잠시 보관해요. */
function drop_(f, why) {
  const row = f.rec.map(v => v instanceof Date ? { t: v.getTime() } : v);
  try { CacheService.getScriptCache().put('del_' + String(f.rec[0]), JSON.stringify({ r: row, w: why }), 900); } catch (e) { /* 보관 실패해도 삭제는 진행 */ }
  f.sh.deleteRow(f.row);
}

/** 방금 반려·취소·삭제한 신청을 되살려요. 보결전담 비밀번호나 신청한 기기의 취소 코드가 있어야 해요. */
function restore_(d) {
  const cache = CacheService.getScriptCache(), k = 'del_' + String(d.id), hit = cache.get(k);
  if (!hit) throw new Error('되돌릴 수 있는 시간이 지났어요');
  const saved = JSON.parse(hit);
  const row = saved.r.map(v => v && typeof v === 'object' && 't' in v ? new Date(v.t) : v);
  const real = settingsGet_().pin;
  const okPin = real && String(d.pin == null ? '' : d.pin).trim() === real;
  const okTok = d.token && String(row[13]) === String(d.token);
  if (!okPin && !okTok) throw new Error('되돌릴 권한이 없어요');
  const tz = SpreadsheetApp.getActive().getSpreadsheetTimeZone();
  const date = day_(row[1], tz), p = Number(row[2]), cur = build_();
  if (cur.requests.some(r => r.id === String(row[0]))) { cache.remove(k); return; }
  if (String(row[9]).trim() === '확정' && cur.requests.some(r => r.date === date && r.p === p && r.st === 'ok')) row[9] = '대기';
  row[1] = date;
  [5, 6, 7, 8, 10].forEach(i => { row[i] = clean_(row[i], i === 8 ? 600 : 200); });
  SpreadsheetApp.getActive().getSheetByName(SHEET_REQ).appendRow(row);
  cache.remove(k);
  if (saved.w === 'no') notify_(row, 'unno');
}

/** '12월 17일(목) 3교시' 같은 글을 만들어요. */
function when_(date, p) {
  const tz = SpreadsheetApp.getActive().getSpreadsheetTimeZone();
  date = day_(date, tz);
  const dn = '일월화수목금토'[new Date(date + 'T12:00:00Z').getUTCDay()];
  return Number(date.slice(5, 7)) + '월 ' + Number(date.slice(8, 10)) + '일(' + dn + ') ' + p + '교시';
}

function appUrl_() {
  const u = PropertiesService.getScriptProperties().getProperty('APP_URL') || '';
  if (u) return u;
  try { return ScriptApp.getService().getUrl() || ''; } catch (e) { return ''; }
}

/**
 * 신청한 선생님께 결과를 알려요. 메일 주소를 적었으면 메일로, 알림을 켠 기기에서 신청했으면 앱 알림으로.
 * kind: ok(확정) · no(반려) · unok(확정 취소) · unno(반려 취소). 알림이 실패해도 처리는 그대로 진행돼요.
 */
function notify_(rec, kind) {
  const T = {
    ok: ['확정', '보결이 확정됐어요.'],
    no: ['반려', '보결 신청이 반려됐어요. 필요하면 다른 시간으로 다시 신청해 주세요.'],
    unok: ['확정 취소', '확정됐던 보결이 취소돼 다시 확정을 기다리고 있어요.'],
    unno: ['반려 취소', '반려가 취소돼 다시 확정을 기다리고 있어요.']
  }[kind];
  if (!T) return;
  const when = when_(rec[1], Number(rec[2])), cls = rec[3] + '학년 ' + rec[4] + '반';

  const dev = String(rec[15] || '');
  if (dev) pushTo_([dev], { title: '보결 ' + T[0], body: when + ' ' + cls + ' ' + T[1], tag: 'req_' + rec[0] });

  const to = String(rec[14] || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return;
  try {
    if (MailApp.getRemainingDailyQuota() < 1) return;
    const s = settingsGet_(), url = appUrl_();
    const body = rec[5] + ' 선생님, ' + when + ' ' + cls + ' ' + T[1] + '\n\n'
      + '· 날짜: ' + when + '\n· 반: ' + cls
      + (s.name ? '\n· 보결전담: ' + s.name + ' 선생님' : '')
      + (url ? '\n\n보결 신청 페이지: ' + url : '')
      + '\n\n이 메일은 보결 신청 페이지에서 자동으로 보냈어요.';
    MailApp.sendEmail({ to: to, subject: '[보결 ' + T[0] + '] ' + when + ' ' + rec[3] + '-' + rec[4], body: body, name: (s.school ? s.school + ' ' : '') + '보결 신청' });
  } catch (e) { /* 메일 보내기에 실패해도 확정·반려는 그대로예요 */ }
}

/* ---------- 앱 알림 (웹 푸시) ---------- */

const PUSH_HOST = /^https:\/\/(fcm\.googleapis\.com|[a-z0-9.-]*\.push\.apple\.com|updates\.push\.services\.mozilla\.com|[a-z0-9.-]*\.notify\.windows\.com)\//;

/** 기기를 알림 받을 곳으로 등록해요. 보결전담 비밀번호가 함께 오면 '새 신청' 알림도 받아요. */
function subscribe_(d) {
  const dev = String(d.dev || ''), ep = String((d.sub && d.sub.endpoint) || '');
  if (!/^[a-f0-9]{16,64}$/.test(dev) || !PUSH_HOST.test(ep) || ep.length > 900) throw new Error('알림을 켤 수 없는 기기예요');
  const real = settingsGet_().pin;
  const mgr = real && String(d.pin == null ? '' : d.pin).trim() === real ? '예' : '';
  const sh = SpreadsheetApp.getActive().getSheetByName(SHEET_DEV), n = sh.getLastRow();
  let row = 0;
  if (n >= 2) sh.getRange(2, 1, n - 1, 2).getValues().forEach((r, i) => { if (String(r[0]) === dev || String(r[1]) === ep) row = row || i + 2; });
  const vals = [[dev, ep, mgr, new Date()]];
  if (row) sh.getRange(row, 1, 1, 4).setValues(vals); else sh.appendRow(vals[0]);

  // 이 기기에서 보낸 신청들을 기기와 이어 둬요 (취소 코드가 맞는 것만)
  const mine = Array.isArray(d.mine) ? d.mine.slice(0, 300) : [];
  if (mine.length) {
    const rq = SpreadsheetApp.getActive().getSheetByName(SHEET_REQ), m = rq.getLastRow();
    if (m >= 2) {
      const want = {};
      mine.forEach(x => { if (x && x.id && x.token) want[String(x.id) + '|' + String(x.token)] = 1; });
      rq.getRange(2, 1, m - 1, HEAD_REQ.length).getValues().forEach((r, i) => {
        if (r[13] && want[String(r[0]) + '|' + String(r[13])] && String(r[15]) !== dev) rq.getRange(i + 2, 16).setValue(dev);
      });
    }
  }
  const app = String(d.app || '');
  if (/^https:\/\/[^\s]{4,200}$/.test(app)) PropertiesService.getScriptProperties().setProperty('APP_URL', app);
}

function unsubscribe_(d) {
  const ep = String(d.endpoint || ''), sh = SpreadsheetApp.getActive().getSheetByName(SHEET_DEV), n = sh.getLastRow();
  if (!ep || n < 2) return;
  const v = sh.getRange(2, 1, n - 1, 2).getValues();
  for (let i = v.length - 1; i >= 0; i--) if (String(v[i][1]) === ep) sh.deleteRow(i + 2);
}

/** 알림을 받은 기기가 '무슨 소식인지' 물으러 와요. 알림 주소를 아는 기기만 자기 소식을 받아 가요. */
function inbox_(d) {
  const ep = String(d.endpoint || '');
  if (!ep) return { ok: true, items: [] };
  const sh = SpreadsheetApp.getActive().getSheetByName(SHEET_DEV), n = sh.getLastRow();
  let dev = '';
  if (n >= 2) sh.getRange(2, 1, n - 1, 2).getValues().forEach(r => { if (String(r[1]) === ep) dev = String(r[0]); });
  if (!dev) return { ok: true, items: [] };
  const cache = CacheService.getScriptCache(), k = 'inbox_' + dev;
  let items = [];
  try { items = JSON.parse(cache.get(k) || '[]'); } catch (e) { /* 비어 있음 */ }
  cache.remove(k);
  return { ok: true, items };
}

function pushToMgr_(msg) {
  const sh = SpreadsheetApp.getActive().getSheetByName(SHEET_DEV), n = sh.getLastRow();
  if (n < 2) return;
  const devs = sh.getRange(2, 1, n - 1, 3).getValues().filter(r => String(r[2]) === '예').map(r => String(r[0]));
  if (devs.length) pushTo_(devs, msg);
}

/**
 * 기기에 알림을 보내요. 알림 내용은 서버에 6시간 맡겨 두고, 기기에는 '소식이 있다'는 빈 알림만 보내요.
 * 기기가 그 신호를 받으면 inbox_로 내용을 가져가 화면에 띄워요. 실패해도 처리는 그대로예요.
 */
function pushTo_(devIds, msg) {
  try {
    const v = vapid_();
    const sh = SpreadsheetApp.getActive().getSheetByName(SHEET_DEV), n = sh.getLastRow();
    if (n < 2 || !v.pub) return;
    const rows = sh.getRange(2, 1, n - 1, 2).getValues(), cache = CacheService.getScriptCache();
    const reqs = [], at = [];
    rows.forEach((r, i) => {
      const dev = String(r[0]), ep = String(r[1]);
      if (devIds.indexOf(dev) < 0 || !PUSH_HOST.test(ep)) return;
      const k = 'inbox_' + dev;
      let box = [];
      try { box = JSON.parse(cache.get(k) || '[]'); } catch (e) { /* 비어 있음 */ }
      box.push(msg);
      cache.put(k, JSON.stringify(box.slice(-20)), 21600);
      reqs.push({ url: ep, method: 'post', headers: { Authorization: vapidAuth_(ep, v), TTL: '86400' }, muteHttpExceptions: true });
      at.push(i + 2);
    });
    if (!reqs.length) return;
    const res = UrlFetchApp.fetchAll(reqs);
    // 앱을 지웠거나 알림을 끈 기기(404·410)는 목록에서 빼요
    at.filter((row, i) => res[i] && [404, 410].indexOf(res[i].getResponseCode()) >= 0)
      .sort((a, b) => b - a).forEach(row => sh.deleteRow(row));
  } catch (e) { /* 알림이 실패해도 확정·반려는 그대로예요 */ }
}

/** 알림 서버에 '이 학교 보결 신청 앱이 보낸 알림'임을 증명하는 서명(VAPID, ES256)을 만들어요. */
function vapidAuth_(endpoint, v) {
  const aud = endpoint.match(/^https:\/\/[^/]+/)[0];
  const cache = CacheService.getScriptCache(), ck = 'jwt_' + aud;
  let jwt = cache.get(ck);
  if (!jwt) {
    const enc = o => Utilities.base64EncodeWebSafe(JSON.stringify(o), Utilities.Charset.UTF_8).replace(/=+$/, '');
    const app = appUrl_();
    const head = enc({ typ: 'JWT', alg: 'ES256' }) + '.' + enc({ aud: aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: /^https:/.test(app) ? app : 'mailto:bogyeol@example.com' });
    const hash = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, head, Utilities.Charset.UTF_8).map(b => b & 255);
    jwt = head + '.' + b64u_(P256.sign(hash, v.d));
    cache.put(ck, jwt, 5 * 3600);
  }
  return 'vapid t=' + jwt + ', k=' + v.pub;
}

/** 알림 열쇠(VAPID)를 처음 한 번 만들어 스크립트 속성에 보관해요. */
function vapid_() {
  const props = PropertiesService.getScriptProperties();
  let d = props.getProperty('VAPID_D'), pub = props.getProperty('VAPID_PUB');
  if (!d || !pub) {
    const seed = Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid() + Date.now();
    const h = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, seed, Utilities.Charset.UTF_8).map(b => b & 255);
    const k = P256.keyFrom(h);
    d = k.d; pub = b64u_(k.pub);
    props.setProperties({ VAPID_D: d, VAPID_PUB: pub });
  }
  return { d: d, pub: pub };
}

function b64u_(bytes) {
  return Utilities.base64EncodeWebSafe(bytes.map(b => (b > 127 ? b - 256 : b))).replace(/=+$/, '');
}

/** P-256 타원곡선 계산 (서명용). Apps Script에 서명 기능이 없어서 직접 계산해요. */
const P256 = (() => {
  const B = x => BigInt(x);
  const P = B('0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff');
  const N = B('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551');
  const G = [B('0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'), B('0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5'), B(1)];
  const Z = B(0), ONE = B(1), TWO = B(2), THREE = B(3), FOUR = B(4), EIGHT = B(8);
  const md = (a, m) => { const r = a % m; return r < Z ? r + m : r; };
  const inv = (a, m) => {
    let r0 = md(a, m), r1 = m, s0 = ONE, s1 = Z;
    while (r1 !== Z) { const q = r0 / r1; [r0, r1] = [r1, r0 - q * r1]; [s0, s1] = [s1, s0 - q * s1]; }
    return md(s0, m);
  };
  const dbl = ([X, Y, Zc]) => {
    if (Zc === Z || Y === Z) return [Z, ONE, Z];
    const dl = md(Zc * Zc, P), gm = md(Y * Y, P), bt = md(X * gm, P);
    const al = md(THREE * (X - dl) * (X + dl), P);
    const X3 = md(al * al - EIGHT * bt, P);
    const Z3 = md((Y + Zc) * (Y + Zc) - gm - dl, P);
    const Y3 = md(al * (FOUR * bt - X3) - EIGHT * gm * gm, P);
    return [X3, Y3, Z3];
  };
  const add = (p1, p2) => {
    const [X1, Y1, Z1] = p1, [X2, Y2, Z2] = p2;
    if (Z1 === Z) return p2;
    if (Z2 === Z) return p1;
    const z1 = md(Z1 * Z1, P), z2 = md(Z2 * Z2, P);
    const U1 = md(X1 * z2, P), U2 = md(X2 * z1, P), S1 = md(Y1 * Z2 * z2, P), S2 = md(Y2 * Z1 * z1, P);
    if (U1 === U2) return S1 === S2 ? dbl(p1) : [Z, ONE, Z];
    const H = md(U2 - U1, P), I = md(FOUR * H * H, P), J = md(H * I, P), r = md(TWO * (S2 - S1), P), V = md(U1 * I, P);
    const X3 = md(r * r - J - TWO * V, P);
    const Y3 = md(r * (V - X3) - TWO * S1 * J, P);
    const Z3 = md(((Z1 + Z2) * (Z1 + Z2) - z1 - z2) * H, P);
    return [X3, Y3, Z3];
  };
  const mul = (k, pt) => {
    let R = [Z, ONE, Z];
    for (const bit of k.toString(2)) { R = dbl(R); if (bit === '1') R = add(R, pt); }
    return R;
  };
  const affine = ([X, Y, Zc]) => { const zi = inv(Zc, P), z2 = md(zi * zi, P); return [md(X * z2, P), md(Y * z2 * zi, P)]; };
  const toInt = bytes => B('0x' + bytes.map(b => (b & 255).toString(16).padStart(2, '0')).join(''));
  const toBytes = x => { const h = x.toString(16).padStart(64, '0'); const o = []; for (let i = 0; i < 64; i += 2) o.push(parseInt(h.slice(i, i + 2), 16)); return o; };
  const signed = a => a.map(b => (b > 127 ? b - 256 : b));
  return {
    /** 32바이트 씨앗으로 열쇠 한 쌍을 만들어요. d는 16진수 글자, pub은 65바이트 공개 열쇠예요. */
    keyFrom(seed) {
      const d = md(toInt(seed), N - ONE) + ONE;
      const [x, y] = affine(mul(d, G));
      return { d: d.toString(16), pub: [4].concat(toBytes(x), toBytes(y)) };
    },
    /** SHA-256 해시(32바이트)에 ES256 서명을 해요. 결과는 r||s 64바이트예요. */
    sign(hash, dHex) {
      const d = B('0x' + dHex), e = toInt(hash);
      for (let tries = 0; tries < 16; tries++) {
        const salt = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + tries, Utilities.Charset.UTF_8);
        const kb = Utilities.computeHmacSignature(Utilities.MacAlgorithm.HMAC_SHA_256, signed(hash).concat(salt), signed(toBytes(d)));
        const k = md(toInt(kb), N - ONE) + ONE;
        const r = md(affine(mul(k, G))[0], N);
        if (r === Z) continue;
        const s = md(inv(k, N) * (e + r * d), N);
        if (s === Z) continue;
        return toBytes(r).concat(toBytes(s));
      }
      throw new Error('서명을 만들지 못했어요');
    }
  };
})();

function block_(d) {
  const date = String(d.date || ''), p = Number(d.p);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !(p >= 1 && p <= 6)) throw new Error('막을 시간을 다시 골라 주세요');
  unblock_(d);
  SpreadsheetApp.getActive().getSheetByName(SHEET_BLK).appendRow([date, p, clean_(d.note, 60)]);
}

function unblock_(d) {
  const ss = SpreadsheetApp.getActive(), tz = ss.getSpreadsheetTimeZone(), sh = ss.getSheetByName(SHEET_BLK);
  const n = sh.getLastRow();
  if (n < 2) return;
  const v = sh.getRange(2, 1, n - 1, 2).getValues();
  for (let i = v.length - 1; i >= 0; i--) {
    if (day_(v[i][0], tz) === String(d.date) && Number(v[i][1]) === Number(d.p)) sh.deleteRow(i + 2);
  }
}

/**
 * 보결 불가 시간을 여러 칸 한꺼번에 막거나 풀어요.
 * d.add: [{date, p, note}]  d.del: [{date, p}]
 * 확정된 보결이 있는 칸은 막지 않고 건너뛰어요. 되돌리기를 위해 실제로 바뀐 칸을 돌려줘요.
 */
function blockMany_(d) {
  const ss = SpreadsheetApp.getActive(), tz = ss.getSpreadsheetTimeZone(), sh = ss.getSheetByName(SHEET_BLK);
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  const add = (Array.isArray(d.add) ? d.add : []).slice(0, 500);
  const del = (Array.isArray(d.del) ? d.del : []).slice(0, 500);
  const key = (date, p) => date + '_' + p;

  const n = sh.getLastRow();
  const map = new Map();
  if (n >= 2) sh.getRange(2, 1, n - 1, 3).getValues().forEach(r => {
    const date = day_(r[0], tz), p = Number(r[1]);
    if (date) map.set(key(date, p), [date, p, String(r[2])]);
  });

  const removed = [];
  del.forEach(x => {
    const k = key(String(x.date), Number(x.p)), r = map.get(k);
    if (r) { removed.push({ date: r[0], p: r[1], note: r[2] }); map.delete(k); }
  });

  const okSlots = new Set(build_().requests.filter(r => r.st === 'ok').map(r => key(r.date, r.p)));
  const added = [];
  let skipped = 0;
  add.forEach(x => {
    const date = String(x.date || ''), p = Number(x.p), note = String(x.note == null ? '' : x.note).slice(0, 60);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !(p >= 1 && p <= 6) || date < today) return;
    const dow = new Date(date + 'T12:00:00Z').getUTCDay();
    if (dow === 0 || dow === 6) return;
    const k = key(date, p);
    if (okSlots.has(k)) { skipped++; return; }
    if (map.has(k)) { if (note) map.get(k)[2] = note; return; }
    map.set(k, [date, p, note]);
    added.push({ date, p });
  });

  const out = Array.from(map.values()).map(r => [r[0], r[1], clean_(r[2], 60)]);
  if (n >= 2) sh.getRange(2, 1, n - 1, 3).clearContent();
  if (out.length) {
    const need = out.length + 1 - sh.getMaxRows();
    if (need > 0) sh.insertRowsAfter(sh.getMaxRows(), need);
    sh.getRange(2, 1, out.length, 3).setValues(out);
  }
  return { added, removed, skipped };
}

function find_(id) {
  const sh = SpreadsheetApp.getActive().getSheetByName(SHEET_REQ);
  const n = sh.getLastRow();
  if (n >= 2) {
    const ids = sh.getRange(2, 1, n - 1, 1).getValues();
    for (let i = ids.length - 1; i >= 0; i--) {
      if (String(ids[i][0]) === String(id)) {
        const row = i + 2;
        return { sh, row, rec: sh.getRange(row, 1, 1, HEAD_REQ.length).getValues()[0] };
      }
    }
  }
  throw new Error('신청을 찾을 수 없어요. 새로고침해 주세요');
}

/* ---------- 설정 ---------- */

function needPin_(pin) {
  const real = settingsGet_().pin;
  if (!real || String(pin == null ? '' : pin).trim() !== real) {
    Utilities.sleep(1200); // 비밀번호를 마구 넣어 보는 것을 늦춰요
    throw new Error('보결전담 비밀번호가 맞지 않아요');
  }
}

function settingsGet_() {
  const ss = SpreadsheetApp.getActive(), tz = ss.getSpreadsheetTimeZone(), sh = ss.getSheetByName(SHEET_SET);
  const m = {};
  sh.getRange(1, 1, Math.max(sh.getLastRow(), 1), 2).getValues().forEach(r => { m[String(r[0]).trim()] = r[1]; });
  const tm = (v, i) => v instanceof Date ? Utilities.formatDate(v, tz, 'HH:mm') : (String(v == null ? '' : v).trim() || DEF_TIMES[i]);
  const pin = m['보결전담 비밀번호'];
  return {
    school: String(m['학교 이름'] || '').trim(),
    name: String(m['보결전담 선생님'] || '').trim(),
    pin: String(pin == null ? '' : pin).trim(),
    times: DEF_TIMES.map((x, i) => tm(m[(i + 1) + '교시 시작'], i)),
    classes: [1, 2, 3, 4, 5, 6].map(g => { const n = Math.floor(Number(m[g + '학년 반 수'])); return n >= 1 && n <= 20 ? n : DEF_CLS; }),
    periods: [1, 2, 3, 4, 5, 6].map(g => perParse_(m[g + '학년 교시 수']))
  };
}

/** '5,5,4,5,4'처럼 적은 월~금 수업 교시 수를 읽어요. 잘못 적었으면 기본값(모두 6교시)을 써요. */
function perParse_(v) {
  const a = String(v == null ? '' : v).split(/[^0-9]+/).filter(Boolean).map(Number);
  return a.length === 5 && a.every(n => n >= 1 && n <= 6) ? a : DEF_PER.slice();
}

function settingsSave_(d) {
  const sh = SpreadsheetApp.getActive().getSheetByName(SHEET_SET);
  const vals = { '학교 이름': clean_(d.school, 30), '보결전담 선생님': clean_(d.name, 20) };
  (Array.isArray(d.classes) ? d.classes : []).slice(0, 6).forEach((n, i) => {
    n = Math.floor(Number(n));
    if (n >= 1 && n <= 20) vals[(i + 1) + '학년 반 수'] = String(n);
  });
  (Array.isArray(d.periods) ? d.periods : []).slice(0, 6).forEach((a, i) => {
    if (!Array.isArray(a) || a.length !== 5) return;
    const n = a.map(x => Math.floor(Number(x)));
    if (n.every(x => x >= 1 && x <= 6)) vals[(i + 1) + '학년 교시 수'] = n.join(',');
  });
  (Array.isArray(d.times) ? d.times : []).slice(0, 6).forEach((t, i) => {
    if (/^\d{2}:\d{2}$/.test(String(t))) vals[(i + 1) + '교시 시작'] = String(t);
  });
  const labels = sh.getRange(1, 1, Math.max(sh.getLastRow(), 1), 1).getValues().map(r => String(r[0]).trim());
  Object.keys(vals).forEach(k => {
    const i = labels.indexOf(k);
    if (i >= 0) sh.getRange(i + 1, 2).setValue(vals[k]);
    else { sh.appendRow([k, vals[k]]); labels.push(k); }
  });
}

/* ---------- 준비 ---------- */

function ensure_() {
  const ss = SpreadsheetApp.getActive();
  makeSheet_(ss, SHEET_REQ, HEAD_REQ, [2]);
  const rq = ss.getSheetByName(SHEET_REQ);
  if (String(rq.getRange(1, HEAD_REQ.length).getValue()) !== HEAD_REQ[HEAD_REQ.length - 1]) rq.getRange(1, 1, 1, HEAD_REQ.length).setValues([HEAD_REQ]).setFontWeight('bold');
  makeSheet_(ss, SHEET_DEV, HEAD_DEV, []);
  makeSheet_(ss, SHEET_BLK, HEAD_BLK, [1]);
  const hs = ss.getSheetByName(SHEET_HOL);
  if (!hs) {
    makeSheet_(ss, SHEET_HOL, HEAD_HOL, [1, 3]);
    ss.getSheetByName(SHEET_HOL).getRange(2, 1, DEF_HOL.length, 3).setValues(DEF_HOL.map(r => [r[0], r[1], r[2] || '']));
  } else if (String(hs.getRange(1, 3).getValue()).trim() !== HEAD_HOL[2]) {
    // 예전 '휴일' 탭에 '끝 날짜' 칸을 더해요
    hs.getRange(1, 3).setValue(HEAD_HOL[2]).setFontWeight('bold');
    hs.getRange(1, 3, hs.getMaxRows(), 1).setNumberFormat('@');
  }
  addRanges_(ss.getSheetByName(SHEET_HOL));
  if (!ss.getSheetByName(SHEET_SET)) {
    const sh = ss.insertSheet(SHEET_SET);
    sh.getRange(1, 1, sh.getMaxRows(), 2).setNumberFormat('@');
    const pin = String(Math.floor(100000 + Math.random() * 900000));
    const rows = [['항목', '값'], ['학교 이름', ''], ['보결전담 선생님', ''], ['보결전담 비밀번호', pin]]
      .concat([1, 2, 3, 4, 5, 6].map(g => [g + '학년 반 수', String(DEF_CLS)]))
      .concat([1, 2, 3, 4, 5, 6].map(g => [g + '학년 교시 수', DEF_PER.join(',')]))
      .concat(DEF_TIMES.map((t, i) => [(i + 1) + '교시 시작', t]));
    sh.getRange(1, 1, rows.length, 2).setValues(rows);
    sh.getRange(1, 1, 1, 2).setFontWeight('bold');
    sh.setColumnWidth(1, 160);
    sh.setColumnWidth(2, 220);
  }
}

/**
 * 코드에 새로 들어온 학교 일정(방학 기간, 재량휴업일)을 '휴일' 탭에 한 번씩만 넣어요.
 * 이미 같은 줄이 있으면 넣지 않고, 선생님이 지운 줄은 다시 넣지 않아요.
 */
function addRanges_(hs) {
  const props = PropertiesService.getScriptProperties();
  const school_ = r => r[2] || /재량휴업/.test(r[1]);
  const want = DEF_HOL.filter(school_).map(r => r[0] + '|' + r[1]);
  let done = [];
  try { done = JSON.parse(props.getProperty('HOL_ADDED') || '[]'); } catch (e) { done = []; }
  const todo = want.filter(k => done.indexOf(k) < 0);
  if (!todo.length) return;
  const tz = SpreadsheetApp.getActive().getSpreadsheetTimeZone(), n = hs.getLastRow(), have = {};
  if (n >= 2) hs.getRange(2, 1, n - 1, 2).getValues().forEach(r => { have[day_(r[0], tz) + '|' + String(r[1]).trim()] = 1; });
  todo.forEach(k => {
    if (have[k]) return;
    const r = DEF_HOL.find(x => school_(x) && x[0] + '|' + x[1] === k);
    hs.appendRow([r[0], r[1], r[2] || '']);
  });
  props.setProperty('HOL_ADDED', JSON.stringify(done.concat(todo)));
}

function makeSheet_(ss, name, head, textCols) {
  if (ss.getSheetByName(name)) return;
  const sh = ss.insertSheet(name);
  sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold');
  sh.setFrozenRows(1);
  textCols.forEach(c => sh.getRange(1, c, sh.getMaxRows(), 1).setNumberFormat('@'));
}

/** 시트에 들어갈 글을 다듬어요. '='로 시작하는 글이 수식으로 바뀌지 않게 막아요. */
function clean_(v, max) {
  const s = String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}
