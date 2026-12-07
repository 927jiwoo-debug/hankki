// 시각화용 집계 API (로그인 필요)
const router = require('express').Router();
const db = require('../db');
const authCheck = require('../authCheck');
const { SAFE, fromSession } = require('../lib/filter');

router.use(authCheck.require);

// 내 냉장고 재료로 얼마나 만들 수 있는지: 레시피별 보유/전체 재료 수
router.get('/fridge-match', async (req, res) => {
  try {
    const uid = authCheck.userId(req);
    const [rows] = await db.query(
      `SELECT r.recipe_id, r.title, r.emoji, COUNT(*) total, SUM(f.ing_name IS NOT NULL) have
         FROM Recipes r
         JOIN Recipe_ings i ON i.recipe_id = r.recipe_id
         LEFT JOIN Fridge f ON f.cust_id = ? AND f.ing_name = i.ing_name
        WHERE ${SAFE}
        GROUP BY r.recipe_id, r.title, r.emoji
       HAVING have > 0
        ORDER BY have / total DESC, total ASC, r.recipe_id
        LIMIT 8`,
      [uid, ...fromSession(req)]);
    res.json(rows.map(r => ({ recipe_id: r.recipe_id, title: r.title, emoji: r.emoji, total: Number(r.total), have: Number(r.have) })));
  } catch (e) {
    console.error('insights', e.message);
    res.status(500).json({ message: '그래프 데이터를 불러오지 못했어요' });
  }
});

module.exports = router;
