// 레시피 검색·상세·리뷰·통계 (SFR-003, 009)
const router = require('express').Router();
const db = require('../db');
const authCheck = require('../authCheck');
const { SAFE, fromSession } = require('../lib/filter');

// 검색 + 분류 + 시간 필터. 알레르기·식단은 서버에서 자동 적용
router.get('/', async (req, res) => {
  const q = String(req.query.q || '').slice(0, 30), cat = String(req.query.cat || ''), max = +req.query.max || 0;
  const dietPref = req.session.diet || '일반';
  let prefs = ['__none__'];
  try {
    const uid = authCheck.userId(req);
    if (uid) { const [[pp]] = await db.query('SELECT cuisines FROM Profiles WHERE cust_id = ?', [uid]); if (pp && pp.cuisines) prefs = pp.cuisines.split(','); }
  } catch (e) { }
  const [rows] = await db.query(
    `SELECT r.recipe_id, r.title, r.emoji, r.category, r.cook_min, r.level FROM Recipes r
      WHERE (r.title LIKE ? OR EXISTS (SELECT 1 FROM Recipe_ings i WHERE i.recipe_id = r.recipe_id AND i.ing_name LIKE ?))
        AND (? = '' OR r.category = ?) AND (? = 0 OR r.cook_min <= ?) AND ${SAFE}
      ORDER BY (? <> '일반' AND FIND_IN_SET(?, r.diet_tags) > 0) DESC, (r.category IN (?)) DESC, r.recipe_id`,
    ['%' + q + '%', '%' + q + '%', cat, cat, max, max, ...fromSession(req), dietPref, dietPref, prefs]);
  res.json(rows);
});

router.get('/stats/top', async (req, res) => {
  const [rows] = await db.query(
    `SELECT r.title, ROUND(AVG(v.score), 1) avg_score, COUNT(*) cnt FROM Reviews v
       JOIN Recipes r ON r.recipe_id = v.recipe_id GROUP BY r.recipe_id, r.title ORDER BY cnt DESC, avg_score DESC LIMIT 5`);
  res.json(rows);
});

// 커뮤니티 피드: 최근 요리 완주 인증 (이름은 첫 글자만 표시)
router.get('/feed/recent', async (req, res) => {
  const [rows] = await db.query(
    `SELECT l.log_id, (l.photo IS NOT NULL) has_photo, l.note, DATE_FORMAT(l.cooked_at, '%m.%d %H:%i') d, r.title, r.emoji,
            RPAD(SUBSTRING(c.cust_name, 1, 1), CHAR_LENGTH(c.cust_name), '*') name
       FROM Cook_logs l JOIN Customers c ON c.cust_id = l.cust_id JOIN Recipes r ON r.recipe_id = l.recipe_id
      ORDER BY l.log_id DESC LIMIT 20`);
  res.json(rows);
});

// 요리 인증 사진 (커뮤니티에 공개되는 사진)
router.get('/log-photo/:id', async (req, res) => {
  const id = +req.params.id;
  if (!Number.isInteger(id) || id <= 0) return res.status(404).end();
  const [[r]] = await db.query('SELECT photo FROM Cook_logs WHERE log_id = ?', [id]);
  if (!r || !r.photo) return res.status(404).end();
  res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' });
  res.send(r.photo);
});

router.get('/:id', async (req, res) => {
  const [[r]] = await db.query('SELECT * FROM Recipes WHERE recipe_id = ?', [+req.params.id]);
  if (!r) return res.status(404).json({ message: '레시피를 찾을 수 없습니다' });
  const [ings] = await db.query('SELECT ing_name FROM Recipe_ings WHERE recipe_id = ?', [r.recipe_id]);
  const [als] = await db.query('SELECT allergen FROM Recipe_allergens WHERE recipe_id = ?', [r.recipe_id]);
  const [steps] = await db.query('SELECT step_no, content, timer_sec FROM Recipe_steps WHERE recipe_id = ? ORDER BY step_no', [r.recipe_id]);
  const [reviews] = await db.query(
    `SELECT v.score, v.comment, DATE_FORMAT(v.created_at, '%Y.%m.%d') d,
            RPAD(SUBSTRING(c.cust_name, 1, 1), CHAR_LENGTH(c.cust_name), '*') name
       FROM Reviews v JOIN Customers c ON c.cust_id = v.cust_id
      WHERE v.recipe_id = ? ORDER BY v.review_id DESC LIMIT 50`, [r.recipe_id]);
  const [dist] = await db.query('SELECT score, COUNT(*) n FROM Reviews WHERE recipe_id = ? GROUP BY score', [r.recipe_id]);
  res.json({ ...r, ings: ings.map(x => x.ing_name), allergens: als.map(x => x.allergen), steps, reviews, dist });
});

router.post('/:id/reviews', authCheck.require, async (req, res) => {
  const score = Math.min(5, Math.max(1, Math.round(+req.body.score) || 5));
  const comment = String(req.body.comment || '').trim().slice(0, 120);
  if (!comment) return res.status(400).json({ message: '리뷰 내용을 입력하세요' });
  await db.query('INSERT INTO Reviews (recipe_id, cust_id, score, comment) VALUES (?,?,?,?)',
    [+req.params.id, authCheck.userId(req), score, comment]);
  res.json({ success: true });
});

module.exports = router;
