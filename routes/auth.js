// 인증 라우터: 이메일 가입/로그인 + 구글/네이버 소셜 로그인 (SFR-001)
const express = require('express');
const router = express.Router();
const bcrypt = require('bcrypt');
const passport = require('passport');
const crypto = require('crypto');
const db = require('../db');

// 로그인 성공 처리: 수업 코드와 같은 세션 키(is_logined, nickname)를 채운다
async function startSession(req, user) {
  const [[p]] = await db.query('SELECT diet, allergies FROM Profiles WHERE cust_id = ?', [user.id]);
  await new Promise(r => req.session.regenerate(r));          // 세션 고정 공격 방지
  req.session.is_logined = true;
  req.session.nickname = user.id + '/' + String(user.name).replace(/\//g, '') + '/';
  req.session.diet = (p && p.diet) || '일반';
  req.session.allergens = p && p.allergies ? p.allergies.split(',') : [];
  await new Promise(r => req.session.save(r));
}

// --- 이메일 계정 ---
router.post('/register', async (req, res) => {
  const { id = '', pw = '', name = '', agree } = req.body;
  if (!/^[A-Za-z0-9_.@-]{4,50}$/.test(id)) return res.status(400).json({ message: '아이디는 영문·숫자·_.@- 4~50자로 입력하세요' });
  if (pw.length < 8 || pw.length > 72) return res.status(400).json({ message: '비밀번호는 8자 이상이어야 합니다' });
  if (!name.trim() || name.length > 20) return res.status(400).json({ message: '이름을 20자 이내로 입력하세요' });
  if (agree !== true) return res.status(400).json({ message: '약관에 동의해 주세요' });
  const [dup] = await db.query('SELECT 1 FROM Customers WHERE cust_id = ?', [id]);
  if (dup.length) return res.status(409).json({ message: '이미 사용 중인 아이디입니다' });
  const hash = await bcrypt.hash(pw, 10);
  await db.query(`INSERT INTO Customers (cust_id, passwd, cust_name, provider, a_term, a_privacy) VALUES (?,?,?,'local','Y','Y')`, [id, hash, name.trim()]);
  await db.query('INSERT INTO Profiles (cust_id) VALUES (?)', [id]);
  await startSession(req, { id, name: name.trim() });
  res.json({ success: true });
});

router.post('/login', async (req, res) => {
  const { id = '', pw = '' } = req.body;
  const [[c]] = await db.query('SELECT cust_id, passwd, cust_name FROM Customers WHERE cust_id = ?', [String(id)]);
  // 소셜 계정(passwd NULL)은 비밀번호 로그인 불가. 실패 사유는 하나로 통일
  if (!c || !c.passwd || !(await bcrypt.compare(String(pw), c.passwd))) {
    return res.status(400).json({ message: '아이디 또는 비밀번호가 올바르지 않습니다' });
  }
  await startSession(req, { id: c.cust_id, name: c.cust_name });
  res.json({ success: true });
});

router.get('/session', (req, res) => {
  if (!req.session.is_logined) return res.json({ loggedIn: false });
  const [id, name] = req.session.nickname.split('/');
  res.json({ loggedIn: true, id, name });
});

router.get('/logout', (req, res) => {
  req.session.destroy(() => { res.clearCookie('hankkiSid'); res.redirect('/'); });
});

// --- 소셜 로그인 ---
async function upsert(provider, pid, name) {
  const id = provider + ':' + pid;
  const nm = (name || '쿡러').slice(0, 20);
  const [rows] = await db.query('SELECT cust_name FROM Customers WHERE cust_id = ?', [id]);
  if (!rows.length) {
    await db.query(`INSERT INTO Customers (cust_id, passwd, cust_name, provider, provider_id, a_term, a_privacy) VALUES (?, NULL, ?, ?, ?, 'Y', 'Y')`, [id, nm, provider, pid]);
    await db.query('INSERT INTO Profiles (cust_id) VALUES (?)', [id]);
    return { id, name: nm };
  }
  return { id, name: rows[0].cust_name };
}

if (process.env.GOOGLE_CLIENT_ID) {
  const { Strategy } = require('passport-google-oauth20');
  passport.use(new Strategy({
    clientID: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    callbackURL: process.env.BASE_URL + '/auth/google/callback'
  }, async (at, rt, profile, done) => {
    try { done(null, await upsert('google', profile.id, profile.displayName)); } catch (e) { done(e); }
  }));
}
if (process.env.NAVER_CLIENT_ID) {
  const { Strategy } = require('passport-naver-v2');
  passport.use(new Strategy({
    clientID: process.env.NAVER_CLIENT_ID, clientSecret: process.env.NAVER_CLIENT_SECRET,
    callbackURL: process.env.BASE_URL + '/auth/naver/callback'
  }, async (at, rt, profile, done) => {
    try { done(null, await upsert('naver', profile.id, profile.name || profile.nickname)); } catch (e) { done(e); }
  }));
}

// --- 카카오 로그인 (OAuth 2.0 직접 구현: 별도 패키지 없이 fetch 사용) ---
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

function oauth(name, scope) {
  if (!process.env[name.toUpperCase() + '_CLIENT_ID']) {
    return router.get('/' + name, (q, s) => s.status(503).send('이 로그인은 아직 설정되지 않았습니다 (.env 확인)'));
  }
  router.get('/' + name, passport.authenticate(name, { scope, session: false }));
  router.get('/' + name + '/callback',
    passport.authenticate(name, { session: false, failureRedirect: '/?login=fail' }),
    async (req, res) => { await startSession(req, req.user); res.redirect('/'); });
}
oauth('google', ['profile', 'email']);
oauth('naver');

module.exports = router;
