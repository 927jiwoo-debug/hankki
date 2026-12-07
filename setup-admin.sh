#!/bin/bash
# 한끼노트 관리자 기능 설치 스크립트
#  - 회원 정지, 레시피 등록·수정, 커뮤니티(요리 인증 글·리뷰) 관리
#  - 사용법: ~/hankki 폴더에서  bash setup-admin.sh
#  - 관리자 비밀번호를 바꾸려면: ADMIN_PW='새비밀번호' bash setup-admin.sh
cd "$(dirname "$0")" || exit 1
if [ ! -f app.js ] || [ ! -f authCheck.js ] || [ ! -d routes ]; then
  echo "hankki 프로젝트 폴더(app.js 가 있는 곳)에서 실행하세요."; exit 1
fi

ADMIN_ID="admin@admin.com"
ADMIN_PW="${ADMIN_PW:-qwer1234}"
DBN=$(grep '^MYSQL_DATABASE=' .env 2>/dev/null | head -1 | cut -d= -f2- | tr -d "\r\"'")
DBN="${DBN:-hankki}"
STAMP=$(date +%Y%m%d%H%M%S)

echo "[1/6] 관리자 비밀번호 해시 만들기"
HASH=$(ADMIN_PW="$ADMIN_PW" node -e "let b;try{b=require('bcrypt')}catch(e){b=require('bcryptjs')};b.hash(process.env.ADMIN_PW,10).then(h=>console.log(h))" 2>/dev/null)
case "$HASH" in '$2'*) ;; *) echo "bcrypt 모듈을 찾지 못했어요. 먼저 npm install 을 실행했는지 확인하세요."; exit 1;; esac

echo "[2/6] DB 컬럼 추가 (Customers.role, Customers.status)"
has_col() { sudo mysql -N -e "SELECT COUNT(*) FROM information_schema.columns WHERE table_schema='$DBN' AND table_name='Customers' AND column_name='$1'"; }
if [ "$(has_col role)" = "0" ]; then
  sudo mysql "$DBN" -e "ALTER TABLE Customers ADD COLUMN role VARCHAR(10) NOT NULL DEFAULT 'user'" || { echo "role 컬럼 추가 실패"; exit 1; }
fi
if [ "$(has_col status)" = "0" ]; then
  sudo mysql "$DBN" -e "ALTER TABLE Customers ADD COLUMN status CHAR(1) NOT NULL DEFAULT 'A'" || { echo "status 컬럼 추가 실패"; exit 1; }
fi

echo "[3/6] 관리자 계정 만들기 ($ADMIN_ID)"
sudo mysql "$DBN" <<SQL || { echo "관리자 계정 생성 실패"; exit 1; }
INSERT INTO Customers (cust_id, passwd, cust_name, provider, a_term, a_privacy, a_marketing, role, status)
VALUES ('$ADMIN_ID', '$HASH', '관리자', 'local', 'Y', 'Y', 'N', 'admin', 'A')
ON DUPLICATE KEY UPDATE passwd = VALUES(passwd), role = 'admin', status = 'A';
SQL

echo "[4/6] 파일 백업 후 새 파일 쓰기"
cp authCheck.js "authCheck.js.$STAMP.bak"
cp app.js "app.js.$STAMP.bak"
mkdir -p routes public
cat > authCheck.js <<'EOF_AUTHCHECK'
// 세션 기반 인증 확인 (수업 authCheck.js와 동일한 인터페이스) + 정지 계정·관리자 검사
const db = require('./db');

async function loadUser(req) {
  const id = String(req.session.nickname || '').split('/')[0];
  const [[u]] = await db.query('SELECT role, status FROM Customers WHERE cust_id = ?', [id]);
  return u || null;
}

