// 알레르기·식단 필터 (레시피 목록, 냉장고 매칭, AI 후보에서 공통 사용)
// 사용: WHERE ... AND ${SAFE}   파라미터: ...safeArgs(allergens, diet)
const SAFE = `NOT EXISTS (SELECT 1 FROM Recipe_allergens a WHERE a.recipe_id = r.recipe_id AND a.allergen IN (?))
  AND (? <> '채식' OR FIND_IN_SET('채식', r.diet_tags))`;
const safeArgs = (allergens, diet) => [allergens && allergens.length ? allergens : [''], diet || '일반'];
const fromSession = req => safeArgs(req.session.allergens, req.session.diet);
module.exports = { SAFE, safeArgs, fromSession };
