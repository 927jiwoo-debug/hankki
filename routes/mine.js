// 일반 사용자 레시피 등록·수정·삭제 (본인 글만)
const router = require('express').Router();
const db = require('../db');
const authCheck = require('../authCheck');

const DAILY_LIMIT = 5, TOTAL_LIMIT = 50;
const LEVELS = ['쉬움', '보통'];
const DIETS = ['채식', '다이어트'];
const MEAT = ['고기', '닭', '오징어', '새우', '어묵', '참치', '햄', '베이컨', '소시지', '멸치', '생선', '조개', '꽃게', '게맛살', '육수', '사골'];
const AL = {
  달걀: ['달걀', '계란', '마요네즈'],
  우유: ['우유', '치즈', '버터', '생크림', '요거트', '요구르트'],
  대두: ['두부', '된장', '간장', '고추장', '춘장', '쌈장', '두유', '청국장'],
  밀: ['밀가루', '부침가루', '튀김가루', '빵', '파스타', '스파게티', '라면', '우동', '칼국수', '수제비', '중화면', '소면', '간장', '고추장', '춘장', '쌈장', '카레', '어묵', '만두', '돈가스'],
  새우: ['새우'],
  땅콩: ['땅콩']
};

const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
const bad = (res, message) => res.status(400).json({ message });
const wrap = fn => (req, res) => fn(req, res).catch(e => {
  console.error('my-recipes', e.message);
  res.status(500).json({ message: '처리 중 오류가 발생했어요' });
});

router.use(authCheck.require);

function read(b) {
  const title = str(b.title, 100);
  const category = str(b.category, 20);
  const cook_min = Math.round(+b.cook_min);
  const level = LEVELS.includes(b.level) ? b.level : '쉬움';
  const ings = [...new Set((Array.isArray(b.ings) ? b.ings : []).map(x => str(x, 30)).filter(Boolean))].slice(0, 40);
  const steps = (Array.isArray(b.steps) ? b.steps : []).slice(0, 30)
    .map(s => ({ content: str(s && s.content, 300), timer_sec: Math.max(0, Math.min(7200, Math.round(+(s && s.timer_sec) || 0))) }))
    .filter(s => s.content);
  let tags = [...new Set((Array.isArray(b.diet_tags) ? b.diet_tags : []).filter(t => DIETS.includes(t)))];
  if (tags.includes('채식') && ings.some(i => MEAT.some(m => i.includes(m)))) tags = tags.filter(t => t !== '채식');

  if (!title) return { error: '레시피 이름을 입력해 주세요' };
  if (!/^[가-힣A-Za-z·]{1,10}$/.test(category)) return { error: '분류를 선택해 주세요' };
  if (!(cook_min >= 1 && cook_min <= 600)) return { error: '조리 시간은 1~600분으로 입력해 주세요' };
  if (!ings.length) return { error: '재료를 한 개 이상 입력해 주세요' };
  if (!steps.length) return { error: '조리 순서를 한 줄 이상 입력해 주세요' };

  const allergens = Object.keys(AL).filter(a => ings.some(i => AL[a].some(k => i.includes(k))));
  return { r: { title, emoji: str(b.emoji, 4) || '🍽', category, cook_min, level, diet_tags: tags.join(','), intro: str(b.intro, 2000), ings, allergens, steps } };
}

async function save(id, uid, r) {
  const c = await db.getConnection();
  try {
    await c.beginTransaction();
    if (id) {
      const [[ex]] = await c.query('SELECT recipe_id FROM Recipes WHERE recipe_id = ? AND author_id = ?', [id, uid]);
      if (!ex) { const e = new Error('not found'); e.notFound = true; throw e; }
      await c.query('UPDATE Recipes SET title=?, emoji=?, category=?, cook_min=?, level=?, diet_tags=?, intro=? WHERE recipe_id=?',
        [r.title, r.emoji, r.category, r.cook_min, r.level, r.diet_tags, r.intro, id]);
    } else {
      const [ins] = await c.query('INSERT INTO Recipes (title, emoji, category, cook_min, level, diet_tags, intro, author_id) VALUES (?,?,?,?,?,?,?,?)',
        [r.title, r.emoji, r.category, r.cook_min, r.level, r.diet_tags, r.intro, uid]);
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
  } finally { c.release(); }
}

const idOf = req => { const n = +req.params.id; return Number.isInteger(n) && n > 0 ? n : 0; };

// 내가 등록한 레시피 목록
router.get('/', wrap(async (req, res) => {
  const [rows] = await db.query('SELECT recipe_id, title, emoji, category, cook_min FROM Recipes WHERE author_id = ? ORDER BY recipe_id DESC LIMIT 100', [authCheck.userId(req)]);
  res.json(rows);
}));

// 수정용 상세 (본인 글만)
router.get('/:id', wrap(async (req, res) => {
  const id = idOf(req);
  const [[r]] = await db.query('SELECT recipe_id, title, emoji, category, cook_min, level, diet_tags, intro FROM Recipes WHERE recipe_id = ? AND author_id = ?', [id, authCheck.userId(req)]);
  if (!r) return res.status(404).json({ message: '레시피를 찾지 못했어요' });
  const [ings] = await db.query('SELECT ing_name FROM Recipe_ings WHERE recipe_id = ? ORDER BY ing_name', [id]);
  const [steps] = await db.query('SELECT step_no, content, timer_sec FROM Recipe_steps WHERE recipe_id = ? ORDER BY step_no', [id]);
  res.json({ ...r, ings: ings.map(x => x.ing_name), steps });
}));

// 등록
router.post('/', wrap(async (req, res) => {
  const uid = authCheck.userId(req);
  const { r, error } = read(req.body || {});
  if (error) return bad(res, error);
  const [[t]] = await db.query('SELECT COUNT(*) n, SUM(created_at >= CURDATE()) today FROM Recipes WHERE author_id = ?', [uid]);
  if (Number(t.n) >= TOTAL_LIMIT) return bad(res, '등록할 수 있는 레시피는 최대 ' + TOTAL_LIMIT + '개예요');
  if ((Number(t.today) || 0) >= DAILY_LIMIT) return bad(res, '하루에 ' + DAILY_LIMIT + '개까지 등록할 수 있어요. 내일 다시 시도해 주세요');
  res.json({ success: true, recipe_id: await save(0, uid, r) });
}));

// 수정 (클라이언트 api()가 POST만 쓰므로 POST로 받음)
router.post('/:id/update', wrap(async (req, res) => {
  const id = idOf(req);
  const { r, error } = read(req.body || {});
  if (error) return bad(res, error);
  try {
    await save(id, authCheck.userId(req), r);
    res.json({ success: true, recipe_id: id });
  } catch (e) {
    if (e.notFound) return res.status(404).json({ message: '레시피를 찾지 못했어요' });
    throw e;
  }
}));

// 삭제
router.post('/:id/delete', wrap(async (req, res) => {
  try {
    const [d] = await db.query('DELETE FROM Recipes WHERE recipe_id = ? AND author_id = ?', [idOf(req), authCheck.userId(req)]);
    if (!d.affectedRows) return res.status(404).json({ message: '레시피를 찾지 못했어요' });
    res.json({ success: true });
  } catch (e) {
    if (e.code === 'ER_ROW_IS_REFERENCED_2') return res.status(409).json({ message: '다른 분의 요리 기록이나 리뷰가 있어서 삭제할 수 없어요' });
    throw e;
  }
}));

module.exports = router;