module.exports = {
  isOwner(request) {
    return !!request.session.is_logined;
  },
  statusUI(request) {
    if (this.isOwner(request)) {
      return request.session.nickname + '님 환영합니다 | <a href="/auth/logout">로그아웃</a>';
    }
    return '로그인후 사용 가능합니다';
  },
  // 로그인한 사용자의 ID (세션 nickname = "id/이름/")
  userId(request) {
    return String(request.session.nickname || '').split('/')[0];
  },
  // API 보호용 미들웨어 (정지된 계정은 차단)
  async require(req, res, next) {
    if (!(req.session && req.session.is_logined)) return res.status(401).json({ message: '로그인이 필요합니다' });
    let u = null;
    try { u = await loadUser(req); } catch (e) { console.error('authCheck', e.message); }
    if (u && u.status === 'S') return res.status(403).json({ message: '정지된 계정입니다. 관리자에게 문의하세요.' });
    next();
  },
  // 관리자 전용 미들웨어 (권한은 매번 DB에서 확인)
  async requireAdmin(req, res, next) {
    if (!(req.session && req.session.is_logined)) return res.status(401).json({ message: '로그인이 필요합니다' });
    let u = null;
    try { u = await loadUser(req); } catch (e) {
      console.error('authCheck admin', e.message);
      return res.status(500).json({ message: '권한을 확인하지 못했어요' });
    }
    if (!u || u.role !== 'admin') return res.status(403).json({ message: '관리자 권한이 없습니다' });
    next();
  }
};
EOF_AUTHCHECK
cat > routes/admin.js <<'EOF_ADMINJS'
// 관리자 기능: 회원 정지, 레시피 등록·수정, 커뮤니티(요리 인증·리뷰) 관리
// 모든 주소는 관리자만 호출할 수 있다 (권한은 서버에서 검사)
const router = require('express').Router();
const db = require('../db');
const authCheck = require('../authCheck');

router.use(authCheck.requireAdmin);

const str = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
const toList = (v, maxItems, maxLen) =>
  [...new Set((Array.isArray(v) ? v : String(v || '').split(',')).map(s => str(s, maxLen)).filter(Boolean))].slice(0, maxItems);
const wrap = fn => (req, res) => fn(req, res).catch(e => {
  console.error('admin', e.message);
  res.status(500).json({ message: '처리 중 오류가 발생했어요' });
});
const bad = (res, message) => res.status(400).json({ message });

router.get('/summary', wrap(async (req, res) => {
  const [[r]] = await db.query(
    `SELECT (SELECT COUNT(*) FROM Customers) users,
            (SELECT COUNT(*) FROM Customers WHERE status = 'S') suspended,
            (SELECT COUNT(*) FROM Recipes) recipes,
            (SELECT COUNT(*) FROM Reviews) reviews,
            (SELECT COUNT(*) FROM Cook_logs) logs`);
  res.json(r);
}));

// ---------- 회원 ----------
router.get('/users', wrap(async (req, res) => {
  const [rows] = await db.query(
    `SELECT cust_id, cust_name, provider, role, status, DATE_FORMAT(created_at, '%Y-%m-%d %H:%i') created
       FROM Customers ORDER BY created_at DESC LIMIT 500`);
  res.json(rows);
}));

router.post('/users/status', wrap(async (req, res) => {
  const id = str(req.body.id, 100);
  const status = req.body.status === 'S' ? 'S' : 'A';
  if (id === authCheck.userId(req)) return bad(res, '본인 계정은 정지할 수 없어요');
  const [[u]] = await db.query('SELECT role FROM Customers WHERE cust_id = ?', [id]);
  if (!u) return res.status(404).json({ message: '회원을 찾지 못했어요' });
  if (u.role === 'admin') return bad(res, '관리자 계정은 정지할 수 없어요');
  await db.query('UPDATE Customers SET status = ? WHERE cust_id = ?', [status, id]);
  res.json({ success: true });
}));

// ---------- 레시피 ----------
router.get('/recipes', wrap(async (req, res) => {
  const [rows] = await db.query('SELECT recipe_id, title, emoji, category, cook_min, level, diet_tags FROM Recipes ORDER BY recipe_id DESC');
  res.json(rows);
}));

router.get('/recipes/:id', wrap(async (req, res) => {
  const id = +req.params.id;
  const [[r]] = await db.query('SELECT recipe_id, title, emoji, category, cook_min, level, diet_tags, intro FROM Recipes WHERE recipe_id = ?', [id]);
  if (!r) return res.status(404).json({ message: '레시피를 찾지 못했어요' });
  const [ings] = await db.query('SELECT ing_name FROM Recipe_ings WHERE recipe_id = ? ORDER BY ing_name', [id]);
  const [als] = await db.query('SELECT allergen FROM Recipe_allergens WHERE recipe_id = ? ORDER BY allergen', [id]);
  const [steps] = await db.query('SELECT step_no, content, timer_sec FROM Recipe_steps WHERE recipe_id = ? ORDER BY step_no', [id]);
  res.json({ ...r, ings: ings.map(x => x.ing_name), allergens: als.map(x => x.allergen), steps });
}));

