// AI 기능 (SFR-004 사진 인식, SFR-005 식단 추천, SFR-006 조리 질문) - Google Gemini 버전
// API 키는 서버에서만 사용한다 (PER-002)
const router = require('express').Router();
const db = require('../db');
const authCheck = require('../authCheck');
const { SAFE, safeArgs } = require('../lib/filter');

const MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
const parseJson = s => JSON.parse(s.replace(/```json|```/g, '').trim());
const cache = new Map();                                       // PER-001: 같은 날 같은 결과는 재사용

// Gemini REST 호출 (Node 내장 fetch 사용, 별도 패키지 불필요)
async function gemini({ system, parts, maxTokens = 2048, json = false }) {
  const body = { contents: [{ role: 'user', parts }], generationConfig: { maxOutputTokens: maxTokens } };
  if (system) body.systemInstruction = { parts: [{ text: system }] };
  if (json) body.generationConfig.responseMimeType = 'application/json';
  const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(MODEL) + ':generateContent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
    body: JSON.stringify(body)
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    const err = new Error('Gemini ' + r.status + ' ' + ((data.error && data.error.message) || ''));
    err.status = r.status;
    throw err;
  }
  const cand = data.candidates && data.candidates[0];
  const text = ((cand && cand.content && cand.content.parts) || []).map(p => p.text || '').join('');
  if (!text) throw new Error('빈 응답 ' + ((cand && cand.finishReason) || (data.promptFeedback && data.promptFeedback.blockReason) || ''));
  return text;
}
const fail = (res, tag, e, msg) => {
  console.error(tag, e.message);
  res.status(e.status === 429 ? 429 : 500).json({ message: e.status === 429 ? '무료 사용 한도에 도달했어요. 잠시 후 다시 시도해 주세요.' : msg });
};

router.use(authCheck.require);
router.use((req, res, next) => process.env.GEMINI_API_KEY ? next()
  : res.status(503).json({ message: 'AI 키가 설정되지 않았어요 (.env 의 GEMINI_API_KEY)' }));

