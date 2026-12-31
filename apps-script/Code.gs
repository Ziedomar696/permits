/**
 * تصاريح وتفويضات مراسي — توزيع على مشرفي القطاعات
 * التشغيل:
 *  1) Services ← Drive API ← Add (لقراءة الصور والـ PDF تلقائيًا).
 *  2) Deploy ← New deployment ← Web app (Execute as: Me · Who has access: Anyone).
 *  3) افتح اللينك: هيطلب كود التسجيل (SETUP_CODE تحت) واسمك واسم مستخدم وباسورد، وتبقى مدير النظام.
 *     الكود بيشتغل بس لما مايكونش فيه أي مدير.
 *  4) من شاشة «الحسابات» جوه البرنامج: تعمل الحسابات وتحدد صلاحية وقطاعات كل واحد.
 */
var SETUP_CODE = 'MRS-4826';   // الأفضل تحطه في Project Settings ← Script Properties باسم SETUP_CODE (بيتقدّم على اللي هنا)
function setupCode_() { return PropertiesService.getScriptProperties().getProperty('SETUP_CODE') || SETUP_CODE; }

var APP_TITLE = 'تصاريح وتفويضات مراسي';
var TZ = 'Africa/Cairo';

var SCHEMA = {
  Users: ['username', 'name', 'role', 'sectors', 'hash', 'salt', 'active', 'createdAt', 'gate'],
  Sectors: ['id', 'name', 'kind', 'keywords', 'gates'],
  Teams: ['id', 'delegate', 'nid', 'units', 'members', 'notes', 'createdAt', 'createdBy', 'createdByName', 'updatedAt'],
  Docs: ['id', 'createdAt', 'createdBy', 'createdByName', 'type', 'refNo', 'sector', 'unit', 'party', 'contact',
    'from', 'to', 'title', 'description', 'labor', 'people', 'vehicles', 'fileId', 'fileName', 'fileMime',
    'notes', 'status', 'cancelReason', 'updatedAt', 'workHours', 'gates', 'closeOnExit', 'closedAt', 'closedBy', 'closedByName', 'files', 'filesGone', 'review'],
  Acks: ['docId', 'username', 'name', 'at'],
  Snaps: ['id', 'docId', 'day', 'kind', 'fileId', 'at', 'by', 'byName'],
  Moves: ['id', 'docId', 'day', 'gateType', 'gate', 'kind', 'at', 'by', 'byName'],
  Units: ['code', 'sector'],   // كشف الوحدات الرسمي (MSA Units - By Parcel): كل وحدة وقطاعها
  // بلاغات الكول سنتر: شيت لوحده. ساري ٧٢ ساعة من وقت التسجيل، وبيتقفل أول ما يتسجل خروج
  Reports: ['id', 'createdAt', 'createdBy', 'createdByName', 'kind', 'sector', 'unit', 'details', 'expiresAt', 'status',
    'closedAt', 'closedBy', 'closedByName', 'closeNote', 'fileId', 'fileName', 'fileMime', 'updatedAt', 'gates', 'cancelReason', 'alertSeen']
};

// البوابات (من شيت MSA_Gates): الرئيسية + بوابات كل قطاع حسب رقمه
var MAIN_GATES = ['Gate 0', 'Surface Park', 'Gate 1', 'Gate 2', 'Gate 3', 'Gate 4'];
var SECTOR_GATES = {
  '1': ['Arezzo - Gate'], '2': ['Verona - Gate 1', 'Verona - Gate 2', 'Verona - Gate 3', 'Verona - Gate 4'], '3': ['Isola - Gate'], '4': ['Veneto - Gate'],
  '5': ['Catania - Gate 1', 'Catania - Gate 2', 'Catania - Gate 3', 'Catania - Gate 4'],
  '6': ['Greek Main - Gate 1', 'Greek Main - Gate 2', 'Greek APT - Gate', 'Greek & Riva Lagoons - Gate'], '7': ['Lea & Faya - Gate'], '8': ['Skaia & Altea - Gate'],
  '9': ['Riva Views - Gate'], '10': ['Riva - Gate', 'Salerno - Gate'], '11': ['Blanca P1 - Gate', 'Blanca P2 - Gate', 'Blanca P3 - Gate', 'Blanca P4 - Gate'],
  '12': ['Valencia - Gate'], '13': ['Vectoria - Gate 1', 'Vectoria - Gate 2'], '14': ['Verdi - Gate 1', 'Verdi - Gate 2'], '15': ['Marassi Bay - Gate 1', 'Marassi Bay - Gate 2'],
  '16': ['Safi Sands 1 - Gate 1', 'Safi Sands 2 - Gate 1', 'Safi Sands 2 - Gate 2'], '17': ['Celia - Gate'], '18': ['Marina Residences - Gate 1', 'Marina Residences - Gate 2'],
  '19': ['Marina 2 & Marina West - Gate 1', 'Marina 2 & Marina West - Gate 2'], '20': ['Marina Front & Views - Gate 1', 'Marina Front & Views - Gate 2']
};
var SNAP_KINDS = { in: 'الدخول', out: 'الخروج' };
var SNAP_VIEWERS = ['admin', 'entry', 'cctv'];   // مشرف القطاع ومشرف أمن إعمار ما بيشوفوش اللقطات

var TYPES = {
  unit: 'تصريح عمل وحدة',
  project: 'تصريح عمل مشروعات',
  facility: 'تصريح عمل مؤقت - المرافق',
  delegation: 'تفويض',
  retail: 'تصريح محلات',
  notice: 'بلاغ إدارة',   // إخطارات الجهات اللي بتيجي على الإيميل (قايمة أسماء وأرقام قومية وعربيات)
  other: 'أخرى'
};

// ===== بلاغات الكول سنتر =====
var REPORT_KINDS = { goods_in: 'دخول عفش / متعلقات / أدوات', goods_out: 'خروج عفش / متعلقات / أدوات', goods_both: 'دخول وخروج عفش / متعلقات / أدوات', visitor: 'دخول مالك / زائر', driver: 'دخول سواق',
  services: 'خدمات', install: 'تركيبات', finishing: 'مهندس تشطيبات', inspection: 'معاينة', delivery: 'دليفري', uber: 'أوبر', other: 'بلاغ آخر' };
var REPORT_HOURS = 72;
var REPORT_MAKERS = ['admin', 'entry', 'emaar'];   // الإدارة ومشرف أمن إعمار
var REPORT_CLOSERS = ['admin', 'supervisor'];       // بالإضافة للبوابات (بتسجيل الخروج)
var ALERT_DAYS = 7;   // تنبيهات البلاغات اللي خلصت مدتها بتفضل ظاهرة أسبوع لحد ما حد يراجعها
var NIGHT_HOUR = 18;  // تنبيه «دخل ولسه مخرجش» بيظهر الساعة ٦ مساءً كل يوم
/** آخر «٦ مساءً» عدّت (بتوقيت مصر): { at: ms, day: 'yyyy-MM-dd' } */
function nightMark_() {
  var now = new Date(), day = Utilities.formatDate(now, TZ, 'yyyy-MM-dd'), hr = +Utilities.formatDate(now, TZ, 'HH'), off = Utilities.formatDate(now, TZ, 'XXX');
  if (hr < NIGHT_HOUR) day = Utilities.formatDate(new Date(now.getTime() - 864e5), TZ, 'yyyy-MM-dd');
  return { at: new Date(day + 'T' + ('0' + NIGHT_HOUR).slice(-2) + ':00:00' + off).getTime(), day: day };
}
var REVIEWERS = ['admin', 'emaar', 'supervisor'];

var ROLES = { admin: 'مدير النظام', entry: 'إدخال بيانات', supervisor: 'مشرف قطاع', emaar: 'مشرف أمن إعمار', cctv: 'مراقب CCTV',
  main_gate: 'بوابة خارجية', sector_gate: 'بوابة قطاع' };
function scoped_(role) { return role === 'supervisor' || role === 'cctv' || role === 'sector_gate'; }
function isGate_(role) { return role === 'main_gate' || role === 'sector_gate'; }
// البوابات الداخلية بتتربط بالقطاع الحالي في شيت Sectors: بالاسم اللي قبل « - Gate» أولًا، وبعدين بالرقم القديم.
// كده لو القطاعات اتعملت من جديد أو اتغيّرت أرقامها، حسابات بوابات القطاعات مش بتبوظ.
var GATE_ALIAS = { 'greek main': 'greek & riva lagoons', 'greek apt': 'greek & riva lagoons', 'riva': 'riva & salerno', 'salerno': 'riva & salerno',
  'blanca p1': 'blanca', 'blanca p2': 'blanca', 'blanca p3': 'blanca', 'blanca p4': 'blanca', 'marina front & views': 'marina front & marina views' };
var _gateMap = null;
function gnorm_(v) { return String(v || '').toLowerCase().replace(/\s+/g, ' ').trim(); }
function gateMap_() {   // { sectorId: [gates] }
  if (_gateMap) return _gateMap;
  var secs = rows_('Sectors'), byName = {}, ids = {}, oldName = {};
  secs.forEach(function (x) { byName[gnorm_(x.name)] = x.id; ids[x.id] = 1; });
  DEFAULT_SECTORS.forEach(function (d) { oldName[d[0]] = gnorm_(d[1]); });
  var map = {};
  Object.keys(SECTOR_GATES).forEach(function (k) {
    SECTOR_GATES[k].forEach(function (g) {
      var pre = gnorm_(g.split(' - ')[0]);
      var id = byName[pre] || byName[GATE_ALIAS[pre] || ''] || (ids[k] ? k : '') || byName[oldName[k] || ''];
      if (id) (map[id] = map[id] || []).push(g);
    });
  });
  return (_gateMap = map);
}
function sectorOfGate_(g) { var m = gateMap_(); for (var k in m) if (m[k].indexOf(g) >= 0) return k; return ''; }

var DEFAULT_SECTORS = [
  ['1', 'Arezzo', 'سكني', 'arezzo, اريزو'],
  ['2', 'Verona', 'سكني', 'verona, فيرونا'],
  ['3', 'Isola', 'سكني', 'isola, ايزولا'],
  ['4', 'Veneto', 'سكني', 'veneto, فينيتو'],
  ['5', 'Catania', 'سكني', 'catania, كتانيا, كاتانيا'],
  ['6', 'Greek & Riva Lagoons', 'سكني', 'greek, riva lagoon, riva lagoons, جريك'],
  ['7', 'Lea & Faya', 'سكني', 'lea, faya'],
  ['8', 'Skaia & Altea', 'سكني', 'skaia, altea'],
  ['9', 'Riva Views', 'سكني', 'riva views, riva view'],
  ['10', 'Riva & Salerno', 'سكني', 'riva, salerno, سالرنو'],
  ['11', 'Blanca', 'سكني', 'blanca, بلانكا'],
  ['12', 'Valencia', 'سكني', 'valencia, فالنسيا'],
  ['13', 'Vectoria', 'سكني', 'vectoria, victoria, فيكتوريا'],
  ['14', 'Verdi', 'سكني', 'verdi, فيردي'],
  ['15', 'Marassi Bay', 'سكني', 'marassi bay'],
  ['16', 'Safi Sands', 'سكني', 'safi, safi sands'],
  ['17', 'Celia', 'سكني', 'celia, سيليا'],
  ['18', 'Marina Residences', 'سكني', 'marina residences, marina res'],
  ['19', 'Marina 2 & Marina West', 'سكني', 'marina 2, marina west'],
  ['20', 'Marina Front & Views', 'سكني', 'marina front, marina views'],
  ['m1', 'Marina', 'سكني', 'marina, marina 1, المارينا'],
  ['c1', 'Marina (تجاري)', 'تجاري', 'marina, المارينا'],
  ['c2', 'Promenade / Vida', 'تجاري', 'promenade, vida, بروميناد']
];

// ===== التشغيل =====
function doGet() {
  ensure_();
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle(APP_TITLE)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function ensure_() {
  var p = PropertiesService.getScriptProperties();
  if (p.getProperty('READY') === '3') return;
  Object.keys(SCHEMA).forEach(function (n) { sheet_(n); });
  var have = rows_('Sectors');
  DEFAULT_SECTORS.forEach(function (s) {   // أول مرة كلهم، وبعد كده اللي اتضاف جديد بس (زي Marina)
    if (!have.some(function (h) { return h.id === s[0]; })) append_('Sectors', { id: s[0], name: s[1], kind: s[2], keywords: s[3] });
  });
  moveMarina_();
  secret_();
  bump_();
  p.setProperty('READY', '3');
}

// الداتا المستوردة اللي مكانها «Marina» بس كانت في «أماكن عامة / غير محدد»: تتنقل لقطاع Marina
function moveMarina_() {
  var sh = sheet_('Docs'), last = sh.getLastRow();
  if (last < 2) return;
  var h = header_(sh), iS = h.indexOf('sector'), iU = h.indexOf('unit');
  var sec = sh.getRange(2, iS + 1, last - 1, 1).getValues(), unit = sh.getRange(2, iU + 1, last - 1, 1).getValues(), n = 0;
  for (var r = 0; r < sec.length; r++) {
    if (cell_(sec[r][0]) !== 'x1') continue;
    var m = cell_(unit[r][0]).match(/^marina(?:\s+(?:1|r1|r2|s1|s2))?(?:\s*·\s*(.*))?$/i);
    if (m) { sec[r][0] = 'm1'; unit[r][0] = out_(m[1] || ''); n++; } else unit[r][0] = out_(cell_(unit[r][0]));
  }
  if (n) { sh.getRange(2, iS + 1, sec.length, 1).setValues(sec); sh.getRange(2, iU + 1, unit.length, 1).setValues(unit); }
}

/** اختياري من المحرر: بيجهّز الشيت ويطبع رابطه. */
function setup() {
  ensure_();
  var msg = 'تمام. شيت البيانات: ' + ss_().getUrl() + (realAdmins_().length ? '' : ' · افتح لينك البرنامج وسجّل نفسك مدير بكود التسجيل.');
  Logger.log(msg);
  return msg;
}

// حساب admin/admin123 القديم (لو اتعمل من نسخة سابقة) مش بيتحسب مدير
function isDefault_(u) { return u.username === 'admin' && u.hash === hash_('admin123', u.salt); }
function realAdmins_() {
  return rows_('Users').filter(function (u) { return u.role === 'admin' && u.active === 'yes' && !isDefault_(u); });
}

function needsAdmin() { ensure_(); return realAdmins_().length === 0; }

function registerAdmin(code, name, username, password) {
  ensure_();
  return withLock_(function () {
    if (realAdmins_().length) throw new Error('فيه مدير متسجل بالفعل. ادخل بحسابك.');
    if (String(code || '').trim() !== setupCode_()) throw new Error('كود التسجيل غلط.');
    username = clean_(username, 40).toLowerCase();
    if (!/^[a-z0-9_\-]{3,40}$/.test(username)) throw new Error('اسم المستخدم إنجليزي وأرقام بس (٣ حروف على الأقل).');
    if (!clean_(name)) throw new Error('اكتب اسمك.');
    if (String(password || '').length < 6) throw new Error('الباسورد ٦ حروف على الأقل.');
    rows_('Users').forEach(function (u) { if (isDefault_(u)) { u.active = 'no'; update_('Users', u._row, u); } });
    var u = rows_('Users').filter(function (x) { return x.username === username; })[0] || { username: username, createdAt: now_() };
    u.name = clean_(name, 80); u.role = 'admin'; u.sectors = '*'; u.active = 'yes';
    u.salt = Utilities.getUuid().slice(0, 8); u.hash = hash_(String(password), u.salt);
    if (u._row) update_('Users', u._row, u); else append_('Users', u);
    return { token: makeToken_(u), user: userObj_(u), config: config_() };
  });
}

// ===== الشيتات =====
function ss_() {
  var ss = SpreadsheetApp.getActive();
  if (ss) return ss;
  var p = PropertiesService.getScriptProperties(), id = p.getProperty('SS_ID');
  // لو فيه شيت محفوظ وجوجل ما فتحهوش لحظة: نرمي خطأ ونحاول تاني، ومش نعمل شيت جديد فاضي مكانه أبدًا
  if (id) return SpreadsheetApp.openById(id);
  // أول مرة خالص: السكربت مش مربوط بشيت، يعمل شيت جديد لوحده ويفتكره
  ss = SpreadsheetApp.create('تصاريح وتفويضات مراسي - البيانات');
  p.setProperty('SS_ID', ss.getId());
  return ss;
}

function sheet_(name) {
  var ss = ss_(), sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); sh.appendRow(SCHEMA[name]); sh.setFrozenRows(1); return sh; }
  // إصلاح تلقائي لو عمود اتمسح
  var lastCol = Math.max(sh.getLastColumn(), 1);
  var head = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(String);
  var missing = SCHEMA[name].filter(function (k) { return head.indexOf(k) < 0; });
  if (missing.length) {
    var start = head.filter(function (h) { return h; }).length ? lastCol + 1 : 1;
    sh.getRange(1, start, 1, missing.length).setValues([missing]);
  }
  return sh;
}