function readRecipe(b) {
  const r = {
    title: str(b.title, 100), emoji: str(b.emoji, 4) || '🍽', category: str(b.category, 20),
    cook_min: Math.round(+b.cook_min), level: str(b.level, 10) || '쉬움',
    diet_tags: toList(b.diet_tags, 5, 10).join(','), intro: str(b.intro, 2000),
    ings: toList(b.ings, 40, 30), allergens: toList(b.allergens, 20, 20),
    steps: (Array.isArray(b.steps) ? b.steps : []).slice(0, 30)
      .map(s => ({ content: str(s && s.content, 300), timer_sec: Math.max(0, Math.min(7200, Math.round(+(s && s.timer_sec) || 0))) }))
      .filter(s => s.content)
  };
  if (!r.title) return { error: '제목을 입력해 주세요' };
  if (!r.category) return { error: '분류를 입력해 주세요' };
  if (!(r.cook_min >= 1 && r.cook_min <= 600)) return { error: '조리 시간은 1~600분으로 입력해 주세요' };
  if (!r.ings.length) return { error: '재료를 한 개 이상 입력해 주세요' };
  if (!r.steps.length) return { error: '조리 단계를 한 개 이상 입력해 주세요' };
  return { r };
}

async function saveRecipe(id, r) {
  const c = await db.getConnection();
  try {
    await c.beginTransaction();
    if (id) {
      const [[ex]] = await c.query('SELECT recipe_id FROM Recipes WHERE recipe_id = ?', [id]);
      if (!ex) { const e = new Error('not found'); e.notFound = true; throw e; }
      await c.query('UPDATE Recipes SET title=?, emoji=?, category=?, cook_min=?, level=?, diet_tags=?, intro=? WHERE recipe_id=?',
        [r.title, r.emoji, r.category, r.cook_min, r.level, r.diet_tags, r.intro, id]);
    } else {
      const [ins] = await c.query('INSERT INTO Recipes (title, emoji, category, cook_min, level, diet_tags, intro) VALUES (?,?,?,?,?,?,?)',
        [r.title, r.emoji, r.category, r.cook_min, r.level, r.diet_tags, r.intro]);
      id = ins.insertId;
    }
    await c.query('DELETE FROM Recipe_ings WHERE recipe_id = ?', [id]);
    await c.query('DELETE FROM Recipe_allergens WHERE recipe_id = ?', [id]);
    await c.query('DELETE FROM Recipe_steps WHERE recipe_id = ?', [id]);
    await c.query('INSERT INTO Recipe_ings (recipe_id, ing_name) VALUES ?', [r.ings.map(n => [id, n])]);
    if (r.allergens.length) await c.query('INSERT INTO Recipe_allergens (recipe_id, allergen) VALUES ?', [r.allergens.map(a => [id, a])]);
    await c.query('INSERT INTO Recipe_steps (recipe_id, step_no, content, timer_sec) VALUES ?', [r.steps.map((s, i) => [id, i + 1, s.content, s.timer_sec])]);
    await c.commit();
    return id;
  } catch (e) {
    await c.rollback();
    throw e;
  } finally {
    c.release();
  }
}

router.post('/recipes', wrap(async (req, res) => {
  const { r, error } = readRecipe(req.body);
  if (error) return bad(res, error);
  res.json({ success: true, recipe_id: await saveRecipe(null, r) });
}));

router.put('/recipes/:id', async (req, res) => {
  try {
    const { r, error } = readRecipe(req.body);
    if (error) return bad(res, error);
    res.json({ success: true, recipe_id: await saveRecipe(+req.params.id, r) });
  } catch (e) {
    if (e.notFound) return res.status(404).json({ message: '레시피를 찾지 못했어요' });
    console.error('admin', e.message);
    res.status(500).json({ message: '처리 중 오류가 발생했어요' });
  }
});

