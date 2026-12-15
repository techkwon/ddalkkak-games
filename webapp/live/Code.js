/**
 * 딸깍 게임 도장 — 「딸깍 게임리스크」 시트를 읽어 검색·추천 웹앱으로 보여 준다.
 *
 * 공개(익명) 함수는 getData() 하나뿐이며 읽기만 한다.
 * 추천 태그 탭 만들기와 미리보기 그림 만들기는 주인만 실행하는 setupAll()에서 한다
 * (편집기에서 한 번 실행 + 하루 한 번 자동 실행).
 */
const GAME_TABS = ['초급', '중급', '고급'];
const TAG_TAB = '추천태그';
const PROP_PREFIX = 'pv:';
const PROP_FOLDER = 'previewFolderId';
const CACHE_KEY = 'arcade_v3';
const CACHE_SEC = 600;

function setting_(key) {
  const value = PropertiesService.getScriptProperties().getProperty(key);
  if (!value) throw new Error('스크립트 속성 ' + key + ' 값을 설정해 주세요.');
  return value;
}

function doGet() {
  return HtmlService.createHtmlOutputFromFile('index')
    .setTitle('딸깍 게임 도장')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setFaviconUrl('https://techkwon.github.io/ddalkkak-games/assets/techkwon.png');
}

/** 공유 링크 끝 id */
function shareId_(url) {
  const m = String(url || '').trim().match(/^(?:https:\/\/)?gemini\.google\.com\/share\/([a-f0-9]{12}|[a-f0-9]{32})\/?(?:[?#].*)?$/i);
  return m ? m[1].toLowerCase() : '';
}

/** 게임 탭의 B~E열(프롬프트·링크·장르·설명)만 읽는다. */
function readGames_(ss) {
  const games = [];
  GAME_TABS.forEach(function (tab) {
    const sh = ss.getSheetByName(tab);
    if (!sh) return;
    const last = sh.getLastRow();
    if (last < 2) return;
    sh.getRange(2, 2, last - 1, 4).getValues().forEach(function (r, i) {
      const share = String(r[1] || '').trim();
      const id = shareId_(share);
      if (!id) return;
      games.push({
        id: id, tier: tab, row: i + 2,
        prompt: String(r[0] || '').trim(),
        share: 'https://gemini.google.com/share/' + id,
        genre: String(r[2] || '').trim(),
        desc: String(r[3] || '').trim(),
      });
    });
  });
  return games;
}

function parseTagRows_(rows) {
  const map = {};
  rows.forEach(function (r) {
    const key = String(r[0] || '').trim().toLowerCase();
    if (!/^[0-9a-f]{8}$/.test(key)) return;
    map[key] = {
      title: String(r[1] || '').trim(),
      levels: String(r[2] || '').split(/[,·\s]+/).filter(String),
      subjects: String(r[3] || '').split(/[;,]+/).map(function (s) { return s.trim(); }).filter(String),
      idea: String(r[4] || '').trim(),
    };
  });
  return map;
}

function defaultTagRows_() {
  return DEFAULT_TAGS.trim().split('\n').map(function (l) { return l.split('\t'); });
}

/** 숨김 탭 「추천태그」를 읽기만 한다. 없으면 기본값을 쓴다. */
function readTags_(ss) {
  const sh = ss.getSheetByName(TAG_TAB);
  const defaults = parseTagRows_(defaultTagRows_());
  // 숫자로 자동 변환된 공유 ID는 기본 태그로 복원한다. 직접 편집한 값은 우선한다.
  if (sh && sh.getLastRow() > 1) return Object.assign(defaults, parseTagRows_(sh.getDataRange().getValues()));
  return defaults;
}

function gameTitle_(g, tag) {
  if (tag && tag.title) return tag.title;
  if (SCREEN_TITLES[g.id]) return SCREEN_TITLES[g.id];
  // 프롬프트 본문 속 버튼 문구와 섞이지 않도록 도입부에서만 찾는다.
  const first = g.prompt.slice(0, 210);
  const name = first.match(/[「『‘“'"]([^「」『』‘’“”'"\n]{2,40})[」』’”'"]/);
  if (name) return name[1].trim();
  if (g.prompt && g.prompt.length <= 32) return g.prompt;
  return g.genre.split('·').pop().trim() || g.tier + ' 게임 ' + (g.row - 1);
}

/** 태그가 없는 게임은 사용자가 교과 도구를 열었을 때만 참고할 분류를 제공한다. */
function guessTag_(g) {
  const t = g.genre + ' ' + g.desc;
  const subj = [];
  if (/퍼즐|논리|숫자|수학|계산|퀴즈/.test(t)) subj.push('수학');
  if (/물리|과학|생태|중력|회로|시뮬/.test(t)) subj.push('과학');
  if (/코딩|알고리즘|경로/.test(t)) subj.push('정보');
  if (/타자|영어|단어/.test(t)) subj.push('영어');
  if (/경영|가게|경제/.test(t)) subj.push('사회');
  if (/스포츠|체육/.test(t)) subj.push('체육');
  if (/음악|리듬/.test(t)) subj.push('음악');
  if (!subj.length) subj.push('창체');
  return { levels: [], subjects: subj, idea: '' };
}

function previewMap_() {
  const props = PropertiesService.getScriptProperties().getProperties();
  const map = {};
  Object.keys(props).forEach(function (k) {
    if (k.indexOf(PROP_PREFIX) === 0) map[k.slice(PROP_PREFIX.length)] = props[k];
  });
  return map;
}

function buildCatalog_() {
  const ss = SpreadsheetApp.openById(setting_('sheetId'));
  const tags = readTags_(ss);
  const pv = previewMap_();
  const games = readGames_(ss).map(function (g) {
    const known = tags[g.id.slice(0, 8)];
    const tag = known || guessTag_(g);
    return {
      id: g.id, tier: g.tier,
      title: gameTitle_(g, known),
      prompt: g.prompt, share: g.share, genre: g.genre, desc: g.desc,
      levels: tag.levels, subjects: tag.subjects, idea: tag.idea,
      img: pv[g.id] || '',
    };
  });
  return { games: games, updated: new Date().toISOString() };
}

/** 한글은 UTF-8에서 3바이트가 될 수 있다. 서로게이트 쌍도 자르지 않는다. */
function cachePut_(key, str) {
  const cache = CacheService.getScriptCache();
  const parts = [];
  for (let start = 0; start < str.length;) {
    let end = Math.min(start + 30000, str.length);
    if (/[\uD800-\uDBFF]/.test(str.charAt(end - 1)) && end < str.length) end--;
    parts.push(str.slice(start, end));
    start = end;
  }
  const obj = {};
  parts.forEach(function (p, i) { obj[key + ':' + i] = p; });
  obj[key + ':n'] = String(parts.length);
  cache.putAll(obj, CACHE_SEC);
}

function cacheGet_(key) {
  const cache = CacheService.getScriptCache();
  const n = Number(cache.get(key + ':n') || 0);
  if (!n) return null;
  const keys = [];
  for (let i = 0; i < n; i++) keys.push(key + ':' + i);
  const got = cache.getAll(keys);
  let s = '';
  for (let i = 0; i < n; i++) {
    if (got[key + ':' + i] == null) return null;
    s += got[key + ':' + i];
  }
  return s;
}

/** 공개 함수: 게임 목록(읽기 전용, 10분 캐시) */
function getData() {
  try {
    const hit = cacheGet_(CACHE_KEY);
    if (hit) return JSON.parse(hit);
  } catch (e) { /* 만료 또는 일부만 남은 캐시는 시트에서 복구 */ }
  const data = buildCatalog_();
  try { cachePut_(CACHE_KEY, JSON.stringify(data)); } catch (e) { /* 캐시 실패는 무시 */ }
  return data;
}

// ---------------- 주인 전용 ----------------

function requireOwner_() {
  const me = Session.getEffectiveUser().getEmail();
  const who = Session.getActiveUser().getEmail();
  if (!me || who !== me) throw new Error('주인만 실행할 수 있어요.');
}

/** 비공개 전용 폴더(파일만 하나씩 링크 공개) */
function previewFolder_() {
  const id = setting_(PROP_FOLDER);
  const folder = DriveApp.getFolderById(id);
  if (folder.isTrashed()) throw new Error('프로젝트의 미리보기 폴더를 복원해 주세요.');
  return folder;
}

/** 숨김 탭 「추천태그」가 없거나 비었으면 기본값으로 채운다. */
function ensureTagTab_(ss) {
  let sh = ss.getSheetByName(TAG_TAB);
  if (sh && sh.getLastRow() > 1) return 'kept';
  const rows = defaultTagRows_();
  if (rows.length < 2 || rows[0][0] !== 'id') throw new Error('기본 태그가 이상해요.');
  if (!sh) sh = ss.insertSheet(TAG_TAB);
  sh.clear();
  sh.getRange(1, 1, rows.length, 5).setValues(rows);
  sh.setFrozenRows(1);
  sh.hideSheet();
  return 'created';
}

function fetchImage_(cellImage, id) {
  const url = cellImage.getContentUrl();
  let res = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true });
  if (res.getResponseCode() !== 200) {
    res = UrlFetchApp.fetch(url, { muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } });
  }
  const code = res.getResponseCode();
  const type = String(res.getHeaders()['Content-Type'] || res.getHeaders()['content-type'] || '');
  if (code !== 200 || !/^image\//.test(type)) {
    console.warn('preview fetch failed', id, code, type);
    return null;
  }
  const ext = /png/.test(type) ? 'png' : /webp/.test(type) ? 'webp' : /gif/.test(type) ? 'gif' : 'jpg';
  return res.getBlob().setName('preview_' + id + '.' + ext);
}