function header_(sh) { return sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String); }

function cell_(v) {
  if (v instanceof Date) {
    var t = Utilities.formatDate(v, TZ, 'HH:mm:ss');
    return t === '00:00:00' ? Utilities.formatDate(v, TZ, 'yyyy-MM-dd') : v.toISOString();
  }
  return v === null || v === undefined ? '' : String(v);
}

function rows_(name) {
  var sh = sheet_(name), v = sh.getDataRange().getValues(), h = v.shift().map(String);
  return v.map(function (r, i) {
    var o = { _row: i + 2 };
    h.forEach(function (k, j) { if (k) o[k] = cell_(r[j]); });
    return o;
  }).filter(function (o) { return o[SCHEMA[name][0]] !== ''; });
}

function out_(v) {
  v = v === null || v === undefined ? '' : String(v);
  return /^[\d\s\-+.\/:]+$/.test(v) && v.trim() ? "'" + v : v;   // عشان الشيت مايحولش الأرقام والتواريخ
}

function append_(name, obj) {
  var sh = sheet_(name);
  sh.appendRow(header_(sh).map(function (k) { return out_(obj[k]); }));
}

function update_(name, row, obj) {
  var sh = sheet_(name), h = header_(sh);
  sh.getRange(row, 1, 1, h.length).setValues([h.map(function (k) { return out_(obj[k]); })]);
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('البرنامج مشغول بحفظ حاجة تانية دلوقتي. استنى ثواني وجرّب تاني.');
  try { var r = fn(); bump_(); return r; } finally { lock.releaseLock(); }
}

// لو حد عدّل في الشيت بإيده: النسخة المحفوظة تتجدد على طول (Simple trigger، بيشتغل لوحده من غير إعداد)
function onEdit() { try { bump_(); } catch (e) {} }

// ===== السرعة: نسخة محفوظة مؤقتًا من الشيتات =====
// أي حفظ (كل حاجة بتعدّي على withLock_) بيغيّر رقم النسخة DATA_VER، فالنسخة المحفوظة القديمة ماتتقراش تاني.
function ver_() { return PropertiesService.getScriptProperties().getProperty('DATA_VER') || '0'; }
function bump_() { PropertiesService.getScriptProperties().setProperty('DATA_VER', String(Date.now()) + Math.floor(Math.random() * 1000)); }
var BIG_CHUNK = 90000;
function cachePutBig_(name, tag, data) {
  try {
    var b64 = Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(JSON.stringify(data), 'application/json')).getBytes());
    var n = Math.ceil(b64.length / BIG_CHUNK), obj = {};
    if (n > 80) return;   // أكبر من حد الكاش: نقرا من الشيت عادي
    for (var i = 0; i < n; i++) obj[name + '|' + i] = b64.substr(i * BIG_CHUNK, BIG_CHUNK);
    obj[name + '|meta'] = JSON.stringify({ tag: tag, n: n, at: Date.now() });
    CacheService.getScriptCache().putAll(obj, 21600);
  } catch (e) {}
}
function cacheGetBig_(name, tag) {
  try {
    var c = CacheService.getScriptCache(), meta = c.get(name + '|meta');
    if (!meta) return null;
    var m = JSON.parse(meta);
    if (m.tag !== tag || Date.now() - (m.at || 0) > 15 * 60000) return null;   // أقصى عمر ١٥ دقيقة
    var keys = []; for (var i = 0; i < m.n; i++) keys.push(name + '|' + i);
    var got = c.getAll(keys), b64 = '';
    for (var j = 0; j < keys.length; j++) { if (!got[keys[j]]) return null; b64 += got[keys[j]]; }
    return JSON.parse(Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(b64), 'application/x-gzip')).getDataAsString());
  } catch (e) { return null; }
}
var _crows = {};
/** نفس rows_ بس من الكاش لو النسخة ما اتغيرتش (للقراية بس — الحفظ بيستخدم rows_ على طول). */
function crows_(name) {
  if (_crows[name]) return _crows[name];
  var tag = ver_(), v = cacheGetBig_('rows:' + name, tag);
  if (!v) { v = rows_(name); cachePutBig_('rows:' + name, tag, v); }
  return (_crows[name] = v);
}

// ===== أدوات =====
function now_() { return new Date().toISOString(); }
function today_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'); }
function clean_(v, n) { return String(v === null || v === undefined ? '' : v).replace(/[<>]/g, '').trim().slice(0, n || 300); }
function hex_(bytes) { return bytes.map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join(''); }
function hash_(pw, salt) { return hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + '|' + pw, Utilities.Charset.UTF_8)); }
function secret_() {
  var p = PropertiesService.getScriptProperties(), s = p.getProperty('SECRET');
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); p.setProperty('SECRET', s); }
  return s;
}
function sign_(s) { return hex_(Utilities.computeHmacSha256Signature(s, secret_())).slice(0, 32); }
function isDate_(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s || ''); }

// ===== الدخول =====
function makeToken_(u) {
  var exp = Date.now() + 30 * 24 * 3600 * 1000;
  var body = u.username + '.' + exp + '.' + String(u.hash).slice(0, 6);
  return body + '.' + sign_(body);
}

function userObj_(u) {
  var sectors = String(u.sectors || '').split(',').map(function (s) { return s.trim(); }).filter(String);
  if (u.role === 'sector_gate' && u.gate) { var gs = sectorOfGate_(u.gate); if (gs) sectors = [gs]; }
  return { username: u.username, name: u.name, role: u.role, roleName: ROLES[u.role] || u.role, sectors: sectors, gate: u.gate || '' };
}

function session_(token) {
  var p = String(token || '').split('.');
  if (p.length !== 4) throw new Error('SESSION_EXPIRED');
  var body = p.slice(0, 3).join('.');
  if (sign_(body) !== p[3] || Number(p[1]) < Date.now()) throw new Error('SESSION_EXPIRED');
  var u = crows_('Users').filter(function (x) { return x.username === p[0]; })[0];
  if (!u || u.active !== 'yes' || String(u.hash).slice(0, 6) !== p[2]) throw new Error('SESSION_EXPIRED');
  return userObj_(u);
}

function need_(user, roles) { if (roles.indexOf(user.role) < 0) throw new Error('الحساب ده مالوش صلاحية.'); }

function login(username, password) {
  ensure_();
  username = clean_(username).toLowerCase();
  var cache = CacheService.getScriptCache(), key = 'fail:' + username, fails = Number(cache.get(key) || 0);
  if (fails >= 5) throw new Error('محاولات غلط كتير. استنى ١٠ دقايق وجرّب تاني.');
  var u = rows_('Users').filter(function (x) { return x.username === username; })[0];
  if (!u || u.active !== 'yes' || isDefault_(u) || hash_(String(password || ''), u.salt) !== u.hash) {
    cache.put(key, String(fails + 1), 600);
    throw new Error('اسم المستخدم أو الباسورد غلط.');
  }
  cache.remove(key);
  return { token: makeToken_(u), user: userObj_(u), config: config_() };
}

function resume(token) { var user = session_(token); return { user: user, config: config_() }; }

function changePassword(token, oldPw, newPw) {
  var me = session_(token);
  if (String(newPw || '').length < 6) throw new Error('الباسورد الجديد لازم ٦ حروف على الأقل.');
  return withLock_(function () {
    var u = rows_('Users').filter(function (x) { return x.username === me.username; })[0];
    if (hash_(String(oldPw || ''), u.salt) !== u.hash) throw new Error('الباسورد القديم غلط.');
    u.salt = Utilities.getUuid().slice(0, 8); u.hash = hash_(String(newPw), u.salt);
    update_('Users', u._row, u);
    return { token: makeToken_(u) };
  });
}

function config_() {
  var rtypes = {}; Object.keys(REPORT_KINDS).forEach(function (k) { rtypes['r_' + k] = REPORT_KINDS[k]; });
  return { types: TYPES, rtypes: rtypes, reportHours: REPORT_HOURS, roles: ROLES, today: today_(), mainGates: MAIN_GATES, sectorGates: gateMap_(),
    sectors: rows_('Sectors').map(function (s) { return { id: s.id, name: s.name, kind: s.kind, keywords: s.keywords, gates: s.gates || '' }; }) };
}

// ===== التصاريح =====
// قطاع «All Marassi»: التصريح بتاعه بيوصل لكل القطاعات والبوابات
var _allSec = null;
function isAllSector_(id) {
  if (_allSec === null) { _allSec = {}; crows_('Sectors').forEach(function (s) { if (/^all\s*marassi$/i.test(String(s.name).trim())) _allSec[s.id] = 1; }); }
  return !!_allSec[String(id)];
}
function canSee_(user, doc) {
  if (!scoped_(user.role)) return true;
  if (isAllSector_(doc.sector)) return true;
  return user.sectors.indexOf('*') >= 0 || user.sectors.indexOf(String(doc.sector)) >= 0;
}

/** البلاغ بشكل التصريح، علشان القايمة والكروت والبوابات والاطّلاع يشتغلوا عليه زي التصاريح. */
function repAsDoc_(r) {
  var day = function (iso) { var t = new Date(iso); return isNaN(t) ? '' : Utilities.formatDate(t, TZ, 'yyyy-MM-dd'); };
  return { id: r.id, type: 'r_' + r.kind, refNo: '', sector: r.sector, unit: r.unit, party: '', contact: '',
    from: day(r.createdAt), to: day(r.expiresAt), title: REPORT_KINDS[r.kind] || 'بلاغ', description: r.details, labor: '',
    people: '[]', vehicles: '[]', fileId: r.fileId, fileName: r.fileName, fileMime: r.fileMime, notes: '', status: r.status,
    cancelReason: r.cancelReason, updatedAt: r.updatedAt || r.createdAt, createdAt: r.createdAt, createdBy: r.createdBy, createdByName: r.createdByName,
    workHours: '', gates: r.gates, isReport: true, expiresAt: r.expiresAt, closedAt: r.closedAt, closedByName: r.closedByName, closeNote: r.closeNote };
}
function repOpen_(r) { return r.status === 'open' && new Date(r.expiresAt).getTime() > Date.now(); }
function findAny_(id) {   // تصريح ولا بلاغ
  var d = rows_('Docs').filter(function (x) { return x.id === id; })[0];
  if (d) return { doc: d };
  var r = rows_('Reports').filter(function (x) { return x.id === id; })[0];
  return r ? { doc: repAsDoc_(r), rep: r } : {};
}