// ---------- 커뮤니티: 요리 인증 글 ----------
router.get('/logs', wrap(async (req, res) => {
  const [rows] = await db.query(
    `SELECT l.log_id, l.cust_id, c.cust_name, r.title, l.note, DATE_FORMAT(l.cooked_at, '%Y-%m-%d %H:%i') d
       FROM Cook_logs l JOIN Customers c ON c.cust_id = l.cust_id JOIN Recipes r ON r.recipe_id = l.recipe_id
      ORDER BY l.log_id DESC LIMIT 200`);
  res.json(rows);
}));
router.post('/logs/:id/clear-note', wrap(async (req, res) => {
  await db.query('UPDATE Cook_logs SET note = NULL WHERE log_id = ?', [+req.params.id]);
  res.json({ success: true });
}));
router.delete('/logs/:id', wrap(async (req, res) => {
  await db.query('DELETE FROM Cook_logs WHERE log_id = ?', [+req.params.id]);
  res.json({ success: true });
}));

// ---------- 커뮤니티: 리뷰 ----------
router.get('/reviews', wrap(async (req, res) => {
  const [rows] = await db.query(
    `SELECT v.review_id, v.cust_id, c.cust_name, r.title, v.score, v.comment, DATE_FORMAT(v.created_at, '%Y-%m-%d %H:%i') d
       FROM Reviews v JOIN Customers c ON c.cust_id = v.cust_id JOIN Recipes r ON r.recipe_id = v.recipe_id
      ORDER BY v.review_id DESC LIMIT 200`);
  res.json(rows);
}));
router.delete('/reviews/:id', wrap(async (req, res) => {
  await db.query('DELETE FROM Reviews WHERE review_id = ?', [+req.params.id]);
  res.json({ success: true });
}));

