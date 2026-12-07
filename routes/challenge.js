// 주간 챌린지 · 레벨 · 뱃지 · 랭킹 (요리 기록과 리뷰에서 매번 계산하므로 DB 변경 없음)
const router = require('express').Router();
const db = require('../db');
const authCheck = require('../authCheck');

router.use(authCheck.require);

const MAIN = { title: '20분 이내 요리 3가지 인증', target: 3 };
const BONUS = [
  { title: '서로 다른 분류 2가지 요리하기', target: 2, calc: L => new Set(L.map(x => x.category)).size },
  { title: '이번 주 요리 4번 하기', target: 4, calc: L => L.length },
  { title: '한식이 아닌 요리 2번 하기', target: 2, calc: L => L.filter(x => x.category !== '한식').length }
];
const LEVELS = ['새싹 요리사', '집밥 입문자', '주방 견습생', '동네 요리사', '집밥 달인', '한끼 마스터'];

const dayNum = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) / 86400000; };
const mainCur = L => new Set(L.filter(x => x.cook_min <= 20).map(x => x.recipe_id)).size;

function streaks(dates, today) {
  const days = [...new Set(dates.map(dayNum))].sort((a, b) => a - b);
  let best = 0, run = 0, prev = null;
  for (const d of days) { run = prev !== null && d === prev + 1 ? run + 1 : 1; if (run > best) best = run; prev = d; }
  const set = new Set(days), t = dayNum(today);
  let d = set.has(t) ? t : t - 1, cur = 0;
  while (set.has(d)) { cur++; d--; }
  return { cur, best };
}

router.get('/', async (req, res) => {
  try {
    const uid = authCheck.userId(req);
    const [[now]] = await db.query("SELECT DATE_FORMAT(NOW(), '%Y-%m-%d') t, YEARWEEK(NOW(), 1) w, WEEKDAY(NOW()) wd");
    const [logs] = await db.query(
      `SELECT l.recipe_id, DATE_FORMAT(l.cooked_at, '%Y-%m-%d') d, YEARWEEK(l.cooked_at, 1) w, r.category, r.cook_min
         FROM Cook_logs l JOIN Recipes r ON r.recipe_id = l.recipe_id WHERE l.cust_id = ?`, [uid]);
    const [[rv]] = await db.query('SELECT COUNT(*) n FROM Reviews WHERE cust_id = ?', [uid]);

    const cooks = logs.length, reviews = Number(rv.n);
    const thisW = Number(now.w);
    const byWeek = new Map();
    logs.forEach(x => { const w = Number(x.w); if (!byWeek.has(w)) byWeek.set(w, []); byWeek.get(w).push(x); });

    let mainWeeks = 0, bonusWeeks = 0;
    byWeek.forEach((L, w) => {
      if (mainCur(L) >= MAIN.target) mainWeeks++;
      const b = BONUS[w % BONUS.length];
      if (b.calc(L) >= b.target) bonusWeeks++;
    });

    const L0 = byWeek.get(thisW) || [];
    const bonus = BONUS[thisW % BONUS.length];
    const mc = mainCur(L0), bc = bonus.calc(L0);
    const week = {
      daysLeft: 6 - Number(now.wd),
      main: { title: MAIN.title, cur: Math.min(mc, MAIN.target), target: MAIN.target, done: mc >= MAIN.target },
      bonus: { title: bonus.title, cur: Math.min(bc, bonus.target), target: bonus.target, done: bc >= bonus.target }
    };

    const st = streaks(logs.map(x => x.d), now.t);
    const cats = new Set(logs.map(x => x.category)).size;
    const quick = logs.filter(x => x.cook_min <= 20).length;
    const kr = new Set(logs.filter(x => x.category === '한식').map(x => x.recipe_id)).size;

    const defs = [
      ['first', '🥄', '첫 요리', '요리 1회 완주', cooks, 1],
      ['cook5', '🔥', '요리 5회', '요리 5회 완주', cooks, 5],
      ['cook10', '🍳', '요리 10회', '요리 10회 완주', cooks, 10],
      ['cook30', '👨‍🍳', '요리 30회', '요리 30회 완주', cooks, 30],
      ['streak3', '📅', '3일 연속', '3일 연속 요리하기', st.best, 3],
      ['streak7', '🗓', '7일 연속', '7일 연속 요리하기', st.best, 7],
      ['week1', '🏆', '챌린지 달성', '주간 챌린지 1회 달성', mainWeeks, 1],
      ['week4', '🥇', '챌린지 4회', '주간 챌린지 4회 달성', mainWeeks, 4],
      ['bonus1', '⭐', '보너스 미션', '보너스 미션 1회 달성', bonusWeeks, 1],
      ['explorer', '🌏', '분류 탐험가', '4가지 분류 모두 도전', cats, 4],
      ['quick', '⚡', '빠른 손', '20분 이내 요리 10회', quick, 10],
      ['kr5', '🍚', '한식 5종', '서로 다른 한식 5가지', kr, 5],
      ['review1', '💬', '첫 리뷰', '리뷰 1개 작성', reviews, 1],
      ['review5', '✍️', '리뷰 5개', '리뷰 5개 작성', reviews, 5]
    ];
    const badges = defs.map(([id, icon, name, desc, cur, target]) =>
      ({ id, icon, name, desc, cur: Math.min(cur, target), target, earned: cur >= target }));

    const xp = cooks * 10 + reviews * 5 + mainWeeks * 30 + bonusWeeks * 20;
    const level = Math.floor(xp / 100) + 1;

    const [top] = await db.query(
      `SELECT c.cust_id, RPAD(SUBSTRING(c.cust_name, 1, 1), CHAR_LENGTH(c.cust_name), '*') name, COUNT(DISTINCT l.recipe_id) n
         FROM Cook_logs l JOIN Customers c ON c.cust_id = l.cust_id
        WHERE YEARWEEK(l.cooked_at, 1) = YEARWEEK(NOW(), 1)
        GROUP BY c.cust_id, c.cust_name ORDER BY n DESC, MIN(l.log_id) ASC LIMIT 5`);

    res.json({
      week, streak: st, xp, level, levelName: LEVELS[Math.min(level, LEVELS.length) - 1],
      levelPct: xp % 100, toNext: 100 - (xp % 100), badges,
      rank: top.map(r => ({ name: r.name, n: Number(r.n), me: r.cust_id === uid }))
    });
  } catch (e) {
    console.error('challenge', e.message);
    res.status(500).json({ message: '챌린지 정보를 불러오지 못했어요' });
  }
});

module.exports = router;
