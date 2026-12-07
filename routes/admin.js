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

// ---------- 레시피 삭제 (리뷰·요리 기록·재료·단계를 함께 삭제) ----------
router.delete('/recipes/:id', async (req, res) => {
  const id = +req.params.id;
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: '잘못된 요청이에요' });
  const c = await db.getConnection();
  try {
    await c.beginTransaction();
    const [[ex]] = await c.query('SELECT recipe_id FROM Recipes WHERE recipe_id = ?', [id]);
    if (!ex) { await c.rollback(); return res.status(404).json({ message: '레시피를 찾지 못했어요' }); }
    const [rv] = await c.query('DELETE FROM Reviews WHERE recipe_id = ?', [id]);
    const [lg] = await c.query('DELETE FROM Cook_logs WHERE recipe_id = ?', [id]);
    await c.query('DELETE FROM Recipes WHERE recipe_id = ?', [id]);
    await c.commit();
    res.json({ success: true, reviews: rv.affectedRows, logs: lg.affectedRows });
  } catch (e) {
    try { await c.rollback(); } catch (x) {}
    console.error('admin recipe delete', e.message);
    if (e.code === 'ER_ROW_IS_REFERENCED_2') return res.status(409).json({ message: '다른 데이터가 이 레시피를 사용 중이라 삭제할 수 없어요' });
    res.status(500).json({ message: '처리 중 오류가 발생했어요' });
  } finally { c.release(); }
});

// ---------- 게시판 관리 ----------
router.get('/posts', wrap(async (req, res) => {
  const [rows] = await db.query(
    `SELECT p.post_id, p.category, p.title, p.cust_id, c.cust_name, DATE_FORMAT(p.created_at, '%Y-%m-%d %H:%i') d,
            (SELECT COUNT(*) FROM Post_comments m WHERE m.post_id = p.post_id) cmts
       FROM Posts p JOIN Customers c ON c.cust_id = p.cust_id ORDER BY p.post_id DESC LIMIT 200`);
  res.json(rows.map(r => ({ ...r, cmts: Number(r.cmts) })));
}));
router.delete('/posts/:id', wrap(async (req, res) => {
  await db.query('DELETE FROM Posts WHERE post_id = ?', [+req.params.id]);
  res.json({ success: true });
}));

module.exports = router;