module.exports = router;
EOF_ADMINJS
cat > public/admin.html <<'EOF_ADMINHTML'
<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>한끼노트 관리자</title>
<style>
  :root { --bg:#f6f8f4; --card:#fff; --tx:#1f2a1f; --sub:#667066; --pt:#2e7d32; --line:#dfe5da; --bad:#c62828; }
  @media (prefers-color-scheme: dark) { :root { --bg:#161a16; --card:#202620; --tx:#e8efe8; --sub:#9aa59a; --pt:#6fcf75; --line:#33403a; --bad:#ef7676; } }
  * { box-sizing: border-box; }
  body { margin:0; font-family:'Noto Sans KR','Malgun Gothic',sans-serif; background:var(--bg); color:var(--tx); }
  header { display:flex; align-items:center; gap:12px; padding:14px 20px; background:var(--card); border-bottom:1px solid var(--line); flex-wrap:wrap; }
  header h1 { margin:0; font-size:18px; color:var(--pt); }
  header a { margin-left:auto; color:var(--sub); font-size:14px; }
  nav { display:flex; gap:6px; padding:12px 20px 0; flex-wrap:wrap; }
  nav button { border:1px solid var(--line); background:var(--card); color:var(--tx); padding:8px 16px; border-radius:20px; cursor:pointer; font:inherit; }
  nav button.on { background:var(--pt); color:#fff; border-color:var(--pt); }
  main { padding:16px 20px 60px; max-width:1100px; margin:0 auto; }
  h2 { font-size:17px; margin:22px 0 10px; }
  .cards { display:grid; grid-template-columns:repeat(auto-fit,minmax(150px,1fr)); gap:12px; }
  .card { background:var(--card); border:1px solid var(--line); border-radius:12px; padding:16px; }
  .card b { display:block; font-size:26px; color:var(--pt); }
  .wrap { overflow-x:auto; background:var(--card); border:1px solid var(--line); border-radius:12px; }
  table { border-collapse:collapse; width:100%; font-size:14px; }
  th, td { padding:9px 12px; border-bottom:1px solid var(--line); text-align:left; vertical-align:top; }
  th { color:var(--sub); font-weight:600; white-space:nowrap; }
  button.b { border:1px solid var(--pt); background:var(--pt); color:#fff; padding:6px 12px; border-radius:8px; cursor:pointer; font:inherit; font-size:13px; }
  button.o { background:transparent; color:var(--pt); }
  button.d { background:transparent; border-color:var(--bad); color:var(--bad); }
  form { background:var(--card); border:1px solid var(--line); border-radius:12px; padding:16px; display:grid; gap:10px; }
  label { display:grid; gap:4px; font-size:13px; color:var(--sub); }
  input, select, textarea { font:inherit; padding:8px 10px; border:1px solid var(--line); border-radius:8px; background:var(--bg); color:var(--tx); width:100%; }
  .two { display:grid; grid-template-columns:repeat(auto-fit,minmax(150px,1fr)); gap:10px; }
  .row { display:flex; gap:8px; flex-wrap:wrap; }
  .sub { color:var(--sub); font-size:13px; }
  .tag { display:inline-block; padding:2px 8px; border-radius:10px; font-size:12px; background:var(--bg); border:1px solid var(--line); }
  .tag.s { color:var(--bad); border-color:var(--bad); }
  #toast { position:fixed; left:50%; bottom:24px; transform:translateX(-50%); background:#222; color:#fff; padding:10px 18px; border-radius:20px; display:none; z-index:9; }
  #toast.bad { background:var(--bad); }
</style>
</head>
<body>
<header><h1>한끼노트 관리자</h1><span class="sub" id="who"></span><a href="/">사이트로 돌아가기</a></header>
<nav id="nav"></nav>
<main id="main"><p class="sub">불러오는 중…</p></main>
<div id="toast" role="status"></div>
<script src="/admin.js"></script>
</body>
</html>
EOF_ADMINHTML
cat > public/admin.js <<'EOF_ADMINFRONT'
(() => {
  const $ = s => document.querySelector(s);
  // 화면에 넣는 모든 글자는 textContent 로만 넣는다 (XSS 방지)
  function el(tag, props = {}, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') e.className = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
    return e;
  }
  async function api(url, method = 'GET', body) {
    const o = { method, headers: {} };
    if (body !== undefined) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(body); }
    const r = await fetch(url, o);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(d.message || '요청에 실패했어요'); e.status = r.status; throw e; }
    return d;
  }
  let TO;
  function toast(m, bad) {
    const t = $('#toast'); t.textContent = m; t.className = bad ? 'bad' : ''; t.style.display = 'block';
    clearTimeout(TO); TO = setTimeout(() => { t.style.display = 'none'; }, 2600);
  }
  const run = fn => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message, true); } };
  const table = (head, rows) => el('div', { class: 'wrap' }, el('table', {},
    el('thead', {}, el('tr', {}, head.map(h => el('th', {}, h)))),
    el('tbody', {}, rows.length ? rows : el('tr', {}, el('td', { colspan: head.length, class: 'sub' }, '내용이 없어요')))));
  const main = $('#main');
  const show = (...n) => { main.replaceChildren(...n); };

  const TABS = [['sum', '요약'], ['users', '회원 관리'], ['recipes', '레시피 관리'], ['community', '커뮤니티 관리']];
  let cur = 'sum';
  function nav() {
    $('#nav').replaceChildren(...TABS.map(([k, t]) => el('button', { class: k === cur ? 'on' : '', onclick: () => go(k) }, t)));
  }
  const go = run(async k => { cur = k; nav(); await VIEWS[k](); });

  const VIEWS = {
    async sum() {
      const s = await api('/api/admin/summary');
      const card = (t, n) => el('div', { class: 'card' }, el('b', {}, n), t);
      show(el('h2', {}, '현황'), el('div', { class: 'cards' },
        card('전체 회원', s.users), card('정지된 회원', s.suspended), card('레시피', s.recipes),
        card('요리 인증 글', s.logs), card('리뷰', s.reviews)));
    },

    async users() {
      const rows = await api('/api/admin/users');
      show(el('h2', {}, '회원 관리'), el('p', { class: 'sub' }, '정지된 회원은 로그인은 되지만 레시피 저장, 리뷰, AI 등 로그인이 필요한 기능이 모두 막혀요.'),
        table(['아이디', '이름', '가입 방식', '권한', '상태', '가입일', '작업'], rows.map(u => el('tr', {},
          el('td', {}, u.cust_id), el('td', {}, u.cust_name), el('td', {}, u.provider),
          el('td', {}, u.role === 'admin' ? '관리자' : '일반'),
          el('td', {}, el('span', { class: 'tag ' + (u.status === 'S' ? 's' : '') }, u.status === 'S' ? '정지' : '정상')),
          el('td', {}, u.created),
          el('td', {}, u.role === 'admin' ? '' : el('button', {
            class: 'b ' + (u.status === 'S' ? 'o' : 'd'),
            onclick: run(async () => {
              const next = u.status === 'S' ? 'A' : 'S';
              if (!confirm(u.cust_id + ' 계정을 ' + (next === 'S' ? '정지' : '정지 해제') + '할까요?')) return;
              await api('/api/admin/users/status', 'POST', { id: u.cust_id, status: next });
              toast(next === 'S' ? '정지했어요' : '정지를 해제했어요');
              await VIEWS.users();
            })
          }, u.status === 'S' ? '정지 해제' : '정지'))))));
    },

    async recipes() {
      const rows = await api('/api/admin/recipes');
      show(el('div', { class: 'row' }, el('h2', {}, '레시피 관리'),
        el('button', { class: 'b', style: 'margin-left:auto;align-self:center', onclick: run(() => recipeForm(null)) }, '+ 새 레시피')),
        table(['번호', '', '제목', '분류', '시간', '난이도', '식단 태그', '작업'], rows.map(r => el('tr', {},
          el('td', {}, r.recipe_id), el('td', {}, r.emoji), el('td', {}, r.title), el('td', {}, r.category),
          el('td', {}, r.cook_min + '분'), el('td', {}, r.level), el('td', {}, r.diet_tags || '-'),
          el('td', {}, el('button', { class: 'b o', onclick: run(() => recipeForm(r.recipe_id)) }, '수정'))))));
    },

    async community() {
      const [logs, reviews] = await Promise.all([api('/api/admin/logs'), api('/api/admin/reviews')]);
      const act = (label, cls, msg, fn) => el('button', { class: 'b ' + cls, onclick: run(async () => {
        if (!confirm(msg)) return; await fn(); toast('처리했어요'); await VIEWS.community(); }) }, label);
      show(el('h2', {}, '요리 인증 글'),
        el('p', { class: 'sub' }, '글을 삭제하면 그 회원의 쿡북 기록에서도 사라져요. 메모만 문제라면 "메모 비우기"를 쓰세요.'),
        table(['번호', '작성자', '레시피', '메모', '날짜', '작업'], logs.map(l => el('tr', {},
          el('td', {}, l.log_id), el('td', {}, l.cust_name + ' (' + l.cust_id + ')'), el('td', {}, l.title),
          el('td', {}, l.note || '-'), el('td', {}, l.d),
          el('td', {}, el('div', { class: 'row' },
            act('메모 비우기', 'o', '메모를 비울까요?', () => api('/api/admin/logs/' + l.log_id + '/clear-note', 'POST', {})),
            act('삭제', 'd', '이 인증 글을 삭제할까요?', () => api('/api/admin/logs/' + l.log_id, 'DELETE'))))))),
        el('h2', {}, '리뷰'),
        table(['번호', '작성자', '레시피', '별점', '내용', '날짜', '작업'], reviews.map(v => el('tr', {},
          el('td', {}, v.review_id), el('td', {}, v.cust_name + ' (' + v.cust_id + ')'), el('td', {}, v.title),
          el('td', {}, '★'.repeat(v.score)), el('td', {}, v.comment || '-'), el('td', {}, v.d),
          el('td', {}, act('삭제', 'd', '이 리뷰를 삭제할까요?', () => api('/api/admin/reviews/' + v.review_id, 'DELETE')))))));
    }
  };

  async function recipeForm(id) {
    let r = { title: '', emoji: '🍽', category: '한식', cook_min: 20, level: '쉬움', diet_tags: '', intro: '', ings: [], allergens: [], steps: [] };
    if (id) r = await api('/api/admin/recipes/' + id);
    const f = {};
    const input = (name, label, val, attrs = {}) => {
      const i = el('input', attrs); i.value = val; f[name] = i; return el('label', {}, label, i);
    };
    const area = (name, label, val, rows) => {
      const a = el('textarea', { rows }); a.value = val; f[name] = a; return el('label', {}, label, a);
    };
    const lvl = el('select', {}, ['쉬움', '보통', '어려움'].map(x => el('option', { value: x }, x)));
    lvl.value = ['쉬움', '보통', '어려움'].includes(r.level) ? r.level : '쉬움'; f.level = lvl;
    const stepText = (r.steps || []).map(s => s.content + (s.timer_sec ? ' | ' + s.timer_sec : '')).join('\n');
    const form = el('form', {},
      el('div', { class: 'two' },
        input('title', '제목', r.title, { maxlength: 100, required: true }),
        input('emoji', '이모지', r.emoji, { maxlength: 4 }),
        input('category', '분류 (예: 한식, 중식, 양식)', r.category, { maxlength: 20, required: true }),
        input('cook_min', '조리 시간(분)', r.cook_min, { type: 'number', min: 1, max: 600, required: true }),
        el('label', {}, '난이도', lvl)),
      input('diet_tags', '식단 태그 (쉼표로 구분, 예: 채식,다이어트)', r.diet_tags || '', { maxlength: 60 }),
      area('intro', '소개', r.intro || '', 2),
      input('ings', '재료 (쉼표로 구분)', (r.ings || []).join(', '), { required: true }),
      input('allergens', '알레르기 성분 (쉼표로 구분, 프로필 설정의 이름과 같게. 예: 달걀,대두)', (r.allergens || []).join(', ')),
      area('steps', '조리 단계 (한 줄에 한 단계, 타이머가 필요하면 "내용 | 초" 형식. 예: 3분 볶습니다 | 180)', stepText, 6),
      el('div', { class: 'row' },
        el('button', { class: 'b', type: 'submit' }, id ? '수정 저장' : '등록'),
        el('button', { class: 'b o', type: 'button', onclick: run(() => go('recipes')) }, '취소')));
    form.addEventListener('submit', run(async ev => {
      ev.preventDefault();
      const steps = f.steps.value.split('\n').map(x => x.trim()).filter(Boolean).map(line => {
        const i = line.lastIndexOf('|');
        return i < 0 ? { content: line, timer_sec: 0 } : { content: line.slice(0, i).trim(), timer_sec: parseInt(line.slice(i + 1), 10) || 0 };
      });
      const body = {
        title: f.title.value, emoji: f.emoji.value, category: f.category.value, cook_min: f.cook_min.value, level: f.level.value,
        diet_tags: f.diet_tags.value, intro: f.intro.value, ings: f.ings.value, allergens: f.allergens.value, steps
      };
      await api(id ? '/api/admin/recipes/' + id : '/api/admin/recipes', id ? 'PUT' : 'POST', body);
      toast(id ? '수정했어요' : '등록했어요');
      await go('recipes');
    }));
    show(el('h2', {}, id ? '레시피 수정 (#' + id + ')' : '새 레시피 등록'), form);
  }

  (async () => {
    try {
      await api('/api/admin/summary');
      nav(); await VIEWS.sum();
    } catch (e) {
      const msg = e.status === 403 ? '관리자 권한이 없는 계정입니다.' : '관리자로 로그인이 필요합니다.';
      show(el('h2', {}, msg), el('p', { class: 'sub' }, '먼저 사이트 첫 화면에서 관리자 계정으로 로그인한 뒤, 이 페이지를 새로고침하세요.'), el('a', { href: '/' }, '사이트로 이동'));
    }
  })();
})();
EOF_ADMINFRONT