function parseJson_(s) { try { var v = JSON.parse(s || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } }

function listDocs(token, opts) {
  var user = session_(token);
  opts = opts || {};
  var stamp = ver_() + '|' + today_() + '|' + Math.floor(Date.now() / 600000);   // كل ١٠ دقايق بيتحدث (البلاغات اللي مدتها بتخلص)
  if (opts.ver && opts.ver === stamp && !opts.q) return { same: true, ver: stamp };
  try { purgeOldFiles_(); } catch (e) {}   // مفيش جديد: رد سريع من غير ما نقرا أي شيت
  var keepFrom = Utilities.formatDate(new Date(Date.now() - (opts.days || 60) * 864e5), TZ, 'yyyy-MM-dd');
  var docs;
  if (opts.q) {   // بحث في كل الداتا (القديمة كمان)
    var q = norm_(opts.q);
    docs = crows_('Docs').filter(function (d) {
      return canSee_(user, d) && norm_([d.refNo, d.unit, d.party, d.contact, d.title, d.description, d.notes, d.people, d.vehicles].join(' ')).indexOf(q) >= 0;
    }).sort(function (a, b) { return a.to < b.to ? 1 : -1; }).slice(0, 80);
  } else docs = crows_('Docs').filter(function (d) { return canSee_(user, d) && (opts.all || d.to >= keepFrom || !d.to); });
  var keepIso = keepFrom + 'T00:00:00';
  var reps = crows_('Reports').map(repAsDoc_).filter(function (d) {
    if (!canSee_(user, d)) return false;
    if (opts.q) return norm_([d.unit, d.description, d.title, d.createdByName].join(' ')).indexOf(norm_(opts.q)) >= 0;
    return opts.all || d.createdAt >= keepIso;
  });
  docs = docs.concat(reps);
  if (isGate_(user.role)) docs = docs.filter(function (d) { return gateSees_(user, d); });
  var day = today_(), moveBy = {}, allDays = {};
  docs.forEach(function (d) { if (d.type === 'retail') allDays[d.id] = 1; });   // تصاريح المحلات: البوابة بتشوف سجل الحركة كله طول مدة التصريح
  if (MOVE_VIEWERS.indexOf(user.role) >= 0 || isGate_(user.role))
    crows_('Moves').forEach(function (m) { if (isGate_(user.role) && m.day !== day && !allDays[m.docId]) return; (moveBy[m.docId] = moveBy[m.docId] || []).push(moveOut_(m)); });
  var lastBy = {};   // آخر حركة لكل تصريح على البوابة الخارجية وبوابة القطاع (من كل الأيام)
  crows_('Moves').forEach(function (m) { var o = lastBy[m.docId] = lastBy[m.docId] || {}; if (!o[m.gateType] || o[m.gateType].at < m.at) o[m.gateType] = moveOut_(m); });
  var renew = {};   // سجل التجديدات: كل فترات نفس تصريح العمل
  crows_('Docs').forEach(function (d) { if (isWork_(d.type) && d.status !== 'cancelled') (renew[renewKey_(d)] = renew[renewKey_(d)] || []).push({ id: d.id, from: d.from, to: d.to }); });
  var snapBy = {};
  crows_('Snaps').forEach(function (x) { (snapBy[x.docId] = snapBy[x.docId] || []).push({ id: x.id, day: x.day, kind: x.kind, fileId: x.fileId, at: x.at, byName: x.byName }); });
  var ackRows = crows_('Acks'), byDoc = {};
  ackRows.forEach(function (a) { (byDoc[a.docId] = byDoc[a.docId] || []).push(a); });
  var sups = user.role === 'supervisor' ? [] : crows_('Users').filter(function (u) { return u.role === 'supervisor' && u.active === 'yes'; }).map(userObj_);
  // تنبيهات البلاغات:
  //  • night  : دخل ولسه مخرجش — بيظهر كل يوم الساعة ٦ مساءً (لو الدخول كان قبلها) لحد ما يتسجل الخروج أو حد يعلّم «تمت المراجعة» لليلة دي
  //  • stuck  : مدته خلصت (٧٢ ساعة) وكان دخل ومتسجلش خروج — وقت انتهائه
  //  • noshow : مدته خلصت ومحدش دخل خالص — وقت انتهائه
  var alerts = [];
  if (['admin', 'entry', 'emaar', 'supervisor', 'main_gate', 'sector_gate'].indexOf(user.role) >= 0) {
    var allMoves = {}; crows_('Moves').forEach(function (m) { (allMoves[m.docId] = allMoves[m.docId] || []).push(moveOut_(m)); });
    var since = Date.now() - ALERT_DAYS * 864e5, night = nightMark_();
    crows_('Reports').forEach(function (r) {
      if (r.status !== 'open') return;
      var exp = new Date(r.expiresAt).getTime(), expired = exp <= Date.now();
      if (expired && exp < since) return;
      var d = repAsDoc_(r);
      if (!canSee_(user, d)) return;
      if (user.role === 'sector_gate' && String(d.sector) !== sectorOfGate_(user.gate)) return;
      var ms = (allMoves[r.id] || []).slice().sort(function (a, b) { return a.at < b.at ? -1 : 1; });
      var firstIn = ms.filter(function (m) { return m.kind === 'in'; })[0], kind = '';
      if (expired) kind = firstIn ? 'stuck' : 'noshow';
      else if (firstIn && new Date(firstIn.at).getTime() < night.at && r.alertSeen !== night.day) kind = 'night';
      if (!kind) return;
      alerts.push({ id: r.id, kind: r.kind, sector: r.sector, unit: r.unit, details: r.details, createdAt: r.createdAt, expiresAt: r.expiresAt, alert: kind, moves: ms });
    });
  }
  return {
    today: today_(), ver: stamp, alerts: alerts,
    docs: docs.map(function (d) {
      var mine = (byDoc[d.id] || []).filter(function (a) { return a.at >= (d.updatedAt || d.createdAt); });
      var o = {};
      SCHEMA.Docs.forEach(function (k) { o[k] = d[k]; });
      o.last = lastBy[d.id] || {};
      if (!d.isReport && isWork_(d.type)) { var rw = renew[renewKey_(d)] || []; if (rw.length > 1) o.periods = rw.map(function (x) { return { from: x.from, to: x.to, me: x.id === d.id }; }).sort(function (a, b) { return a.from < b.from ? -1 : a.from > b.from ? 1 : (a.to < b.to ? -1 : 1); }); }
      if (d.isReport) { o.isReport = true; o.expiresAt = d.expiresAt; o.closedAt = d.closedAt; o.closedByName = d.closedByName; o.closeNote = d.closeNote; }
      o.files = parseJson_(d.files);
      o.people = parseJson_(d.people); o.vehicles = parseJson_(d.vehicles); o.snaps = SNAP_VIEWERS.indexOf(user.role) >= 0 ? (snapBy[d.id] || []) : []; o.moves = moveBy[d.id] || [];
      if (user.role === 'supervisor') o.acked = mine.some(function (a) { return a.username === user.username; });
      else {
        var expected = sups.filter(function (s) { return canSee_(s, d); });
        o.acks = mine.map(function (a) { return { name: a.name, at: a.at }; });
        o.pending = expected.filter(function (s) { return !mine.some(function (a) { return a.username === s.username; }); })
          .map(function (s) { return s.name; });
      }
      return o;
    }).sort(function (a, b) { return a.createdAt < b.createdAt ? 1 : -1; })
  };
}

function norm_(s) {
  return String(s || '').replace(/[٠-٩]/g, function (c) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(c); })
    .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[\s\-_\/\\.#"{}\[\]:,]/g, '').toLowerCase();
}

function cleanList_(arr, keys, max) {
  return (Array.isArray(arr) ? arr : []).slice(0, max).map(function (r) {
    var o = {}; keys.forEach(function (k) { o[k] = clean_(r && r[k], 120); }); return o;
  }).filter(function (o) { return keys.some(function (k) { return o[k]; }); });
}

function saveDoc(token, d) {
  var user = session_(token);
  need_(user, ['admin', 'entry']);
  d = d || {};
  if (!TYPES[d.type]) throw new Error('اختار نوع التصريح.');
  var sectors = config_().sectors.map(function (s) { return s.id; });
  if (sectors.indexOf(String(d.sector)) < 0) throw new Error('اختار القطاع.');
  if (!isDate_(d.from) || !isDate_(d.to)) throw new Error('اكتب تاريخ البداية والنهاية.');
  if (d.to < d.from) throw new Error('تاريخ النهاية قبل تاريخ البداية.');
  return withLock_(function () {
    var row = {
      type: d.type, refNo: clean_(d.refNo, 60), sector: String(d.sector), unit: clean_(d.unit, 120),
      party: clean_(d.party, 150), contact: clean_(d.contact, 60), from: d.from, to: d.to,
      title: clean_(d.title, 200), description: clean_(d.description, 1500), labor: clean_(d.labor, 10),
      people: JSON.stringify(cleanList_(d.people, ['name', 'nid', 'phone', 'role'], d.type === 'notice' ? 400 : 40)),
      vehicles: JSON.stringify(cleanList_(d.vehicles, ['plate', 'model', 'color', 'owner'], d.type === 'notice' ? 200 : 15)),
      fileId: clean_(d.fileId, 120), fileName: clean_(d.fileName, 150), fileMime: clean_(d.fileMime, 60),
      notes: clean_(d.notes, 500), updatedAt: now_(),
      closeOnExit: d.closeOnExit ? '1' : '', review: '',
      files: JSON.stringify(ownFiles_(d.files)),
      workHours: clean_(d.workHours, 40), gates: (Array.isArray(d.gates) ? d.gates : String(d.gates || '').split(',')).map(function (g) { return clean_(g, 60); }).filter(String).slice(0, 20).join(', ')
    };
    if (d.id) {
      var old = rows_('Docs').filter(function (x) { return x.id === d.id; })[0];
      if (!old) throw new Error('التصريح مش موجود.');
      for (var k in row) old[k] = row[k];
      update_('Docs', old._row, old);
      return { id: old.id };
    }
    if (row.refNo) {
      var dup = rows_('Docs').filter(function (x) { return x.refNo === row.refNo && x.type === row.type && x.status !== 'cancelled'; })[0];
      if (dup && !d.allowDup) throw new Error('DUP:' + row.refNo);
    }
    if (!row.refNo && row.type === 'retail' && !d.allowDup) {   // تصريح محل من غير رقم: نفس المحل والتواريخ والوصف = متكرر
      var key = norm_(row.party + '|' + row.description);
      var dup2 = rows_('Docs').filter(function (x) { return x.type === 'retail' && x.status !== 'cancelled' && x.from === row.from && x.to === row.to && norm_(x.party + '|' + x.description) === key; })[0];
      if (dup2) throw new Error('DUP:' + (row.party || 'تصريح محل'));
    }
    row.id = Utilities.getUuid().slice(0, 8);
    row.createdAt = row.updatedAt;
    row.createdBy = user.username; row.createdByName = user.name; row.status = 'active';
    append_('Docs', row);
    return { id: row.id };
  });
}

/** المرفقات الإضافية (البطايق وغيرها): بس الملفات اللي اترفعت من البرنامج نفسه (في فولدر المرفقات) */
var MAX_FILES = 12, FILES_KEEP_DAYS = 14;
function ownFiles_(list) {
  var fid = folder_().getId();
  return cleanList_(list, ['id', 'name', 'mime', 'kind'], MAX_FILES).filter(function (f) {
    try { var it = DriveApp.getFileById(f.id).getParents(); while (it.hasNext()) if (it.next().getId() === fid) return true; } catch (e) {}
    return false;
  });
}
/** رفع بطاقة / مرفق لتصريح، ولو صورة بيتقري (عشان الرقم القومي والاسم) */
function uploadCard(token, b64, mime, name, doOcr) {
  var user = session_(token);
  need_(user, ['admin', 'entry', 'emaar']);
  mime = String(mime || '');
  if (!/^image\/|^application\/pdf$/.test(mime)) throw new Error('ارفع صورة أو PDF بس.');
  var blob = Utilities.newBlob(Utilities.base64Decode(b64), mime, clean_(name || 'card', 150));
  var f = folder_().createFile(blob), res = { id: f.getId(), name: f.getName(), mime: mime, text: '' };
  if (doOcr && /^image\//.test(mime)) { var o = ocr_(blob); res.text = o.text; res.warning = o.error || ''; }
  return res;
}
/** قراية صورة من غير ما تتحفظ (صفحات PDF البطايق) */
function ocrImage(token, b64) {
  need_(session_(token), ['admin', 'entry', 'emaar']);
  var o = ocr_(Utilities.newBlob(Utilities.base64Decode(b64), 'image/jpeg', 'page.jpg'));
  return { text: o.text, warning: o.error || '' };
}
/** تصاريح المحلات: مرفقاتها (البطايق والصور) بتتمسح لوحدها بعد ١٤ يوم من نهاية التصريح، والتصريح نفسه بيفضل أرشيف. مرة في اليوم. */
function purgeOldFiles_() {
  var p = PropertiesService.getScriptProperties(), day = today_();
  if (p.getProperty('FILES_CLEAN') === day) return;
  p.setProperty('FILES_CLEAN', day);
  var lim = Utilities.formatDate(new Date(Date.now() - FILES_KEEP_DAYS * 864e5), TZ, 'yyyy-MM-dd'), n = 0;
  withLock_(function () {
    rows_('Docs').forEach(function (d) {
      if (d.type !== 'retail' || !(d.to < lim) || n >= 40) return;
      var fs = parseJson_(d.files); if (d.fileId) fs.push({ id: d.fileId });
      if (!fs.length) return;
      fs.forEach(function (f) { try { DriveApp.getFileById(f.id).setTrashed(true); } catch (e) {} });
      d.files = '[]'; d.fileId = ''; d.fileName = ''; d.fileMime = ''; d.filesGone = day;
      update_('Docs', d._row, d); n++;
    });
  });
}

/** تصريح محل سريع من مشرف إعمار: بيشتغل على طول، ومتعلّم «محتاج مراجعة» لحد ما الإدارة تراجعه. المدة يوم لـ ٣ أيام من النهارده. */
var QUICK_MAX_DAYS = 3;
function saveQuick(token, d) {
  var user = session_(token);
  need_(user, ['emaar', 'admin']);
  d = d || {};
  var sec = config_().sectors.filter(function (x) { return String(x.id) === String(d.sector); })[0];
  if (!sec) throw new Error('اختار المكان.');
  var days = Math.max(1, Math.min(QUICK_MAX_DAYS, parseInt(d.days, 10) || 1));
  if (!clean_(d.party, 150) && !clean_(d.description, 1500) && !(d.people || []).length) throw new Error('اكتب اسم المحل أو التفاصيل أو الأسماء.');
  return withLock_(function () {
    var old = d.id ? rows_('Docs').filter(function (x) { return x.id === d.id; })[0] : null;
    if (d.id && !old) throw new Error('التصريح مش موجود.');
    if (old && user.role !== 'admin' && (old.createdBy !== user.username || old.review !== 'pending')) throw new Error('تقدر تعدّل التصاريح اللي إنت ضفتها بس، وقبل ما الإدارة تراجعها.');
    var from = old ? old.from : today_();
    var to = Utilities.formatDate(new Date(new Date(from + 'T12:00:00Z').getTime() + (days - 1) * 864e5), 'UTC', 'yyyy-MM-dd');
    var row = old || { id: Utilities.getUuid().slice(0, 8), createdAt: now_(), createdBy: user.username, createdByName: user.name, status: 'active', type: 'retail', gates: '', workHours: '' };
    row.sector = String(sec.id); row.party = clean_(d.party, 150); row.description = clean_(d.description, 1500); row.notes = clean_(d.notes, 500);
    row.from = from; row.to = to; row.updatedAt = now_(); row.review = 'pending';
    row.people = JSON.stringify(cleanList_(d.people, ['name', 'nid', 'phone', 'role'], 40));
    row.vehicles = JSON.stringify(cleanList_(d.vehicles, ['plate', 'model', 'color', 'owner'], 15));
    row.files = JSON.stringify(ownFiles_(d.files));
    if (old) update_('Docs', old._row, row); else append_('Docs', row);
    return { id: row.id, to: to };
  });
}
/** الإدارة راجعت تصريح مشرف إعمار ← العلامة بتتشال */
function reviewDoc(token, id) {
  need_(session_(token), ['admin', 'entry']);
  return withLock_(function () {
    var d = rows_('Docs').filter(function (x) { return x.id === id; })[0];
    if (!d) throw new Error('التصريح مش موجود.');
    d.review = ''; update_('Docs', d._row, d);
    return true;
  });
}

function cancelDoc(token, id, reason) {
  var user = session_(token);
  need_(user, ['admin', 'entry', 'emaar']);
  return withLock_(function () {
    var d = rows_('Docs').filter(function (x) { return x.id === id; })[0];
    if (!d) throw new Error('التصريح مش موجود.');
    if (user.role === 'emaar' && (d.createdBy !== user.username || d.review !== 'pending')) throw new Error('تقدر تلغي التصاريح اللي إنت ضفتها بس، وقبل ما الإدارة تراجعها.');
    d.status = 'cancelled'; d.cancelReason = clean_(reason, 200); d.updatedAt = now_();
    update_('Docs', d._row, d);
    return true;
  });
}

function ackDoc(token, id) {
  var user = session_(token);
  var d = findAny_(id).doc;
  if (!d || !canSee_(user, d)) throw new Error('التصريح مش موجود.');
  var since = d.updatedAt || d.createdAt;
  if (rows_('Acks').some(function (a) { return a.docId === id && a.username === user.username && a.at >= since; })) return true;
  return withLock_(function () {
    append_('Acks', { docId: id, username: user.username, name: user.name, at: now_() });
    return true;
  });
}

// ===== بلاغات الكول سنتر: إضافة / تعديل / إلغاء / قفل =====
function saveReport(token, d) {
  var user = session_(token);
  need_(user, REPORT_MAKERS);
  d = d || {};
  if (!REPORT_KINDS[d.kind]) throw new Error('اختار نوع البلاغ.');
  if (!config_().sectors.some(function (s) { return String(s.id) === String(d.sector); })) throw new Error('اختار القطاع.');
  var unit = clean_(d.unit, 120), details = clean_(d.details, 1500);
  if (!unit) throw new Error('اكتب رقم الوحدة.');
  if (!details) throw new Error('اكتب تفاصيل البلاغ.');
  return withLock_(function () {
    if (d.id) {
      var r = rows_('Reports').filter(function (x) { return x.id === d.id; })[0];
      if (!r) throw new Error('البلاغ مش موجود.');
      if (r.status !== 'open') throw new Error('البلاغ ده اتقفل، مينفعش يتعدل.');
      if (repEntered_(r.id)) throw new Error('اتسجل دخول على البلاغ ده، مينفعش يتعدل. البوابة تلغي الدخول الأول.');
      r.kind = d.kind; r.sector = String(d.sector); r.unit = unit; r.details = details; r.updatedAt = now_();
      if (d.fileId) { r.fileId = clean_(d.fileId, 120); r.fileName = clean_(d.fileName, 150); r.fileMime = clean_(d.fileMime, 60); }
      update_('Reports', r._row, r);
      return { id: r.id };
    }
    // منع التكرار: نفس الوحدة ونفس نص البلاغ اتسجلوا في آخر ٧٢ ساعة (ومش ملغي) ← رفض
    var key = norm_(unit) + '|' + norm_(details), since = new Date(Date.now() - REPORT_HOURS * 3600 * 1000).toISOString();
    var dup = rows_('Reports').filter(function (x) { return x.status !== 'cancelled' && x.createdAt >= since && norm_(x.unit) + '|' + norm_(x.details) === key; })[0];
    if (dup) throw new Error('البلاغ ده متسجل قبل كده بواسطة ' + (dup.createdByName || '—') + ' يوم ' + Utilities.formatDate(new Date(dup.createdAt), TZ, 'dd/MM HH:mm') + '، ومش هيتسجل تاني.');
    var at = now_();
    var o = { id: 'R' + Utilities.getUuid().slice(0, 7), createdAt: at, updatedAt: at, createdBy: user.username, createdByName: user.name,
      kind: d.kind, sector: String(d.sector), unit: unit, details: details, status: 'open',
      expiresAt: new Date(Date.now() + REPORT_HOURS * 3600 * 1000).toISOString(),
      fileId: clean_(d.fileId, 120), fileName: clean_(d.fileName, 150), fileMime: clean_(d.fileMime, 60) };
    append_('Reports', o);
    return { id: o.id };
  });
}
function cancelReport(token, id, reason) {
  var user = session_(token);
  need_(user, REPORT_MAKERS);
  return withLock_(function () {
    var r = rows_('Reports').filter(function (x) { return x.id === id; })[0];
    if (!r) throw new Error('البلاغ مش موجود.');
    if (repEntered_(r.id)) throw new Error('اتسجل دخول على البلاغ ده، مينفعش يتلغي. سجّل الخروج أو البوابة تلغي الدخول الأول.');
    r.status = 'cancelled'; r.cancelReason = clean_(reason, 200); r.updatedAt = now_();
    update_('Reports', r._row, r);
    return true;
  });
}
function repEntered_(id) { return ['main', 'sector'].some(function (g) { var L = lastMove_(id, g); return L && L.kind === 'in'; }); }
function closeRep_(r, user, where, note) {
  r.status = 'closed'; r.closedAt = now_(); r.closedBy = user.username;
  r.closedByName = user.name + (where ? ' · ' + where : ''); r.closeNote = clean_(note, 300);
  update_('Reports', r._row, r);
}
/** مشرف القطاع (أو المدير) بيسجّل الخروج ويقفل البلاغ. */
function closeReport(token, id, note) {
  var user = session_(token);
  need_(user, REPORT_CLOSERS);
  return withLock_(function () {
    var r = rows_('Reports').filter(function (x) { return x.id === id; })[0];
    if (!r || !canSee_(user, repAsDoc_(r))) throw new Error('البلاغ مش موجود.');
    if (r.status !== 'open') throw new Error('البلاغ ده مقفول بالفعل.');
    append_('Moves', { id: Utilities.getUuid().slice(0, 8), docId: id, day: today_(), gateType: 'sector', gate: user.role === 'supervisor' ? 'مشرف القطاع' : 'الإدارة',
      kind: 'out', at: now_(), by: user.username, byName: user.name });
    closeRep_(r, user, user.role === 'supervisor' ? 'مشرف القطاع' : 'الإدارة', note);
    return true;
  });
}
/** تنبيه بلاغ خلصت مدته: الإدارة / إعمار / مشرف القطاع بيعلّموا إنه اتراجع. */
function reviewReport(token, id, note) {
  var user = session_(token);
  need_(user, REVIEWERS);
  return withLock_(function () {
    var r = rows_('Reports').filter(function (x) { return x.id === id; })[0];
    if (!r || !canSee_(user, repAsDoc_(r))) throw new Error('البلاغ مش موجود.');
    if (r.status !== 'open') throw new Error('البلاغ ده اتقفل أو اتراجع بالفعل.');
    if (new Date(r.expiresAt).getTime() > Date.now()) {   // لسه ساري: المراجعة بتخفي تنبيه الليلة دي بس، والبلاغ يفضل مفتوح
      r.alertSeen = nightMark_().day; r.updatedAt = r.updatedAt || now_();
      update_('Reports', r._row, r);
      return true;
    }
    r.status = 'reviewed'; r.closedAt = now_(); r.closedBy = user.username; r.closedByName = user.name + ' · مراجعة'; r.closeNote = clean_(note, 300);
    update_('Reports', r._row, r);
    return true;
  });
}

/** مرفق للبلاغ (صورة أو PDF من الكول سنتر). */
function uploadAttach(token, b64, mime, name) {
  var user = session_(token);
  need_(user, REPORT_MAKERS);
  mime = String(mime || '');
  if (!/^image\/|^application\/pdf$/.test(mime)) throw new Error('ارفع صورة أو PDF بس.');
  var f = folder_().createFile(Utilities.newBlob(Utilities.base64Decode(b64), mime, clean_(name || 'report', 150)));
  return { fileId: f.getId(), fileName: f.getName(), fileMime: mime };
}

// ===== التقارير =====
function reportData(token) {
  var user = session_(token);
  need_(user, ['admin']);   // التقارير لمدير النظام بس
  var acks = {}, moves = {}, emaarU = {};
  rows_('Users').forEach(function (u) { if (u.role === 'emaar') emaarU[u.username] = 1; });
  rows_('Acks').forEach(function (a) { (acks[a.docId] = acks[a.docId] || []).push({ u: a.username, at: a.at }); });
  rows_('Moves').forEach(function (m) { (moves[m.docId] = moves[m.docId] || []).push(moveOut_(m)); });
  return {
    today: today_(),
    docs: rows_('Docs').map(function (d) {
      return { id: d.id, type: d.type, sector: d.sector, from: d.from, to: d.to, status: d.status, unit: d.unit, party: d.party,
        title: d.title || d.description, createdAt: d.createdAt, updatedAt: d.updatedAt || d.createdAt,
        people: parseJson_(d.people).length, acks: acks[d.id] || [], workHours: d.workHours || '', moves: moves[d.id] || [], imp: /^استيراد/.test(d.createdByName || ''),
        desc: d.type === 'retail' ? String(d.description || '').slice(0, 1500) : '', review: d.review || '', byEmaar: !!emaarU[d.createdBy], gates: d.gates || '' };
    }),
    supervisors: rows_('Users').filter(function (u) { return u.role === 'supervisor' && u.active === 'yes'; }).map(userObj_),
    reports: rows_('Reports').map(function (r) {   // بلاغات الكول سنتر للتقارير
      return { id: r.id, kind: r.kind, sector: r.sector, unit: r.unit, createdAt: r.createdAt, expiresAt: r.expiresAt, status: r.status,
        closedAt: r.closedAt, closedByName: r.closedByName, createdByName: r.createdByName, moves: moves[r.id] || [], acks: acks[r.id] || [], text: String(r.details || '').slice(0, 120) };
    })
  };
}

// ===== فرق المفوضين (من الإقرارات) =====
// الفريق: مفوض + وحداته + أسماء الناس اللي شغالين معاه. صلاحيته مربوطة بتفويضه الأساسي على كل وحدة.
function tn_(v) { return String(v || '').toLowerCase().replace(/[٠-٩]/g, function (c) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(c); }).replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[\s\-_\/\\.·:،,()#]/g, ''); }
function nameToks_(s) {
  return String(s || '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[^\u0621-\u064Aa-zA-Z\s]/g, ' ').replace(/(^|\s)(عبد|ابو)\s+/g, '$1$2')
    .replace(/(^|\s)(ا|أ|م|د)\s*(?=\s)/g, ' ').trim().toLowerCase().split(/\s+/).filter(String);
}
/** نفس الشخص: الاسم الأقصر كله موجود في الأطول، وأول اسم زي بعض («احمد سامي» = «احمد سامي احمد دسوقي») */
function sameName_(a, b) {
  var x = nameToks_(a), y = nameToks_(b);
  if (!x.length || !y.length) return false;
  if (x.length > y.length) { var t = x; x = y; y = t; }
  if (x.length < 3) return x.join(' ') === y.join(' ');   // اسم ثنائي («محمد احمد») لازم يبقى زي بعض بالظبط، علشان الأسامي المتكررة
  return x[0] === y[0] && x.every(function (w) { return y.indexOf(w) >= 0; });
}
function teamUnits_(units) { return String(units || '').split(/[,،;\n]+|\s+و\s+/).map(function (u) { return u.trim(); }).filter(String); }
function unitHit_(docUnit, u) {
  var du = String(docUnit || ''), code = tn_(du.indexOf('·') >= 0 ? du.split('·').pop() : du), k = tn_(u);
  return !!k && (code === k || (k.length >= 3 && tn_(du).slice(-k.length) === k));
}
function unitCodeOf_(u) { u = String(u || ''); return (u.indexOf('·') >= 0 ? u.split('·').pop() : u).trim(); }
function linkOf_(d, u, day) { return { unit: u, ok: d.to >= day && d.from <= day, to: d.to, from: d.from, sector: String(d.sector), owner: d.party, state: d.to < day ? 'ended' : d.from > day ? 'soon' : 'ok' }; }
/** وحدات المفوض: المكتوبة في الإقرار (وكل واحدة بحالة تفويضها). لو الإقرار مفيهوش وحدات ← كل الوحدات اللي اسمه عليها في التفويضات.
 *  extra = وحدات اسمه عليها في التفويضات ومش مكتوبة في الإقرار. */
function teamLinks_(t, delegs, day) {
  var mine = delegs.filter(function (d) { return d._ppl.some(function (p) { return sameName_(p.name, t.delegate); }) || sameName_(d.party, t.delegate); });
  var best = {};   // أحدث تفويض لكل وحدة
  mine.forEach(function (d) { var k = tn_(unitCodeOf_(d.unit)); if (!best[k] || best[k].to < d.to) best[k] = d; });
  var units = teamUnits_(t.units), used = {};
  if (!units.length) return { auto: true, extra: [], links: Object.keys(best).map(function (k) { return linkOf_(best[k], unitCodeOf_(best[k].unit), day); }) };
  var links = units.map(function (u) {
    var hit = Object.keys(best).filter(function (k) { return unitHit_(best[k].unit, u); }).map(function (k) { return best[k]; }).sort(function (a, b) { return a.to < b.to ? 1 : -1; })[0];
    if (hit) { used[tn_(unitCodeOf_(hit.unit))] = 1; return linkOf_(hit, u, day); }
    var other = delegs.filter(function (d) { return unitHit_(d.unit, u); })[0];
    return { unit: u, ok: false, sector: other ? String(other.sector) : (unitSectors_(u)[0] || ''), state: other ? 'other' : 'none', owner: other ? other.party : '' };
  });
  var extra = Object.keys(best).filter(function (k) { return !used[k] && best[k].to >= day; }).map(function (k) { return { unit: unitCodeOf_(best[k].unit), sector: String(best[k].sector), to: best[k].to }; });
  return { auto: false, extra: extra, links: links };
}
function listTeams(token) {
  var user = session_(token), day = today_();
  var delegs = rows_('Docs').filter(function (d) { return d.type === 'delegation' && d.status !== 'cancelled'; });
  delegs.forEach(function (d) { d._ppl = parseJson_(d.people); });
  var mineSec = function (sec) { return !scoped_(user.role) || canSee_(user, { sector: sec }); };
  var out = [];
  rows_('Teams').forEach(function (t) {
    var L = teamLinks_(t, delegs, day), links = L.links;
    var secs = links.map(function (l) { return l.sector; }).filter(function (x, i, a) { return x && a.indexOf(x) === i; });
    if (scoped_(user.role) && !secs.some(mineSec)) return;
    var shown = links.filter(function (l) { return mineSec(l.sector); });   // المشرف وبوابة القطاع بيشوفوا وحدات قطاعهم بس
    var ok = links.filter(function (l) { return l.ok; });
    out.push({ id: t.id, delegate: t.delegate, nid: t.nid, notes: t.notes, members: parseJson_(t.members), units: shown, hidden: links.length - shown.length,
      sectors: secs, auto: L.auto, extra: L.extra.filter(function (x) { return mineSec(x.sector); }), unitsText: t.units,
      active: ok.length > 0, activeHere: shown.some(function (l) { return l.ok; }), validTo: ok.map(function (l) { return l.to; }).sort().pop() || '', updatedAt: t.updatedAt, createdByName: t.createdByName });
  });
  return { today: day, teams: out, canEdit: ['admin', 'entry'].indexOf(user.role) >= 0, scoped: scoped_(user.role) };
}
function cleanTeam_(t) {
  return { delegate: clean_(t.delegate, 120), nid: clean_(t.nid, 20).replace(/\D/g, ''), units: teamUnits_(t.units).join(', ').slice(0, 4000), notes: clean_(t.notes, 500),
    members: JSON.stringify(cleanList_(t.members, ['name', 'nid'], 200).filter(function (m) { return m.name; }).map(function (m) { m.nid = String(m.nid || '').replace(/\D/g, ''); return m; })) };
}
function saveTeam(token, t) {
  var user = session_(token);
  need_(user, ['admin', 'entry']);
  var c = cleanTeam_(t || {});
  if (!c.delegate) throw new Error('اكتب اسم المفوض.');
  return withLock_(function () {
    var all = rows_('Teams'), old = t.id ? all.filter(function (x) { return x.id === t.id; })[0] : all.filter(function (x) { return tn_(x.delegate) === tn_(c.delegate); })[0];
    var row = old || { id: Utilities.getUuid().slice(0, 8), createdAt: now_(), createdBy: user.username, createdByName: user.name };
    Object.keys(c).forEach(function (k) { row[k] = c[k]; }); row.updatedAt = now_();
    if (old) update_('Teams', old._row, row); else append_('Teams', row);
    return { id: row.id, updated: !!old };
  });
}
function deleteTeam(token, id) {
  need_(session_(token), ['admin', 'entry']);
  return withLock_(function () {
    var t = rows_('Teams').filter(function (x) { return x.id === id; })[0];
    if (!t) throw new Error('الفريق مش موجود.');
    sheet_('Teams').deleteRow(t._row);
    return true;
  });
}
/** رفع شيت الفرق: نفس المفوض ← فريقه بيتحدّث (الوحدات والأسماء زي الشيت)، مفوض جديد ← فريق جديد */
function importTeams(token, list) {
  var user = session_(token);
  need_(user, ['admin', 'entry']);
  if (!Array.isArray(list) || !list.length) throw new Error('الشيت فاضي.');
  return withLock_(function () {
    var all = rows_('Teams'), by = {}, added = 0, updated = 0, people = 0;
    all.forEach(function (x) { by[tn_(x.delegate)] = x; });
    var sh = sheet_('Teams'), h = header_(sh), news = [];
    list.slice(0, 2000).forEach(function (t) {
      var c = cleanTeam_(t); if (!c.delegate) return;
      people += JSON.parse(c.members).length;
      var old = by[tn_(c.delegate)];
      if (old) { Object.keys(c).forEach(function (k) { old[k] = c[k]; }); old.updatedAt = now_(); if (old._row) update_('Teams', old._row, old); updated++; return; }
      var row = { id: Utilities.getUuid().slice(0, 8), createdAt: now_(), createdBy: user.username, createdByName: clean_('شيت · ' + user.name, 80), updatedAt: now_() };
      Object.keys(c).forEach(function (k) { row[k] = c[k]; });
      news.push(row); by[tn_(c.delegate)] = row; added++;
    });
    if (news.length) sh.getRange(sh.getLastRow() + 1, 1, news.length, h.length).setValues(news.map(function (o) { return h.map(function (k) { return out_(o[k]); }); }));
    return { added: added, updated: updated, people: people };
  });
}

/** لو تحميل الـ Excel من المتصفح ماشتغلش: بيتحفظ في Drive ويرجع لينك */
function saveExport(token, b64, name) {
  need_(session_(token), ['admin']);
  var f = folder_().createFile(Utilities.newBlob(Utilities.base64Decode(b64), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', clean_(name || 'تقرير.xlsx', 120)));
  return { url: f.getUrl() };
}

// ===== الملفات والقراءة التلقائية =====
function folder_() {
  var p = PropertiesService.getScriptProperties(), id = p.getProperty('FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  var f = DriveApp.createFolder('مرفقات تصاريح مراسي');
  p.setProperty('FOLDER_ID', f.getId());
  return f;
}

function scanFile(token, b64, mime, name, pageImg) {
  var user = session_(token);
  need_(user, ['admin', 'entry']);
  mime = String(mime || 'application/octet-stream');
  if (!/^image\/|^application\/pdf$/.test(mime)) throw new Error('ارفع صورة أو PDF بس.');
  name = clean_(name || 'scan', 150);
  var blob = Utilities.newBlob(Utilities.base64Decode(b64), mime, name);
  var file = folder_().createFile(blob);
  var res = { fileId: file.getId(), fileName: name, fileMime: mime, text: '', warning: '' };
  // الـ PDF بيتقرا من صورة أول صفحة (أسرع، ومن غير حد الـ OCR بتاع ملفات الـ PDF)
  var ocrBlob = /pdf/.test(mime) && pageImg ? Utilities.newBlob(Utilities.base64Decode(pageImg), 'image/jpeg', 'page1.jpg') : blob;
  var o = ocr_(ocrBlob);
  res.text = o.text;
  if (!res.text) res.warning = o.error
    ? 'القراءة التلقائية وقفت: ' + o.error + ' — كمّل البيانات يدوي.'
    : 'مفيش كلام اتقرا من الملف. كمّل البيانات يدوي.';
  res.fields = parseDoc_(res.text, name, config_().sectors);
  if (res.fields.type === 'retail') arabize_(res.fields);
  var us = res.fields.unit ? unitSectors_(res.fields.unit) : [];   // الوحدة معروفة في الكشف ← قطاعها هو اللي يتختار
  if (us.length === 1) res.fields.sector = us[0];
  return res;
}

function ocr_(blob) {
  if (typeof Drive === 'undefined') return { text: '', error: 'خدمة Drive API مش ظاهرة للنسخة المنشورة (اعمل Deploy ← New version)' };
  var id, text = '', error = '';
  for (var attempt = 0; attempt < 3; attempt++) {
    error = '';
    try {
      if (Drive.Files.create) id = Drive.Files.create({ name: 'permit-ocr', mimeType: 'application/vnd.google-apps.document' }, blob, { ocrLanguage: 'ar' }).id;
      else id = Drive.Files.insert({ title: 'permit-ocr', mimeType: blob.getContentType() }, blob, { ocr: true, ocrLanguage: 'ar' }).id;
      text = DocumentApp.openById(id).getBody().getText();
    } catch (e) {
      error = String(e && e.message || e).slice(0, 200);
    } finally {
      try { if (id) DriveApp.getFileById(id).setTrashed(true); } catch (e2) {}
      id = null;
    }
    if (!error || !/rate limit|quota|backend|internal/i.test(error)) break;
    Utilities.sleep(2500 * (attempt + 1));   // جوجل مزحوم: استنى وجرّب تاني
  }
  if (/rate limit/i.test(error)) error = 'جوجل وقّف القراءة مؤقتًا من كتر الطلبات، جرّب كمان دقيقة';
  return { text: text || '', error: error };
}

/** للفحص من المحرر: بيقرا آخر ملف اترفع ويطبع النتيجة في الـ Execution log. */
function testOcr() {
  var it = folder_().getFiles(), last = null;
  while (it.hasNext()) { var f = it.next(); if (!last || f.getDateCreated() > last.getDateCreated()) last = f; }
  if (!last) { Logger.log('مفيش ملفات مرفوعة لسه. ارفع صورة من البرنامج الأول.'); return; }
  Logger.log('الملف: ' + last.getName() + ' · Drive API: ' + (typeof Drive === 'undefined' ? 'مش موجود' : (Drive.Files.create ? 'v3' : 'v2')));
  if (/pdf/i.test(last.getMimeType())) Logger.log('ملحوظة: البرنامج بيقرا الـ PDF من صورة أول صفحة. الفحص ده بيجرّب الـ PDF نفسه، فالأفضل تجرّب بصورة أو سكرين شوت.');
  var o = ocr_(last.getBlob());
  Logger.log(o.error ? 'خطأ: ' + o.error : 'اتقرا ' + o.text.length + ' حرف:\n' + o.text.slice(0, 500));
  Logger.log(JSON.stringify(parseDoc_(o.text, last.getName(), config_().sectors)));
}

// ===== البوابات: تسجيل دخول وخروج العمالة (البوابة الخارجية + بوابة القطاع) =====
var MOVE_VIEWERS = ['admin', 'entry', 'emaar', 'supervisor'];
function moveOut_(m) { return { id: m.id, day: m.day, gateType: m.gateType, gate: m.gate, kind: m.kind, at: m.at, byName: m.byName, by: m.by }; }

// البوابة بتشوف التصاريح الساري النهارده اللي مسموح تدخل منها (أو اللي مالهاش بوابات محددة)
function gateSees_(user, d) {
  var day = today_();
  if (d.isReport) {   // البلاغ: مفتوح ولسه ماعداش ٧٢ ساعة، وبيظهر على كل البوابات الخارجية وبوابات قطاعه
    if (d.status !== 'open' || new Date(d.expiresAt).getTime() <= Date.now()) return false;
    if (user.role === 'sector_gate') return String(d.sector) === sectorOfGate_(user.gate) || isAllSector_(d.sector);
    if (!d.gates) return true;
  } else if (d.status === 'cancelled' || d.status === 'closed' || d.from > day || d.to < day) return false;
  if (user.role === 'sector_gate' && String(d.sector) !== sectorOfGate_(user.gate) && !isAllSector_(d.sector)) return false;
  var list = String(d.gates || sectorGatesOf_(d.sector)).split(',').map(function (g) { return g.trim(); }).filter(String);
  if (!list.length) return true;
  if (user.role === 'main_gate') return list.indexOf(user.gate) >= 0 || !list.some(function (g) { return MAIN_GATES.indexOf(g) >= 0; });
  return list.indexOf(user.gate) >= 0 || !list.some(function (g) { return !!sectorOfGate_(g); });
}

// البوابات اللي الإدارة حددتها للقطاع (بتتطبق على أي تصريح مالوش بوابات محددة)
var _secGates = null;
function sectorGatesOf_(id) {
  if (!_secGates) { _secGates = {}; rows_('Sectors').forEach(function (x) { _secGates[x.id] = x.gates || ''; }); }
  return _secGates[String(id)] || '';
}

function recordMove(token, docId, kind) {
  var user = session_(token);
  if (!isGate_(user.role)) throw new Error('التسجيل للبوابات بس.');
  if (kind !== 'in' && kind !== 'out') throw new Error('اختار دخول ولا خروج.');
  var f = findAny_(docId), d = f.doc;
  var lateOut = f.rep && kind === 'out' && f.rep.status === 'open' && new Date(f.rep.expiresAt).getTime() <= Date.now() && (user.role !== 'sector_gate' || String(f.rep.sector) === sectorOfGate_(user.gate));   // خروج متأخر بعد ما المدة خلصت
  if (!d || !canSee_(user, d) || (!gateSees_(user, d) && !lateOut)) throw new Error(f.rep ? 'البلاغ ده اتقفل أو خلصت مدته.' : 'التصريح ده مش ساري النهارده على البوابة دي.');
  var gt = user.role === 'main_gate' ? 'main' : 'sector';
  return withLock_(function () {
    // سجل الحركة: مينفعش «دخل» مرتين ورا بعض على نفس النوع من البوابات، ولا «خرج» من غير «دخل» قبله
    var last = lastMove_(docId, gt);
    if (!lateOut) {
      if (kind === 'in' && last && last.kind === 'in') throw new Error('متسجل دخول بالفعل' + (last.gate ? ' من ' + last.gate : '') + ' الساعة ' + Utilities.formatDate(new Date(last.at), TZ, 'HH:mm') + '. لازم يتسجل الخروج الأول.');
      if (kind === 'out' && (!last || last.kind !== 'in')) throw new Error('مفيش دخول متسجل على ' + (gt === 'main' ? 'البوابة الخارجية' : 'بوابة القطاع') + '. سجّل الدخول الأول.');
    }
    var m = { id: Utilities.getUuid().slice(0, 8), docId: docId, day: today_(), gateType: gt,
      gate: user.gate, kind: kind, at: now_(), by: user.username, byName: user.name };
    append_('Moves', m);
    if (f.rep && kind === 'out') closeRep_(f.rep, user, user.gate, '');   // البلاغ بيتقفل مع أول خروج
    var o = moveOut_(m); if (f.rep && kind === 'out') o.closed = true;
    // تصريح محل «يتقفل مع أول خروج»: بيتقفل بخروج البوابة الخارجية (أو بوابة القطاع لو التصريح مالوش بوابة خارجية)
    if (!f.rep && kind === 'out' && d.closeOnExit && (gt === 'main' || !hasMainGate_(d))) {
      d.status = 'closed'; d.closedAt = m.at; d.closedBy = user.username; d.closedByName = user.name;
      update_('Docs', d._row, d);
      o.closed = true;
    }
    return o;
  });
}

function hasMainGate_(d) {
  var list = String(d.gates || sectorGatesOf_(d.sector)).split(',').map(function (g) { return g.trim(); }).filter(String);
  return !list.length || list.some(function (g) { return MAIN_GATES.indexOf(g) >= 0; });
}
/** نص إيميل ملصوق (تصريح محل أو غيره) ← نفس قراية الملفات */
function parseText(token, text, force) {
  var user = session_(token);
  need_(user, ['admin', 'entry', 'emaar']);
  text = String(text || '').slice(0, 20000);
  var secs = config_().sectors, f = parseDoc_(text, '', secs);
  if (force === 'retail') {   // تصريح محل سريع (مشرف إعمار): أي كلام ← محل، والمكان من الأماكن التجارية بس
    var com = secs.filter(function (x) { return x.kind === 'تجاري'; });
    if (f.type !== 'retail') { f.type = 'retail'; f.description = text.trim().slice(0, 1500); f.people = namesFrom_(text).map(function (n) { return { name: n, nid: '', phone: '', role: '' }; }); }
    if (!com.some(function (x) { return String(x.id) === String(f.sector); })) f.sector = matchSector_(text, 'retail', com) || fuzzySector_(text, com);
  }
  var us = f.type !== 'retail' && f.unit ? unitSectors_(f.unit) : [];
  if (us.length === 1) f.sector = us[0];
  if (f.type === 'retail') arabize_(f);
  return f;
}
/** تصاريح المحلات: السطور المكتوبة إنجليزي في الوصف بتتترجم لعربي (ترجمة جوجل المجانية جوه Apps Script)، والأصل بيفضل تحتها */
function arabize_(f) {
  var lines = String(f.description || '').split('\n'), idx = [];
  lines.forEach(function (l, i) { var lat = (l.match(/[A-Za-z]/g) || []).length, ar = (l.match(/[\u0621-\u064A]/g) || []).length; if (lat >= 4 && lat > ar) idx.push(i); });
  if (!idx.length) return f;
  var orig = idx.map(function (i) { return lines[i]; }), tr = [];
  try {
    tr = LanguageApp.translate(orig.join('\n'), 'en', 'ar').split('\n');
    if (tr.length !== orig.length) tr = orig.map(function (l) { return LanguageApp.translate(l, 'en', 'ar'); });
  } catch (e) { return f; }
  idx.forEach(function (i, k) { if (tr[k] && tr[k].trim()) lines[i] = tr[k].trim(); });
  f.description = lines.join('\n') + '\n🔤 الأصل: ' + orig.join(' / ');
  f.translated = true;
  return f;
}

/** آخر حركة لتصريح على نوع بوابات (main / sector) */
function lastMove_(docId, gt) {
  return rows_('Moves').filter(function (m) { return m.docId === docId && m.gateType === gt; }).sort(function (a, b) { return a.at < b.at ? -1 : 1; }).pop() || null;
}
/** إلغاء «دخل» اتسجل بالغلط في بلاغ كول سنتر: البوابة اللي سجلته (أو المدير) — لو لسه مفيش بعده خروج. */
function undoMove(token, docId) {
  var user = session_(token);
  if (!isGate_(user.role) && user.role !== 'admin') throw new Error('مالكش صلاحية.');
  var f = findAny_(docId);
  if (!f.rep) throw new Error('إلغاء الدخول للبلاغات بس.');
  if (f.rep.status !== 'open') throw new Error('البلاغ ده اتقفل بالفعل.');
  return withLock_(function () {
    var ms = rows_('Moves').filter(function (m) { return m.docId === docId && (user.role === 'admin' || m.gateType === (user.role === 'main_gate' ? 'main' : 'sector')); })
      .sort(function (a, b) { return a.at < b.at ? -1 : 1; });
    var m = ms.pop();
    if (!m || m.kind !== 'in') throw new Error('مفيش دخول تتلغي.');
    if (user.role !== 'admin' && m.by !== user.username) throw new Error('الدخول ده اتسجل من بوابة تانية، متقدرش تلغيه.');
    sheet_('Moves').deleteRow(m._row);
    return true;
  });
}

// ===== لقطات الكاميرات: صورة العمالة وقت دخول الوحدة ووقت الخروج =====
function snapsFolder_() {
  var p = PropertiesService.getScriptProperties(), id = p.getProperty('SNAPS_FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  var f = folder_().createFolder('لقطات CCTV');
  p.setProperty('SNAPS_FOLDER_ID', f.getId());
  return f;
}

function uploadSnap(token, docId, kind, b64) {
  var user = session_(token);
  need_(user, ['cctv', 'admin']);
  if (!SNAP_KINDS[kind]) throw new Error('اختار دخول ولا خروج.');
  var d = rows_('Docs').filter(function (x) { return x.id === docId; })[0];
  if (!d || !canSee_(user, d) || d.status === 'cancelled') throw new Error('التصريح ده مش موجود.');
  var day = today_();
  if (d.from > day || d.to < day) throw new Error('التصريح ده مش ساري النهارده.');
  var name = (d.unit || 'unit') + ' - ' + day + ' - ' + SNAP_KINDS[kind] + '.jpg';
  var file = snapsFolder_().createFile(Utilities.newBlob(Utilities.base64Decode(b64), 'image/jpeg', name));
  return saveSnap_(user, d.id, kind, file.getId());
}

function saveSnap_(user, docId, kind, fileId) {
  return withLock_(function () {
    var x = { id: Utilities.getUuid().slice(0, 8), docId: docId, day: today_(), kind: kind, fileId: fileId, at: now_(), by: user.username, byName: user.name };
    append_('Snaps', x);
    return { id: x.id, day: x.day, kind: x.kind, fileId: x.fileId, at: x.at, byName: x.byName };
  });
}

function getFile(token, fileId) {
  var user = session_(token);
  if (!fileId) throw new Error('مفيش مرفق.');
  fileId = String(fileId);
  var snapDocs = {}; rows_('Snaps').forEach(function (x) { if (x.fileId === fileId) snapDocs[x.docId] = 1; });
  if (Object.keys(snapDocs).length && SNAP_VIEWERS.indexOf(user.role) < 0) throw new Error('مالكش صلاحية على الملف ده.');
  // لازم الملف يكون مرفق تصريح أو لقطة كاميرا، والمستخدم يقدر يشوف التصريح ده
  var ok = rows_('Docs').concat(rows_('Reports').map(repAsDoc_)).some(function (d) {
    return (d.fileId === fileId || snapDocs[d.id] || String(d.files || '').indexOf(fileId) >= 0 && parseJson_(d.files).some(function (x) { return x.id === fileId; })) && canSee_(user, d) && (!isGate_(user.role) || gateSees_(user, d));
  });
  if (!ok) throw new Error('مالكش صلاحية على الملف ده.');
  var f = DriveApp.getFileById(fileId), b = f.getBlob();
  return { b64: Utilities.base64Encode(b.getBytes()), mime: b.getContentType(), name: f.getName() };
}

// ===== قراءة النص (من غير أي خدمة خارجية) =====
function parseDoc_(text, fileName, sectors) {
  var t = String(text || '').replace(/[‎‏‪-‮]/g, '')
    .replace(/[٠-٩]/g, function (c) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(c); });
  var all = t + '\n' + String(fileName || '').replace(/[_]+/g, ' ');
  var lines = t.split(/\n/).map(function (l) { return l.replace(/\s+/g, ' ').trim(); }).filter(Boolean);
  var f = { type: 'other', refNo: '', unit: '', party: '', contact: '', from: '', to: '', title: '', description: '', labor: '', sector: '', people: [], vehicles: [] };

  var arMsg = /تصريح\s*(ال)?دخول|المواد\s*المراد|الغرض\s*من\s*الزيار/.test(all) && !/store\s*name|msa\s*location/i.test(all);
  if (/retail\s*permit|store\s*name|msa\s*location|\bRP-\d+/i.test(all) || arMsg) f.type = 'retail';
  else if (/خطاب\s*تفويض|افوض|أفوض|اﻓﻮض|delegation/i.test(all)) f.type = 'delegation';
  else if (/PKG\s*#?\s*\d+|projects?\s*department|مدير\s*مشروع/i.test(all)) f.type = 'project';
  else if (/[إا]دار[ةه]\s*المرافق|عمل\s*مؤقت/.test(all)) f.type = 'facility';
  else if (/work\s*permit\s*subject|client\s*name|number\s*of\s*labou?r/i.test(all)) f.type = 'unit';

  var NEXT_LABEL = /\s+(?=تاريخ\s*(البد|الانتهاء)|[اأ]سم\s*(الشرك|المهندس)|رقم\s*(تليفون|المحمول)|وصف\s*العمل|المكان\s*بالتفصيل|ورقمها)/;
  var FORM_LABEL = /^(document\s*number|unique\s*id|form\s*name|email|project|store\s*name|approval\s*comment|msa\s*location|list\s*of\s*retail|contact\s*no|start\s*date|end\s*date|calculation|description)\b/i;
  function after(re) {
    for (var i = 0; i < lines.length; i++) {
      var m = lines[i].match(re);
      if (m) {
        var v = lines[i].slice(m.index + m[0].length).replace(/^[\s:：\-\/.]+/, '').replace(/[.\-_…]{3,}/g, '').trim();
        v = v.split(NEXT_LABEL)[0].trim();
        if (v) return v;
        var nx = (lines[i + 1] || '').replace(/[.\-_…]{3,}/g, '').trim();
        if (nx && !/:\s*$/.test(nx) && !FORM_LABEL.test(nx)) return nx;
      }
    }
    return '';
  }
  function dateOf(s) {
    var m = String(s || '').match(/(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})/);
    if (m) return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
    m = String(s || '').match(/(\d{1,2})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{2,4})/);
    if (m) { var y = m[3].length === 2 ? '20' + m[3] : m[3]; return y + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2); }
    return '';
  }

  if (f.type === 'retail' && arMsg) {
    // رسالة: «يرجى إصدار تصريح دخول للرقم 1980 لدخول "ذا هب" ... البوابة رقم 4 ... الغرض ... المواد المراد إخراجها»
    var flat = lines.join(' ');
    var trimV = function (v) { return String(v || '').replace(/^[\s:：\-]+|[\s.،,:]+$/g, '').trim(); };
    var pq = flat.match(/(?:لشرك[ةه]|للشرك[ةه]|شرك[ةه]|لمحل|للمحل|المحل)\s*["«“]([^"»”]{1,60})["»”]/);   // اسم بين علامتين: لشركة "Drop"
    var pm = flat.match(/(?:للرقم|لمحل|للمحل|المحل|لشرك[ةه]|للشرك[ةه])\s*(?:رقم\s*)?["«“]?\s*([^\s"»”(،,.]+)/);
    if (pq) f.party = pq[1].trim(); else if (pm) f.party = pm[1];
    var lm = flat.match(/(?:لدخول|للدخول)\s*(?:مجمع|مول|منطق[ةه]|مبن[يى])?\s*["«“]?([^"»”(.،\n]+?)["»”]?\s*(?:\(([^)]+)\))?(?=[.،,]|\s*$|\s+(?:تاريخ|يوم|من|في))/);
    if (lm) f.unit = trimV(lm[1] + (lm[2] ? ' (' + lm[2] + ')' : ''));
    var ds = arDates_(flat);
    if (ds[0]) { f.from = ds[0]; f.to = ds[ds.length - 1]; }
    f.workHours = timeRange_(flat);
    var gm = flat.match(/البواب[ةه]\s*(?:رقم\s*)?(\d+)|gate\s*(?:no\.?\s*)?(\d+)/i);
    if (gm && MAIN_GATES.indexOf('Gate ' + (gm[1] || gm[2])) >= 0) f.gates = ['Gate ' + (gm[1] || gm[2])];
    // الوصف: كل اللي مكتوب من «الغرض» لآخر الرسالة (من غير التحية والإمضاء)، أيًا كانت العناوين اللي تحته
    var SIGN = /^(مع\s*(خالص|التحي|الشكر)|شكر|وتفضلوا|best|regards|thanks|kind\s*regards|sent\s*from)/i;
    var gi = -1; lines.forEach(function (l, i) { if (gi < 0 && /الغرض/.test(l)) gi = i; });
    var body = [], purpose = '', nItems = 0;
    if (gi >= 0) {
      for (var j = gi; j < lines.length && !SIGN.test(lines[j]); j++) {
        var l = lines[j].replace(/^[•●▪◦\-–*·]+\s*|^\d{1,2}\s*[-.)]\s+/, function (b) { return b ? '• ' : ''; }).trim();
        var bullet = /^• /.test(l); l = l.replace(/^• /, '');
        var head = l.match(/^([^:：]{2,45})[:：]\s*(.*)$/);   // أي عنوان قصير قبله «:»
        if (!bullet && head && head[1].trim().split(/\s+/).length <= 6) {
          var h = head[1].trim(), rest = trimV(head[2]), items = /مواد|[اأ]غراض|معدات|بنود|[اأ]صناف|حاجات|منقولات/.test(h);
          var lbl = /الغرض|غرض/.test(h) ? 'الغرض:' : items && /(إ|ا)?خراج|خارج|خروج/.test(h) ? '📦 خروج:' : items && /(إ|ا)?دخال|داخل|دخول/.test(h) ? '📦 دخول:' : items ? '📦 ' + h + ':' : h + ':';
          body.push(lbl + (rest ? ' ' + rest : ''));
          if (/الغرض/.test(h) && rest) purpose = rest;
          continue;
        }
        l = trimV(l); if (!l) continue;
        if (!purpose && body.length === 1 && /^الغرض:$/.test(body[0])) { purpose = l; body[0] += ' ' + l; continue; }
        var prev = body[body.length - 1] || '';
        if (bullet || /^📦/.test(prev) || /^• /.test(prev)) { body.push('• ' + l); nItems++; } else body.push(l);
      }
    }
    f.title = purpose;
    f.description = body.join('\n');
  } else if (f.type === 'retail') {
    var st = after(/start\s*date/i), en = after(/end\s*date/i), tm = /(\d{1,2}:\d{2})/;
    if (tm.test(st) && tm.test(en)) f.workHours = ('0' + st.match(tm)[1]).slice(-5) + ' - ' + ('0' + en.match(tm)[1]).slice(-5);
    f.refNo = (all.match(/RP-\d+/i) || [''])[0].toUpperCase();
    f.party = after(/store\s*name/i);
    f.unit = after(/msa\s*location/i);
    f.title = after(/list\s*of\s*retail\s*permits?/i);
    f.contact = after(/contact\s*no\.?/i);
    f.from = dateOf(after(/start\s*date/i));
    f.to = dateOf(after(/end\s*date/i));
    var di = -1; lines.forEach(function (l, i) { if (di < 0 && /^description\b/i.test(l)) di = i; });   // الوصف: كل اللي بعد Description
    var dEnd = lines.length; for (var q = di + 1; di >= 0 && q < lines.length; q++) if (/^(مع\s*(خالص|التحي|الشكر)|شكر|best|regards|thanks|kind\s*regards|sent\s*from|approval\s*comment|calculation)/i.test(lines[q])) { dEnd = q; break; }
    f.description = di >= 0 ? [lines[di].replace(/^description\s*[:：]?\s*/i, '')].concat(lines.slice(di + 1, dEnd)).filter(String).join('\n') : '';
  } else if (f.type === 'unit') {
    f.party = after(/client\s*name/i);
    f.unit = after(/unit\s*number/i);
    f.title = after(/work\s*permit\s*subject/i);
    f.labor = (after(/number\s*of\s*labou?r/i).match(/\d+/) || [''])[0];
    f.description = after(/^description|الوصف\s*التفصيلي/i);
  } else if (f.type === 'project') {
    f.refNo = (all.match(/PKG\s*#?\s*(\d+)/i) || ['', ''])[1] ? 'PKG#' + all.match(/PKG\s*#?\s*(\d+)/i)[1] : '';
    f.party = after(/اسم\s*الشرك[ةه]\s*\/?\s*المقاول|[اأ]سم\s*الشرك[ةه]/);
    f.title = after(/وصف\s*العمل(\s*بالتفصيل)?/);
    var eng = after(/[اأ]سم\s*المهندس(\s*المس[ئؤ]ول)?/);
    if (eng && !/\d{4}/.test(eng)) f.people.push({ name: eng.replace(/تاريخ.*$/, '').trim(), nid: '', phone: '', role: 'المهندس المسئول' });
    f.contact = (after(/رقم\s*تليفون|حال[ةه]\s*الطوارئ/).match(/0\d{9,10}/) || [''])[0];
    f.from = dateOf(after(/تاريخ\s*البد[ءا]/));
    f.to = dateOf(after(/تاريخ\s*الانتهاء/));
  } else if (f.type === 'facility') {
    f.party = after(/اسم\s*الشرك[ةه]/);
    f.unit = after(/المكان\s*بالتفصيل/);
    f.title = after(/وصف\s*العمل(\s*بالتفصيل)?/);
    f.from = dateOf(after(/تاريخ\s*البد[ءا]/));
    f.to = dateOf(after(/تاريخ\s*الانتهاء/));
  } else if (f.type === 'delegation') {
    f.party = after(/السيد\s*\/?\s*[ةه]?/).replace(/مالك.*$/, '').trim();
    f.unit = after(/الوحد[ةه]\s*:?\s*رقم|رقم\s*الوحد[ةه]/);
    var tp = [];
    [['زراع', 'زراعة'], ['مدرس', 'مدرس'], ['حمام السباح', 'صيانة حمام سباحة'], ['سائق', 'سائق'], ['عمال[ةه] منزلي', 'عمالة منزلية'],
     ['تشطيب', 'تشطيبات'], ['الأتوبيس|الاتوبيس', 'الأتوبيس الداخلي'], ['غسيل', 'غسيل سيارات']].forEach(function (p) {
      if (new RegExp(p[0]).test(all) && /✓|☑|☒|x|X|✔/.test(all)) tp.push(p[1]);
    });
    f.title = tp.length && tp.length < 4 ? 'تفويض ' + tp.join(' / ') : 'تفويض';
    var ds = all.match(/من\s*تاريخ([^\n]*)/);
    if (ds) { var two = ds[1].split(/إل[يى]|الى/); f.from = dateOf(two[0]); f.to = dateOf(two[1]); }
  }

  // تواريخ احتياطي: أول تاريخين في النص
  if (!f.from || !f.to) {
    var found = [], re = /(\d{4}[\/\-.]\d{1,2}[\/\-.]\d{1,2}|\d{1,2}\s*[\/\-.]\s*\d{1,2}\s*[\/\-.]\s*\d{2,4})/g, m;
    while ((m = re.exec(t)) && found.length < 4) { var dd = dateOf(m[1]); if (dd && found.indexOf(dd) < 0) found.push(dd); }
    if (!f.from && found[0]) f.from = found[0];
    if (!f.to && found[1]) f.to = found[1] > f.from ? found[1] : f.to;
  }
  if (f.from && f.to && f.to < f.from) { var x = f.from; f.from = f.to; f.to = x; }
  if (!f.unit) { var u = all.match(/\b[A-Z0-9]{1,5}-[A-Z0-9]{1,6}-\d{1,4}\b/i); if (u) f.unit = u[0].toUpperCase(); }
  if (!f.contact) f.contact = (t.match(/\b01[0125][\s\-]?\d{3,4}[\s\-]?\d{4}\b/) || [''])[0];
  if (f.type === 'retail' && f.from && !f.to) f.to = f.from;
  if (f.type === 'retail' && !f.people.length) f.people = namesFrom_(t).map(function (n) { return { name: n, nid: '', phone: '', role: '' }; });
  f.sector = (f.type === 'retail' && f.unit && (matchSector_(f.unit, f.type, sectors) || fuzzySector_(f.unit, sectors))) || matchSector_(all, f.type, sectors);
  return f;
}

/** المكان مكتوب بغلطة إملائية (Mporioum بدل Mporium): أقرب اسم أو كلمة مفتاحية لقطاع تجاري بفرق حرفين بالكتير */
function fuzzySector_(text, sectors) {
  var clean = function (v) { return String(v || '').toLowerCase().replace(/[^a-z\u0600-\u06FF]/g, ''); };
  var words = String(text || '').toLowerCase().split(/[\s,()\-\/]+/).map(clean).filter(function (w) { return w.length >= 4; });
  words.push(clean(text));
  var best = '', bd = 99;
  (sectors || []).forEach(function (s) {
    if (s.kind !== 'تجاري') return;
    String(s.keywords || '').split(',').concat([s.name]).concat(String(s.name).split(/\s+/)).map(clean).filter(function (k) { return k.length >= 4; }).forEach(function (k) {
      words.forEach(function (w) {
        var d = lev_(w, k), lim = Math.min(2, Math.floor(Math.min(w.length, k.length) / 4));
        if (d <= lim && d < bd) { bd = d; best = s.id; }
      });
    });
  });
  return best;
}
function lev_(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 99;
  var p = [], i, j;
  for (j = 0; j <= b.length; j++) p[j] = j;
  for (i = 1; i <= a.length; i++) {
    var c = [i];
    for (j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    p = c;
  }
  return p[b.length];
}

/** أسماء جوه الكلام: «ا. عبد الرحمن محمد/ ا/ احمد طه» أو سطور مترقمة «1- محمد احمد» */
function namesFrom_(t) {
  var out = [], add = function (n) { n = String(n || '').replace(/\s+/g, ' ').trim(); var w = n.split(' ').length; if (w >= 2 && w <= 6 && out.indexOf(n) < 0 && !/مرفق|البطاق|برجاء|السماح|الجرد|الفرع|تصريح/.test(n)) out.push(n); };
  var W = '(?!(?:ا|أ|م)\\s*[\\/.])[\\u0621-\\u064A]+';
  var re = new RegExp('(?:^|[\\s\\/،,\\-])\\s*(?:ا|أ|الاستاذ|الأستاذ|السيد|م)\\s*[\\/.]\\s*(' + W + '(?:[ \\t]+' + W + '){0,5})', 'gm'), m;
  while ((m = re.exec(t))) add(m[1]);
  var re2 = /^\s*\d{1,2}\s*[-.)]\s*([\u0621-\u064A]+(?:[ \t]+[\u0621-\u064A]+){1,5})\s*$/gm;
  while ((m = re2.exec(t))) add(m[1]);
  return out.slice(0, 40);
}

var AR_MONTHS = [/يناير|january|jan\b/i, /فبراير|february|feb\b/i, /مارس|march|mar\b/i, /[اأإ]بريل|april|apr\b/i, /مايو|may\b/i, /يونيو|june|jun\b/i,
  /يوليو|july|jul\b/i, /[اأ]غسطس|august|aug\b/i, /سبتمبر|september|sep\b/i, /[اأ]كتوبر|october|oct\b/i, /نوفمبر|november|nov\b/i, /ديسمبر|december|dec\b/i];
/** كل التواريخ في الكلام: «29 ديسمبر 2026» أو 29/12/2026 */
function arDates_(t) {
  var out = [], re = /(\d{1,2})\s*(?:من\s*)?([\u0600-\u06FFa-z]+)\s*,?\s*(\d{4})|(\d{1,2})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{4})|(\d{4})-(\d{2})-(\d{2})/gi, m;
  while ((m = re.exec(t))) {
    var y, mo, d;
    if (m[1]) { mo = -1; AR_MONTHS.forEach(function (r, i) { if (mo < 0 && r.test(m[2])) mo = i + 1; }); if (mo < 0) continue; y = m[3]; d = m[1]; }
    else if (m[4]) { d = m[4]; mo = m[5]; y = m[6]; }
    else { y = m[7]; mo = m[8]; d = m[9]; }
    var s = y + '-' + ('0' + mo).slice(-2) + '-' + ('0' + d).slice(-2);
    if (out.indexOf(s) < 0) out.push(s);
  }
  return out.sort();
}
/** «من الساعة 9:00 صباحاً حتى الساعة 10:00 مساءً» ← 09:00 - 22:00 */
function timeRange_(t) {
  var P = '(\\d{1,2})(?::(\\d{2}))?\\s*(صباح[اًا]*|مساء[ًا]*|ظهر[اًا]*|عصر[اًا]*|بالليل|ليل[اًا]*|ص|م|am|pm)?(?=[\\s.،,]|$)';
  var m = t.match(new RegExp('(?:من\\s*)?(?:الساع[ةه]\\s*)?' + P + '\\s*(?:حت[يى]|إل[يى]|ال[يى]|لحد|لغاي[ةه]|-|–)\\s*(?:الساع[ةه]\\s*)?' + P, 'i'));
  if (!m) return '';
  function hh(h, mi, ap) {
    h = +h; ap = String(ap || '').toLowerCase();
    if (/^(مساء|ظهر|عصر|بالليل|ليل|م$|pm)/.test(ap) && h < 12) h += 12;
    if (/^(صباح|ص$|am)/.test(ap) && h === 12) h = 0;
    return h > 23 ? '' : ('0' + h).slice(-2) + ':' + (mi || '00');
  }
  var a = hh(m[1], m[2], m[3]), b = hh(m[4], m[5], m[6]);
  return a && b ? a + ' - ' + b : '';
}

function matchSector_(text, type, sectors) {
  var low = ' ' + String(text || '').toLowerCase().replace(/[_\-]+/g, ' ').replace(/ذا\s*هب|الهب|ذا\s*هاب/g, ' the hub hub ').replace(/\s+/g, ' ') + ' ';
  var best = '', score = 0;
  (sectors || []).forEach(function (s) {
    String(s.keywords || '').split(',').concat([s.name]).forEach(function (k) {
      k = String(k).toLowerCase().replace(/[_\-]+/g, ' ').replace(/\s+/g, ' ').trim();
      if (!k) return;
      var esc = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp('(^|[^a-z0-9؀-ۿ])' + esc + '(?=$|[^a-z0-9؀-ۿ])').test(low)) {
        var sc = k.length + ((type === 'retail') === (s.kind === 'تجاري') ? 50 : 0);
        if (sc > score) { score = sc; best = s.id; }
      }
    });
  });
  return best;
}

// ===== استيراد داتا قديمة (للمدير) =====
// rows: [{type,sector,unit,party,from,to,title,description,notes,people,createdAt,refNo?}]
// أي صف متسجل قبل كده (نفس النوع والتواريخ والوحدة والمحتوى) بيتشال، فالملف ممكن يترفع أكتر من مرة عادي.
function sig_(d) {
  var n = function (v) { return String(v || '').toLowerCase().replace(/[\s\-_\/\\.·:،,]/g, '').slice(0, 60); };
  return [d.type, d.from, d.to, n(d.unit), d.type === 'delegation' ? n(d.party) + '|' + n(d.title) : n(d.description)].join('|');
}

/** تصريح العمل: «نفس التصريح» = نفس النوع والوحدة والشركة ونوع الشغل (اسم المكان والقطاع مش داخلين، لأنهم ممكن يتكتبوا بأكتر من شكل).
 *  التجديد = صف جديد بفترة جديدة ← بيتسجل لوحده والقديم بيفضل (سجل التجديدات).
 *  المكرر = نفس التصريح بنفس الفترة بالظبط ← مش بيتسجل تاني. */
function isWork_(t) { return WORK_TYPES.indexOf(t) >= 0 || t === 'other'; }
function renewKey_(d) {
  var n = function (v) { return String(v || '').toLowerCase().replace(/[٠-٩]/g, function (c) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(c); }).replace(/[أإآ]/g, 'ا').replace(/[\s\-_\/\\.·:،,()]/g, '').slice(0, 80); };
  var u = String(d.unit || ''), code = u.indexOf('·') >= 0 ? u.split('·').pop() : u;
  return [d.type, n(code), n(d.party), n(d.description)].join('|');
}
function idKey_(d) { return renewKey_(d) + '|' + d.from + '|' + d.to; }
function dupGroups_() {
  var g = {};
  rows_('Docs').forEach(function (d) { if (isWork_(d.type) && d.status !== 'cancelled') (g[idKey_(d)] = g[idKey_(d)] || []).push(d); });
  return Object.keys(g).map(function (k) { return g[k]; }).filter(function (a) { return a.length > 1; });
}
/** عدّ التصاريح المكررة اللي على البرنامج (للأدمن) */
function scanDupes(token) {
  need_(session_(token), ['admin']);
  var gs = dupGroups_();
  return { groups: gs.length, extra: gs.reduce(function (n, a) { return n + a.length - 1; }, 0),
    sample: gs.slice(0, 8).map(function (a) { return { unit: a[0].unit, from: a[0].from, tos: a.map(function (d) { return d.to; }), desc: a[0].description, n: a.length }; }) };
}
/** مسح المكرر (نفس التصريح بنفس الفترة): بيفضل أول واحد اتسجل، وحركات البوابات واللقطات بتتنقل عليه. التجديدات مش بتتلمس. */
function fixDupes(token) {
  need_(session_(token), ['admin']);
  return withLock_(function () {
    var gs = dupGroups_(), drop = {}, keepOf = {};
    gs.forEach(function (a) {
      a.sort(function (x, y) { return x._row - y._row; });
      var keep = a[0];
      a.slice(1).forEach(function (d) { drop[d.id] = d; keepOf[d.id] = keep.id; });
    });
    var ids = Object.keys(drop);
    if (!ids.length) return { removed: 0 };
    var moved = 0;
    ['Moves', 'Snaps', 'Acks'].forEach(function (name) {
      rows_(name).forEach(function (m) { if (keepOf[m.docId]) { m.docId = keepOf[m.docId]; update_(name, m._row, m); moved++; } });
    });
    var sh = sheet_('Docs');
    ids.map(function (id) { return drop[id]._row; }).sort(function (a, b) { return b - a; }).forEach(function (r) { sh.deleteRow(r); });
    return { removed: ids.length, groups: gs.length, moved: moved };
  });
}

// ===== مسح كل تصاريح العمل (وحدة / مشروعات / مرافق) نهائيًا — للأدمن بس =====
// التفويضات وتصاريح المحلات وأي نوع تاني بيفضلوا زي ما هما. بيتمسح معاهم الاطّلاعات وحركات البوابات ولقطات CCTV بتاعتهم.
var WORK_TYPES = ['unit', 'project', 'facility'];
function purgeWorkPermits(token, confirmText, kind) {
  var user = session_(token);
  need_(user, ['admin']);
  var TYPES = kind === 'delegation' ? ['delegation'] : WORK_TYPES;   // تصاريح العمل أو التفويضات بس، والباقي مش بيتلمس
  var docs = rows_('Docs').filter(function (d) { return TYPES.indexOf(d.type) >= 0; });
  if (String(confirmText || '').trim() !== 'امسح') return { dry: true, count: docs.length };   // أول دوسة: العدد بس
  return withLock_(function () {
    var ids = {};
    rows_('Docs').forEach(function (d) { if (TYPES.indexOf(d.type) >= 0) ids[d.id] = 1; });
    var keepRows = function (name, col) {
      var sh = sheet_(name), last = sh.getLastRow();
      if (last < 2) return 0;
      var w = sh.getLastColumn(), h = header_(sh), k = h.indexOf(col), v = sh.getRange(2, 1, last - 1, w).getValues();
      var keep = v.filter(function (r) { return !ids[String(r[k])]; });
      var gone = v.length - keep.length;
      if (!gone) return 0;
      sh.getRange(2, 1, last - 1, w).clearContent();
      if (keep.length) sh.getRange(2, 1, keep.length, w).setValues(keep);
      if (sh.getMaxRows() > keep.length + 50) sh.deleteRows(keep.length + 51, sh.getMaxRows() - keep.length - 50);
      return gone;
    };
    // صور CCTV بتاعتهم بتروح سلة الدرايف
    var photos = 0;
    rows_('Snaps').forEach(function (x) { if (ids[x.docId] && x.fileId) { try { DriveApp.getFileById(x.fileId).setTrashed(true); photos++; } catch (e) {} } });
    var res = { count: keepRows('Docs', 'id'), acks: keepRows('Acks', 'docId'), moves: keepRows('Moves', 'docId'), snaps: keepRows('Snaps', 'docId'), photos: photos };
    return res;
  });
}

function importDocs(token, rows, source) {
  var user = session_(token);
  need_(user, ['admin']);
  if (!Array.isArray(rows) || !rows.length) throw new Error('الملف فاضي.');
  if (rows.length > 600) throw new Error('ابعت ٦٠٠ صف بالكتير في المرة.');
  return withLock_(function () {
    var secs = rows_('Sectors');
    if (rows.some(function (r) { return r.sector === 'x1'; }) && !secs.some(function (x) { return x.id === 'x1'; })) {
      append_('Sectors', { id: 'x1', name: 'أماكن عامة / غير محدد', kind: 'سكني', keywords: '' });
      secs = rows_('Sectors');
    }
    var ids = {}; secs.forEach(function (x) { ids[x.id] = 1; });
    var seen = {}, seenRef = {};
    rows_('Docs').forEach(function (d) {
      seen[sig_(d)] = 1; if (d.refNo) seenRef[d.refNo] = 1;
      if (isWork_(d.type) && d.status !== 'cancelled') seen['W|' + idKey_(d)] = 1;
    });
    var sh = sheet_('Docs'), h = header_(sh), news = [], skipped = 0, bad = 0, by = clean_(source || 'استيراد', 60);
    rows.forEach(function (r) {
      var o = { type: r.type, sector: String(r.sector || ''), unit: clean_(r.unit, 120), party: clean_(r.party, 150), from: r.from, to: r.to,
        title: clean_(r.title, 200), description: clean_(r.description, 1500), notes: clean_(r.notes, 500), refNo: clean_(r.refNo, 60) };
      if (!TYPES[o.type] || !ids[o.sector] || !isDate_(o.from) || !isDate_(o.to)) { bad++; return; }
      if (isWork_(o.type) && seen['W|' + idKey_(o)]) { skipped++; return; }   // نفس التصريح بنفس الفترة (حتى لو اسم المكان مكتوب بشكل تاني)
      var k = sig_(o);
      if (seen[k] || (o.refNo && seenRef[o.refNo])) { skipped++; return; }
      seen[k] = 1; if (o.refNo) seenRef[o.refNo] = 1;
      var at = /^\d{4}-\d{2}-\d{2}T/.test(r.createdAt || '') ? r.createdAt : o.from + 'T07:00:00.000Z';
      o.id = Utilities.getUuid().slice(0, 8); o.createdAt = at; o.updatedAt = at;
      o.createdBy = user.username; o.createdByName = 'استيراد · ' + by; o.status = 'active';
      o.people = JSON.stringify(cleanList_(r.people, ['name', 'nid', 'phone', 'role'], 40));
      o.vehicles = '[]';
      news.push(o);
      if (isWork_(o.type)) seen['W|' + idKey_(o)] = 1;
    });
    var out = news.map(function (o) { return h.map(function (k2) { return out_(o[k2]); }); });
    if (out.length) sh.getRange(sh.getLastRow() + 1, 1, out.length, h.length).setValues(out);
    return { added: out.length, skipped: skipped, bad: bad };
  });
}

// ===== الحسابات والقطاعات (للمدير) =====
function listUsers(token) {
  need_(session_(token), ['admin']);
  return rows_('Users').filter(function (u) { return !isDefault_(u); }).map(function (u) { var o = userObj_(u); o.active = u.active === 'yes'; return o; });
}

function saveUser(token, d) {
  var me = session_(token);
  need_(me, ['admin']);
  d = d || {};
  var username = clean_(d.username, 40).toLowerCase();
  if (!/^[a-z0-9_\-]{3,40}$/.test(username)) throw new Error('اسم المستخدم إنجليزي وأرقام بس (٣ حروف على الأقل).');
  if (!ROLES[d.role]) throw new Error('اختار الصلاحية.');
  if (!clean_(d.name)) throw new Error('اكتب الاسم.');
  var gate = '';
  if (d.role === 'main_gate') { gate = String(d.gate || ''); if (MAIN_GATES.indexOf(gate) < 0) throw new Error('اختار البوابة الخارجية.'); }
  if (d.role === 'sector_gate') { gate = String(d.gate || ''); if (!sectorOfGate_(gate)) throw new Error('اختار بوابة القطاع.'); d.sectors = [sectorOfGate_(gate)]; }
  var sectors = scoped_(d.role) ? (d.sectors || []).map(String).filter(String) : ['*'];
  if (scoped_(d.role) && !sectors.length) throw new Error('اختار قطاع واحد على الأقل.');
  return withLock_(function () {
    var u = rows_('Users').filter(function (x) { return x.username === username; })[0];
    if (d.isNew && u) throw new Error('اسم المستخدم ده موجود.');
    if (!u) {
      if (String(d.password || '').length < 6) throw new Error('الباسورد ٦ حروف على الأقل.');
      u = { username: username, createdAt: now_() };
    }
    if (u.role === 'admin' && (d.role !== 'admin' || d.active === false)) {
      if (u.username === me.username) throw new Error('مينفعش توقف حسابك أو تشيل صلاحية المدير من نفسك.');
      if (realAdmins_().filter(function (x) { return x.username !== u.username; }).length === 0) throw new Error('لازم يفضل مدير واحد على الأقل.');
    }
    u.name = clean_(d.name, 80); u.role = d.role; u.sectors = sectors.join(','); u.gate = gate;
    u.active = d.active === false ? 'no' : 'yes';
    if (d.password && String(d.password).length < 6) throw new Error('الباسورد ٦ حروف على الأقل.');
    if (d.password) { u.salt = Utilities.getUuid().slice(0, 8); u.hash = hash_(String(d.password), u.salt); }
    if (u._row) update_('Users', u._row, u); else append_('Users', u);
    return true;
  });
}

function saveSector(token, d) {
  need_(session_(token), ['admin']);
  d = d || {};
  if (!clean_(d.name)) throw new Error('اكتب اسم القطاع.');
  return withLock_(function () {
    var list = rows_('Sectors'), s = d.id ? list.filter(function (x) { return x.id === d.id; })[0] : null;
    if (!s) s = { id: 's' + Utilities.getUuid().slice(0, 5) };
    s.name = clean_(d.name, 80); s.kind = ['تجاري', 'عام'].indexOf(d.kind) >= 0 ? d.kind : 'سكني'; s.keywords = clean_(d.keywords, 300);
    // البوابات المسموحة للعمالة في القطاع ده (خارجية + داخلية)
    var allowed = MAIN_GATES.concat(gateMap_()[s.id] || []);
    s.gates = (Array.isArray(d.gates) ? d.gates : []).filter(function (g) { return allowed.indexOf(g) >= 0; }).join(', ');
    if (s._row) update_('Sectors', s._row, s); else append_('Sectors', s);
    _secGates = null; _gateMap = null;
    return config_();
  });
}

// ===== كشف الوحدات: كل وحدة تابعة لأنهي قطاع (لتصحيح القطاعات وللاختيار التلقائي) =====
function unitKey_(s) { return String(s || '').toUpperCase().replace(/[\s_]+/g, ''); }
/** المفاتيح اللي ممكن الوحدة تتكتب بيها: الكود كامل، أو آخر ٢/٣/٤ أجزاء منه (زي 13CM-G-4). */
function unitKeysOf_(code) {
  var body = String(code || '').replace(/^Marassi\s+/i, '').trim(), parts = body.replace(/\s+/g, '-').split('-').filter(String), out = [unitKey_(body)];
  [2, 3, 4].forEach(function (n) { if (parts.length >= n) out.push(unitKey_(parts.slice(-n).join('-'))); });
  return out;
}
var _unitIdx = null, _villaIdx = null;
function unitIndex_() {
  if (_unitIdx) return _unitIdx;
  var idx = {}, vil = {};
  rows_('Units').forEach(function (u) {
    unitKeysOf_(u.code).forEach(function (k) { var a = idx[k] = idx[k] || []; if (a.indexOf(u.sector) < 0) a.push(u.sector); });
    // الفيلات والتاون هاوس (زي Verona P1 TH-TH-35): الرقم لوحده ← القطاعات اللي فيها الرقم ده
    var m = unitKey_(u.code).match(/-([A-Z]+)-0*(\d+)$/);
    if (m) { var b = vil[m[2]] = vil[m[2]] || []; if (b.indexOf(u.sector) < 0) b.push(u.sector); }
  });
  _villaIdx = vil;
  return (_unitIdx = idx);
}
/** الشقق بتتكتب مختصرة كتير: H8-101 / 14F-G02 / 1GM-301 = عمارة-دور-شقة (H8-1-1 / 14F-G-2 / 1GM-3-1 في الكشف). */
function compactKey_(k) {
  var m = k.match(/^(.*-)([G\d])0*(\d+)$/);
  if (!m || !/-(G\d{1,2}|\d{3})$/.test(k)) return '';   // G4 / G02 / 101
  return m[1] + m[2] + '-' + m[3];
}
/** القطاعات اللي الوحدة دي ممكن تكون فيها حسب الكشف. الأرقام لوحدها (زي 436) مش بتتعرف هنا، لأنها بتتكرر في قطاعات كتير. */
function unitSectors_(unit) {
  var u = String(unit || '').split('·').pop();
  var k = unitKey_(u);
  if (!k || k.indexOf('-') < 0 || !/[A-Z]/.test(k)) return [];
  var idx = unitIndex_(), c = idx[k];
  if (!c) { var ck = compactKey_(k); if (ck) c = idx[ck]; }
  return c || [];
}
/** وحدة رقم بس (فيلا/تاون هاوس): لو الرقم مش موجود في قطاعها الحالي، وموجود في قطاع واحد بس في الكشف ← ده الأغلب قطاعها. */
function villaGuess_(unit, sector) {
  var k = unitKey_(String(unit || '').split('·').pop());
  if (!/^\d+$/.test(k)) return '';
  unitIndex_();
  var c = _villaIdx[String(Number(k))] || [];
  return c.length === 1 && c[0] !== String(sector) ? c[0] : '';
}

/** المدير بيرفع كشف الوحدات: rows = [[code, sectorId], ...]. first = أول دفعة (بتمسح الكشف القديم). */
function saveUnits(token, rows, first) {
  need_(session_(token), ['admin']);
  var ids = {}; rows_('Sectors').forEach(function (s) { ids[s.id] = 1; });
  rows = (Array.isArray(rows) ? rows : []).map(function (r) { return [clean_(r && r[0], 120), String(r && r[1] || '')]; })
    .filter(function (r) { return r[0] && ids[r[1]]; });
  return withLock_(function () {
    var sh = sheet_('Units');
    if (first && sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).clearContent();
    if (rows.length) sh.getRange(sh.getLastRow() + 1, 1, rows.length, 2).setValues(rows.map(function (r) { return [out_(r[0]), out_(r[1])]; }));
    return { saved: rows.length, total: sh.getLastRow() - 1 };
  });
}
function unitsInfo(token) {
  need_(session_(token), ['admin']);
  var count = {}; rows_('Units').forEach(function (u) { count[u.sector] = (count[u.sector] || 0) + 1; });
  return { total: Object.keys(count).reduce(function (n, k) { return n + count[k]; }, 0), bySector: count };
}
/** بلاغات الكول سنتر: الوحدة المكتوبة في الرسالة ← أقرب وحدة في كشف الوحدات جوه القطاع ده.
 *  بيرجع { exact, list: [أكواد مقترحة] }. القطاع معروف الأول، فالبحث بيبقى جوه وحداته بس. */
function matchUnit(token, sector, text) {
  var user = session_(token);
  need_(user, REPORT_MAKERS);
  var n = function (v) { return String(v || '').toUpperCase().replace(/^\s*MARASSI\s+/, '').replace(/[^A-Z0-9]/g, ''); };
  var want = n(text);
  if (!want) return { exact: '', list: [] };
  var all = crows_('Units');
  var units = all.filter(function (u) { return String(u.sector) === String(sector); }).map(function (u) { return u.code; });
  var exact = units.filter(function (c) { return n(c) === want; })[0];
  if (exact) return { exact: exact, list: [] };
  var elsewhere = all.filter(function (u) { return n(u.code) === want; })[0];   // موجودة في الكشف بس تحت قطاع تاني
  if (elsewhere) return { exact: '', list: [], otherSector: String(elsewhere.sector), otherCode: elsewhere.code };
  if (!units.length) return { exact: '', list: [], noUnits: true };
  var dist = function (a, b) {   // Levenshtein صغير
    var m = a.length, k = b.length, d = []; for (var i = 0; i <= m; i++) { d[i] = [i]; } for (var j = 0; j <= k; j++) d[0][j] = j;
    for (i = 1; i <= m; i++) for (j = 1; j <= k; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[m][k];
  };
  var tailNum = (want.match(/\d+$/) || [''])[0];
  var scored = units.map(function (c) {
    var nc = n(c), sc;
    if (nc.slice(-want.length) === want) sc = 0;                       // الرسالة فيها آخر جزء من الكود بس
    else if (want.slice(-nc.length) === nc) sc = 0.5;
    else { var tail = nc.slice(-want.length); sc = 0.5 + dist(tail, want); }
    if (tailNum && (nc.match(/\d+$/) || [''])[0] !== tailNum) sc += 1;   // رقم الوحدة الأخير مختلف: أبعد شوية
    return [sc, c];
  }).filter(function (x) { return x[0] <= 3; }).sort(function (a, b) { return a[0] - b[0]; });
  return { exact: scored.length && scored[0][0] === 0 && (scored.length === 1 || scored[1][0] > 0) ? scored[0][1] : '', list: scored.slice(0, 5).map(function (x) { return x[1]; }) };
}

/** للفورم: الوحدة دي تبع أنهي قطاع؟ */
function unitSector(token, unit) {
  var user = session_(token);
  need_(user, ['admin', 'entry', 'emaar']);
  return unitSectors_(unit);
}
/** التصاريح اللي قطاعها مش زي قطاع وحدتها في الكشف (والوحدة معروفة لقطاع واحد بس). */
function scanSectorFix(token) {
  need_(session_(token), ['admin']);
  var out = [];
  rows_('Docs').forEach(function (d) {
    if (d.status === 'cancelled' || !d.unit) return;
    var c = unitSectors_(d.unit), g;
    if (c.length === 1 && c[0] !== String(d.sector)) out.push({ id: d.id, type: d.type, unit: d.unit, party: d.party, from: d.from, to: d.to, sector: d.sector, toSector: c[0] });
    else if (!c.length && (g = villaGuess_(d.unit, d.sector))) out.push({ id: d.id, type: d.type, unit: d.unit, party: d.party, from: d.from, to: d.to, sector: d.sector, toSector: g, weak: true });
  });
  return out;
}
function applySectorFix(token, ids) {
  need_(session_(token), ['admin']);
  var want = {}; (ids || []).forEach(function (i) { want[i] = 1; });
  return withLock_(function () {
    var sh = sheet_('Docs'), last = sh.getLastRow();
    if (last < 2) return { moved: 0 };
    var h = header_(sh), iId = h.indexOf('id'), iS = h.indexOf('sector'), iU = h.indexOf('unit'), iG = h.indexOf('gates');
    var v = sh.getRange(2, 1, last - 1, h.length).getValues(), n = 0;
    v.forEach(function (r) {
      var id = cell_(r[iId]); if (!want[id]) return;
      var unit = cell_(r[iU]), sec = cell_(r[iS]);
      var c = unitSectors_(unit), to = c.length === 1 ? c[0] : (!c.length ? villaGuess_(unit, sec) : '');
      if (!to || to === sec) return;
      r[iS] = to; r[iU] = unit.split('·').pop().trim(); r[iG] = '';   // بوابات القطاع الجديد بتتطبق لوحدها
      n++;
    });
    if (n) {   // ٣ كتابات بس مهما كان العدد
      [iS, iU, iG].forEach(function (i) { sh.getRange(2, i + 1, v.length, 1).setValues(v.map(function (r) { return [out_(cell_(r[i]))]; })); });   // out_: الأرقام ماتتحولش تواريخ
    }
    return { moved: n };
  });
}

// ===== مسح حساب / قطاع (للمدير) =====
function deleteUser(token, username) {
  var me = session_(token);
  need_(me, ['admin']);
  username = clean_(username, 40).toLowerCase();
  if (username === me.username) throw new Error('مينفعش تمسح حسابك وانت داخل بيه.');
  return withLock_(function () {
    var u = rows_('Users').filter(function (x) { return x.username === username; })[0];
    if (!u) throw new Error('الحساب مش موجود.');
    if (u.role === 'admin' && u.active === 'yes' && realAdmins_().filter(function (x) { return x.username !== username; }).length === 0) throw new Error('لازم يفضل مدير واحد على الأقل.');
    sheet_('Users').deleteRow(u._row);
    return true;
  });
}
/** مسح قطاع: لو عليه تصاريح أو حسابات بيترفض وبيقول العدد (انقلهم الأول أو سيبه). */
function deleteSector(token, id) {
  need_(session_(token), ['admin']);
  id = String(id || '');
  return withLock_(function () {
    var s = rows_('Sectors').filter(function (x) { return x.id === id; })[0];
    if (!s) throw new Error('القطاع مش موجود.');
    var nDocs = rows_('Docs').filter(function (d) { return String(d.sector) === id; }).length;
    var nUsers = rows_('Users').filter(function (u) { return String(u.sectors || '').split(',').map(function (x) { return x.trim(); }).indexOf(id) >= 0; }).map(function (u) { return u.name; });
    if (nDocs || nUsers.length) throw new Error('القطاع ده عليه ' + (nDocs ? nDocs + ' تصريح/تفويض' : '') + (nDocs && nUsers.length ? ' و' : '') +
      (nUsers.length ? 'حسابات: ' + nUsers.join('، ') : '') + '. انقلهم لقطاع تاني الأول، وبعدين امسحه.');
    sheet_('Sectors').deleteRow(s._row);
    _secGates = null; _gateMap = null;
    return config_();
  });
}