/**
 * 주인 전용: 추천 태그 탭 준비 + 미리보기 그림 만들기 + 하루 한 번 자동 실행 등록.
 * 편집기에서 ▶ 실행(처음엔 권한 허용). 시간이 모자라면 남은 것은 다음 실행에서 이어서 한다.
 */
function setupAll() {
  requireOwner_();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return '다른 미리보기 작업이 진행 중입니다.';
  try {
    return updatePreviews_();
  } finally {
    lock.releaseLock();
  }
}

function updatePreviews_() {
  const started = Date.now();
  const ss = SpreadsheetApp.openById(setting_('sheetId'));
  const tagState = ensureTagTab_(ss);
  const props = PropertiesService.getScriptProperties();
  const folder = previewFolder_();
  let made = 0, skipped = 0, failed = 0, left = 0;
  const existing = previewMap_();
  GAME_TABS.forEach(function (tab) {
    const sh = ss.getSheetByName(tab);
    if (!sh || sh.getLastRow() < 2) return;
    const n = sh.getLastRow() - 1;
    const links = sh.getRange(2, 3, n, 1).getValues();
    links.forEach(function (r, i) {
      const id = shareId_(r[0]);
      if (!id) return;
      if (existing[id]) { skipped++; return; }
      if (Date.now() - started > 4.5 * 60 * 1000) { left++; return; }
      try {
        const img = sh.getRange(i + 2, 1).getValue();
        if (!img || img.valueType !== SpreadsheetApp.ValueType.IMAGE || typeof img.getContentUrl !== 'function') { failed++; return; }
        const blob = fetchImage_(img, id);
        if (!blob) { failed++; return; }
        // 같은 이름 파일이 이미 있으면(이전 실행이 중간에 끊긴 경우) 그것을 쓴다
        const old = folder.getFilesByName(blob.getName());
        const file = old.hasNext() ? old.next() : folder.createFile(blob);
        file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
        props.setProperty(PROP_PREFIX + id, file.getId());
        existing[id] = file.getId();
        made++;
      } catch (e) {
        failed++;
        console.warn('미리보기 처리 실패', tab, i + 2);
      }
    });
  });
  // 시트 필터링이나 탭 변경으로 일시적으로 빠진 이미지도 보관한다.
  ensureDailyTrigger_();
  CacheService.getScriptCache().remove(CACHE_KEY + ':n');
  const msg = '태그 탭: ' + tagState + ' / 미리보기 새로 ' + made + ', 이미 있음 ' + skipped + ', 실패 ' + failed + ', 다음에 이어서 ' + left;
  console.log(msg);
  return msg;
}

function ensureDailyTrigger_() {
  const has = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'setupAll'; });
  if (!has) ScriptApp.newTrigger('setupAll').timeBased().everyDays(1).atHour(6).create();
}