echo "[5/6] app.js 에 관리자 주소 연결"
cat > /tmp/patch_admin_app.js <<'EOF_PATCH'
const fs = require('fs');
let s = fs.readFileSync('app.js', 'utf8');
if (s.includes('routes/admin')) { console.log('app.js 에는 이미 연결되어 있어요'); process.exit(0); }
const key = "app.use('/api/places'";
if (!s.includes(key)) { console.error('app.js 에서 연결할 위치를 찾지 못했어요'); process.exit(1); }
s = s.replace(key, "app.use('/api/admin', require('./routes/admin'));\n" + key);
fs.writeFileSync('app.js', s);
console.log('app.js 수정 완료');
EOF_PATCH
node /tmp/patch_admin_app.js || { echo "app.js 수정 실패. 백업(app.js.$STAMP.bak)으로 복구하세요."; exit 1; }
rm -f /tmp/patch_admin_app.js

echo "[6/6] 문법 검사"
ok=1
for f in app.js authCheck.js routes/admin.js public/admin.js; do
  if node --check "$f"; then echo "  ok $f"; else echo "  오류 $f"; ok=0; fi
done
if [ "$ok" = "0" ]; then
  echo "문법 오류가 있어 서버를 재시작하지 않았어요. 백업으로 복구:"
  echo "  cp authCheck.js.$STAMP.bak authCheck.js; cp app.js.$STAMP.bak app.js"
  exit 1
fi

if command -v pm2 >/dev/null 2>&1; then
  pm2 restart hankki --update-env >/dev/null 2>&1 && echo "서버를 재시작했어요 (pm2)" || echo "pm2 재시작은 직접 해 주세요: pm2 restart hankki --update-env"
else
  echo "서버를 직접 재시작해 주세요."
fi

echo
echo "완료! 사이트(/)에서 $ADMIN_ID 로 로그인한 뒤, 주소창에서 /admin.html 로 이동하세요."
