// 내 정보: 프로필, 냉장고, 쿡북, 장보기, 통계 (SFR-002, 004, 007, 008, 010)
const router = require('express').Router();
const db = require('../db');
const authCheck = require('../authCheck');
const { SAFE, fromSession } = require('../lib/filter');

router.use(authCheck.require);
const uid = req => authCheck.userId(req);
const DIETS = ['일반', '채식', '다이어트', '저염'];
const ALLERGENS = ['달걀', '우유', '밀', '대두', '새우', '땅콩'];
const CUISINES = ['한식', '중식', '양식', '샐러드'];
const only = (arr, ok) => (Array.isArray(arr) ? arr : []).filter(x => ok.includes(x));

// SFR-002 프로필
router.get('/profile', async (req, res) => {
  const [[p]] = await db.query('SELECT diet, allergies, cuisines, onboarded FROM Profiles WHERE cust_id = ?', [uid(req)]);
  res.json({
    diet: p ? p.diet : '일반', onboarded: p ? p.onboarded === 'Y' : false,
    allergies: p && p.allergies ? p.allergies.split(',') : [], cuisines: p && p.cuisines ? p.cuisines.split(',') : []
  });
});
router.put('/profile', async (req, res) => {
  const diet = DIETS.includes(req.body.diet) ? req.body.diet : '일반';
  const allergies = only(req.body.allergies, ALLERGENS), cuisines = only(req.body.cuisines, CUISINES);
  await db.query(
    `INSERT INTO Profiles (cust_id, diet, allergies, cuisines, onboarded) VALUES (?,?,?,?, 'Y')
     ON DUPLICATE KEY UPDATE diet = VALUES(diet), allergies = VALUES(allergies), cuisines = VALUES(cuisines), onboarded = 'Y'`,
    [uid(req), diet, allergies.join(','), cuisines.join(',')]);
  req.session.diet = diet; req.session.allergens = allergies;      // 검색 필터에 즉시 반영
  res.json({ success: true });
});

// SFR-004 냉장고
router.get('/fridge', async (req, res) => {
  const [rows] = await db.query('SELECT ing_name FROM Fridge WHERE cust_id = ? ORDER BY ing_name', [uid(req)]);
  res.json(rows.map(r => r.ing_name));
});
router.post('/fridge', async (req, res) => {
  const names = [].concat(req.body.names || req.body.name || []).map(s => String(s).trim().slice(0, 30)).filter(Boolean).slice(0, 30);
  for (const n of names) await db.query('INSERT IGNORE INTO Fridge (cust_id, ing_name) VALUES (?,?)', [uid(req), n]);
  res.json({ success: true });
});
router.delete('/fridge/:name', async (req, res) => {
  await db.query('DELETE FROM Fridge WHERE cust_id = ? AND ing_name = ?', [uid(req), req.params.name]);
  res.json({ success: true });
});
// 냉장고 재료 일치율 순 추천 (알레르기·식단 필터 적용)
router.get('/match', async (req, res) => {
  const [rows] = await db.query(
    `SELECT r.recipe_id, r.title, r.emoji, r.category, r.cook_min, r.level,
            COUNT(*) total, SUM(f.ing_name IS NOT NULL) have,
            ROUND(SUM(f.ing_name IS NOT NULL) / COUNT(*) * 100) pct,
            GROUP_CONCAT(CASE WHEN f.ing_name IS NULL THEN i.ing_name END) missing
       FROM Recipes r JOIN Recipe_ings i ON i.recipe_id = r.recipe_id
       LEFT JOIN Fridge f ON f.ing_name = i.ing_name AND f.cust_id = ?
      WHERE ${SAFE}
      GROUP BY r.recipe_id, r.title, r.emoji, r.category, r.cook_min, r.level
      ORDER BY pct DESC, r.cook_min`, [uid(req), ...fromSession(req)]);
  res.json(rows.map(r => ({ ...r, missing: r.missing ? r.missing.split(',') : [] })));
});

// SFR-007 요리 완주 인증
router.post('/cook', async (req, res) => {
  const [[r]] = await db.query('SELECT 1 ok FROM Recipes WHERE recipe_id = ?', [+req.body.recipe_id]);
  if (!r) return res.status(404).json({ message: '레시피를 찾을 수 없습니다' });
  let photo = null;
  if (req.body.photo) {
    photo = readPhoto(req.body.photo);
    if (!photo) return res.status(400).json({ message: '사진을 읽지 못했어요. 다른 사진으로 시도해 주세요' });
  }
  await db.query('INSERT INTO Cook_logs (cust_id, recipe_id, note, photo) VALUES (?,?,?,?)',
    [uid(req), +req.body.recipe_id, String(req.body.note || '').trim().slice(0, 150), photo]);
  res.json({ success: true });
});