router.post('/plan', async (req, res) => {
  try {
    const id = authCheck.userId(req);
    const today = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);   // 한국 시간 기준 오늘
    const [[p]] = await db.query('SELECT diet, allergies, cuisines FROM Profiles WHERE cust_id = ?', [id]);
    const allergens = p && p.allergies ? p.allergies.split(',') : [];
    const [fridge] = await db.query('SELECT ing_name FROM Fridge WHERE cust_id = ?', [id]);
    const [done] = await db.query('SELECT DISTINCT recipe_id FROM Cook_logs WHERE cust_id = ?', [id]);
    const sig = JSON.stringify([p && p.diet, p && p.allergies, p && p.cuisines, fridge.map(f => f.ing_name).sort(), done.length]);
    const key = id + ':' + today + ':' + require('crypto').createHash('md5').update(sig).digest('hex');
    if (cache.has(key) && req.body.refresh == null) return res.json(cache.get(key));
    // 알레르기·식단에 맞는 레시피만 AI에게 보여준다
    const [allCands] = await db.query(
      `SELECT r.recipe_id, r.title, r.category, r.cook_min, r.diet_tags FROM Recipes r WHERE ${SAFE}`,
      safeArgs(allergens, p && p.diet));
    if (allCands.length < 1) return res.json([]);
    const prefs = p && p.cuisines ? p.cuisines.split(',') : [];
    const prefOnly = allCands.filter(c => prefs.indexOf(c.category) >= 0);
    const hh = n => require('crypto').createHash('md5').update(id + today + n).digest('hex');
    const shuffle = arr => arr.slice().sort((x, y) => hh(x.recipe_id) < hh(y.recipe_id) ? -1 : 1);   // 날짜마다 다른 순서
    const cands = prefOnly.length >= 3 ? shuffle(prefOnly)             // 선호 요리가 충분하면 그 안에서만 고른다
      : shuffle(prefOnly).concat(shuffle(allCands.filter(c => prefs.indexOf(c.category) < 0)));   // 부족하면 선호 먼저, 나머지로 보완

    const text = await gemini({
      json: true, maxTokens: 2048,
      system: '당신은 한국 가정식 식단 큐레이터입니다. candidates 에 있는 recipe_id 중에서만 최대 3개를 골라 JSON 배열로만 답하세요. 날짜(today)가 바뀌면 이전과 다른 메뉴 조합을 고르고, 냉장고 재료를 많이 활용하고, 선호 요리와 식단을 반영하고, 이미 만들어 본 요리(cooked)는 피하세요. 형식: [{"recipe_id": 숫자, "day": "오늘|내일|모레", "reason": "한 문장"}]',
      parts: [{ text: JSON.stringify({
        today: today, diet: p && p.diet, cuisines: p && p.cuisines, fridge: fridge.map(f => f.ing_name),
        cooked: done.map(d => d.recipe_id), candidates: cands }) }]
    });
    const ok = new Set(cands.map(c => c.recipe_id));                // AI 답도 서버에서 한 번 더 검증
    const seen = new Set(), plan = [];
    for (const x of parseJson(text)) {
      const rid = Number(x.recipe_id);
      if (ok.has(rid) && seen.has(rid) === false && plan.length < 3) {
        seen.add(rid);
        plan.push({ recipe_id: rid, day: String(x.day || '').slice(0, 4), reason: String(x.reason || '').slice(0, 120) });
      }
    }
    const doneSet = new Set(done.map(d => d.recipe_id));        // 부족하면 조건에 맞는 후보로 보완
    const pool = cands.filter(c => doneSet.has(c.recipe_id) === false).concat(cands.filter(c => doneSet.has(c.recipe_id)));
    for (const c of pool) {
      if (plan.length >= 3) break;
      if (seen.has(c.recipe_id) === false) { seen.add(c.recipe_id); plan.push({ recipe_id: c.recipe_id, day: '', reason: '내 조건에 맞는 메뉴로 채웠어요' }); }
    }
    const DAYS = ['오늘', '내일', '모레'];
    plan.forEach((x, i) => { if (x.day === '') x.day = DAYS[i]; });
    const dietNeed = p && (p.diet === '저염' || p.diet === '다이어트') ? p.diet : null;
    const byId = {}; allCands.forEach(c => { byId[c.recipe_id] = c; });
    plan.forEach(x => {                                               // 선호 요리·식단과 맞는지 표시
      const c = byId[x.recipe_id];
      x.match = Boolean(c) && (prefs.length === 0 || prefs.indexOf(c.category) >= 0)
        && (dietNeed === null || String(c.diet_tags || '').split(',').indexOf(dietNeed) >= 0);
    });
    cache.set(key, plan);
    res.json(plan);
  } catch (e) {
    fail(res, 'AI plan', e, 'AI 추천 중 오류가 발생했어요. 잠시 후 다시 시도해 주세요.');
  }
});

router.post('/fridge-photo', async (req, res) => {
  try {
    const m = new RegExp('^data:(image/(?:jpeg|png|webp));base64,(.+)$').exec(req.body.image || '');
    if (!m) return res.status(400).json({ message: '이미지 형식이 올바르지 않아요' });
    const text = await gemini({
      json: true, maxTokens: 2048,
      parts: [
        { inlineData: { mimeType: m[1], data: m[2] } },
        { text: '사진에 보이는 식재료 이름만 한국어 JSON 문자열 배열로 답하세요. 다른 설명은 쓰지 마세요.' }
      ]
    });
    const items = parseJson(text);
    res.json([...new Set(items.map(s => String(s).trim().slice(0, 30)).filter(Boolean))].slice(0, 30));
  } catch (e) {
    fail(res, 'AI photo', e, '사진을 분석하지 못했어요');
  }
});

router.post('/ask', async (req, res) => {
  try {
    const rid = +req.body.recipe_id;
    const [[r]] = await db.query('SELECT title FROM Recipes WHERE recipe_id = ?', [rid]);
    const [steps] = await db.query('SELECT step_no, content FROM Recipe_steps WHERE recipe_id = ? ORDER BY step_no', [rid]);
    const text = await gemini({
      maxTokens: 2048,
      system: '요리 도우미입니다. 한국어로 두 문장 이내로 짧게 답하세요. 알레르기나 식품 안전 질문은 확실하지 않으면 확인을 권하세요.',
      parts: [{ text: JSON.stringify({ recipe: r && r.title, steps, current_step: +req.body.step, question: String(req.body.question || '').slice(0, 200) }) }]
    });
    res.json({ answer: text.trim() });
  } catch (e) {
    fail(res, 'AI ask', e, '답변을 만들지 못했어요');
  }
});

module.exports = router;
