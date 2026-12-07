const fs = require('fs');
function patch(file, marker, edits) {
  let s = fs.readFileSync(file, 'utf8');
  if (s.includes(marker)) { console.log('이미 적용되어 있어 건너뜀:', file); return; }
  for (const [from, to] of edits) {
    if (!s.includes(from)) { console.log('건너뜀(코드가 달라 찾지 못함):', file, '->', from.slice(0, 28)); continue; }
    s = s.replace(from, () => to);
  }
  fs.writeFileSync(file, s);
  console.log('수정 완료:', file);
}
const kakao = `// --- 카카오 로그인 (OAuth 2.0 직접 구현: 별도 패키지 없이 fetch 사용) ---
if (process.env.KAKAO_CLIENT_ID) {
  const redirectUri = process.env.BASE_URL + '/auth/kakao/callback';
  router.get('/kakao', (req, res) => {
    const state = crypto.randomBytes(16).toString('hex');
    req.session.oauthState = state;
    req.session.save(() => res.redirect('https://kauth.kakao.com/oauth/authorize?' + new URLSearchParams({
      client_id: process.env.KAKAO_CLIENT_ID, redirect_uri: redirectUri, response_type: 'code', state })));
  });
  router.get('/kakao/callback', async (req, res) => {
    try {
      const { code, state, error } = req.query;
      if (error || !code || !state || state !== req.session.oauthState) return res.redirect('/?login=fail');
      const body = new URLSearchParams({ grant_type: 'authorization_code', client_id: process.env.KAKAO_CLIENT_ID, redirect_uri: redirectUri, code });
      if (process.env.KAKAO_CLIENT_SECRET) body.set('client_secret', process.env.KAKAO_CLIENT_SECRET);
      const t = await fetch('https://kauth.kakao.com/oauth/token', {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8' }, body });
      const tok = await t.json();
      if (!t.ok || !tok.access_token) { console.error('kakao token', t.status, tok.error_code || tok.error); return res.redirect('/?login=fail'); }
      const u = await fetch('https://kapi.kakao.com/v2/user/me', { headers: { Authorization: 'Bearer ' + tok.access_token } });
      const me = await u.json();
      if (!u.ok || !me.id) { console.error('kakao user', u.status); return res.redirect('/?login=fail'); }
      const nick = (me.kakao_account && me.kakao_account.profile && me.kakao_account.profile.nickname)
        || (me.properties && me.properties.nickname) || '카카오 쿡러';
      await startSession(req, await upsert('kakao', String(me.id), nick));
      res.redirect('/');
    } catch (e) { console.error('kakao login', e.message); res.redirect('/?login=fail'); }
  });
} else {
  router.get('/kakao', (q, s) => s.status(503).send('이 로그인은 아직 설정되지 않았습니다 (.env 의 KAKAO_CLIENT_ID 확인)'));
}

`;
const N = '<a class="pv n" href="/auth/naver">네이버로 시작하기</a>';
const K = '<a class="pv k" href="/auth/kakao">카카오로 시작하기</a>';
const naverBtn = "${p.naver ? '" + N + "' : ''}";
patch('routes/auth.js', 'kauth.kakao.com', [
  ["const passport = require('passport');\n", "const passport = require('passport');\nconst crypto = require('crypto');\n"],
  ["function oauth(name, scope) {", kakao + "function oauth(name, scope) {"]]);
patch('app.js', 'KAKAO_CLIENT_ID', [["naver: !!process.env.NAVER_CLIENT_ID }", "naver: !!process.env.NAVER_CLIENT_ID, kakao: !!process.env.KAKAO_CLIENT_ID }"]]);
patch('public/app.js', 'p.kakao', [
  ["p.google || p.naver ? `", "p.google || p.naver || p.kakao ? `"],
  [naverBtn, naverBtn + "${p.kakao ? '" + K + "' : ''}"]]);