// SFR-010 장보기
router.get('/list', async (req, res) => {
  const [rows] = await db.query('SELECT item_id, name, done FROM Shop_list WHERE cust_id = ? ORDER BY done, item_id', [uid(req)]);
  res.json(rows);
});
router.post('/list', async (req, res) => {
  const name = String(req.body.name || '').trim().slice(0, 30);
  if (name) await db.query('INSERT IGNORE INTO Shop_list (cust_id, name) VALUES (?,?)', [uid(req), name]);
  res.json({ success: true });
});
// 레시피의 부족한 재료만 담기 (냉장고 재료 제외, 중복 제거)
router.post('/list/from-recipes', async (req, res) => {
  const ids = (req.body.recipe_ids || []).map(Number).filter(Boolean).slice(0, 10);
  if (!ids.length) return res.json({ added: 0 });
  const [r] = await db.query(
    `INSERT IGNORE INTO Shop_list (cust_id, name)
     SELECT DISTINCT ?, i.ing_name FROM Recipe_ings i
      WHERE i.recipe_id IN (?) AND i.ing_name NOT IN (SELECT ing_name FROM Fridge WHERE cust_id = ?)`,
    [uid(req), ids, uid(req)]);
  res.json({ added: r.affectedRows });
});
router.post('/list/to-fridge', async (req, res) => {
  await db.query(`INSERT IGNORE INTO Fridge (cust_id, ing_name) SELECT cust_id, name FROM Shop_list WHERE cust_id = ? AND done = 'Y'`, [uid(req)]);
  await db.query(`DELETE FROM Shop_list WHERE cust_id = ? AND done = 'Y'`, [uid(req)]);
  res.json({ success: true });
});
router.patch('/list/:id', async (req, res) => {
  await db.query(`UPDATE Shop_list SET done = IF(done = 'Y', 'N', 'Y') WHERE item_id = ? AND cust_id = ?`, [+req.params.id, uid(req)]);
  res.json({ success: true });
});
router.delete('/list/:id', async (req, res) => {
  await db.query('DELETE FROM Shop_list WHERE item_id = ? AND cust_id = ?', [+req.params.id, uid(req)]);
  res.json({ success: true });
});

// SFR-007, 008 쿡북 통계 (그래프용)
router.get('/stats', async (req, res) => {
  const id = uid(req);
  const [monthly] = await db.query(`SELECT DATE_FORMAT(cooked_at, '%Y-%m') m, COUNT(*) n FROM Cook_logs WHERE cust_id = ? GROUP BY m ORDER BY m DESC LIMIT 6`, [id]);
  const [weekly] = await db.query(`SELECT YEARWEEK(cooked_at, 1) w, COUNT(*) n FROM Cook_logs WHERE cust_id = ? GROUP BY w ORDER BY w DESC LIMIT 6`, [id]);
  const [byCat] = await db.query(`SELECT r.category c, COUNT(*) n FROM Cook_logs l JOIN Recipes r ON r.recipe_id = l.recipe_id WHERE l.cust_id = ? GROUP BY r.category`, [id]);
  const [[wk]] = await db.query(
    `SELECT COUNT(DISTINCT l.recipe_id) n FROM Cook_logs l JOIN Recipes r ON r.recipe_id = l.recipe_id
      WHERE l.cust_id = ? AND r.cook_min <= 20 AND YEARWEEK(l.cooked_at, 1) = YEARWEEK(NOW(), 1)`, [id]);
  const [[tot]] = await db.query('SELECT (SELECT COUNT(*) FROM Cook_logs WHERE cust_id = ?) cooks, (SELECT COUNT(*) FROM Reviews WHERE cust_id = ?) reviews', [id, id]);
  const [recent] = await db.query(
    `SELECT l.log_id, l.recipe_id, (l.photo IS NOT NULL) has_photo, r.title, r.emoji, l.note, DATE_FORMAT(l.cooked_at, '%Y.%m.%d') d FROM Cook_logs l
       JOIN Recipes r ON r.recipe_id = l.recipe_id WHERE l.cust_id = ? ORDER BY l.log_id DESC LIMIT 20`, [id]);
  res.json({
    monthly: monthly.reverse(),
    weekly: weekly.reverse().map(x => ({ w: String(x.w).slice(4) + '주', n: x.n })),
    byCat, weekDone: wk.n, cooks: tot.cooks, reviews: tot.reviews, recent
  });
});

// PER-002 회원 탈퇴: 외래키 CASCADE 로 관련 데이터가 함께 삭제됨
router.delete('/', async (req, res) => {
  await db.query('DELETE FROM Customers WHERE cust_id = ?', [uid(req)]);
  req.session.destroy(() => { res.clearCookie('hankkiSid'); res.json({ success: true }); });
});

// 요리 인증 사진 검사: JPEG 형식, 600KB 이하
const PHOTO_MAX = 600 * 1024;
function readPhoto(v) {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(v || ''));
  if (!m) return null;
  const buf = Buffer.from(m[1], 'base64');
  if (buf.length < 100 || buf.length > PHOTO_MAX) return null;
  if (!(buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff)) return null;
  return buf;
}

// 요리 기록 수정·삭제 (본인 기록만)
router.post('/logs/:id/update', async (req, res) => {
  try {
    const id = +req.params.id;
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: '잘못된 요청이에요' });
    const note = String(req.body.note || '').trim().slice(0, 150);
    const sql = req.body.remove_photo
      ? 'UPDATE Cook_logs SET note = ?, photo = NULL WHERE log_id = ? AND cust_id = ?'
      : 'UPDATE Cook_logs SET note = ? WHERE log_id = ? AND cust_id = ?';
    const [r] = await db.query(sql, [note, id, uid(req)]);
    if (!r.affectedRows) return res.status(404).json({ message: '기록을 찾지 못했어요' });
    res.json({ success: true });
  } catch (e) {
    console.error('me log update', e.message);
    res.status(500).json({ message: '처리 중 오류가 발생했어요' });
  }
});
router.post('/logs/:id/delete', async (req, res) => {
  try {
    const id = +req.params.id;
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: '잘못된 요청이에요' });
    const [r] = await db.query('DELETE FROM Cook_logs WHERE log_id = ? AND cust_id = ?', [id, uid(req)]);
    if (!r.affectedRows) return res.status(404).json({ message: '기록을 찾지 못했어요' });
    res.json({ success: true });
  } catch (e) {
    console.error('me log delete', e.message);
    res.status(500).json({ message: '처리 중 오류가 발생했어요' });
  }
});

module.exports = router;
