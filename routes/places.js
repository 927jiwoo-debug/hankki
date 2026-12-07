// 장보기 연계 지도: NAVER API HUB 지역 검색 (서버에서 호출, 키는 .env)
const router = require('express').Router();

// 좌표가 1e7 정수 문자열이면 환산하고, 이미 WGS84 소수면 그대로 사용
const toCoord = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return Math.abs(n) > 1000 ? n / 1e7 : n;
};

router.get('/', async (req, res) => {
  const keyId = process.env.NAVER_HUB_KEY_ID;
  const key = process.env.NAVER_HUB_KEY;
  if (!keyId || !key) return res.status(503).json({ message: '네이버 검색 키가 설정되지 않았어요 (.env)' });
  try {
    const q = String(req.query.q || '마트').slice(0, 30);
    const url = 'https://naverapihub.apigw.ntruss.com/search/v1/local?display=5&query=' + encodeURIComponent(q);
    const r = await fetch(url, {
      headers: { 'X-NCP-APIGW-API-KEY-ID': keyId, 'X-NCP-APIGW-API-KEY': key }
    });
    if (!r.ok) {
      console.error('Naver HUB local search', r.status, (await r.text()).slice(0, 200));
      return res.status(502).json({ message: '장소 검색에 실패했어요. 검색 API 사용 설정을 확인하세요.' });
    }
    const d = await r.json();
    res.json((d.items || []).map(i => ({
      name: String(i.title || '').replace(/<[^>]+>/g, ''),
      address: i.roadAddress || i.address,
      lng: toCoord(i.mapx),
      lat: toCoord(i.mapy)
    })).filter(p => p.lat !== null && p.lng !== null));
  } catch (e) {
    console.error('places error', e);
    res.status(500).json({ message: '장소 검색 중 오류가 발생했어요' });
  }
});

module.exports = router;
