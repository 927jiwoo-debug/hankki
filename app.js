require('dotenv').config();
const express = require('express');
const session = require('express-session');
const MySQLStore = require('express-mysql-session')(session);
const helmet = require('helmet');
const compression = require('compression');
const rateLimit = require('express-rate-limit');
const passport = require('passport');
const path = require('path');

if (!process.env.SESSION_SECRET) {
  console.error('.env 에 SESSION_SECRET 이 없습니다. setup-hankki.sh 를 먼저 실행하세요.');
  process.exit(1);
}

const db = require('./db');
const app = express();
const isHttps = (process.env.BASE_URL || '').startsWith('https');

app.set('trust proxy', 1);                                   // nginx 뒤에서 https 인식

// PER-002: 보안 헤더 + CSP (스크립트는 자기 도메인과 필요한 외부 도메인만 허용)
app.use(helmet({ contentSecurityPolicy: { useDefaults: false, directives: {
  defaultSrc: ["'self'"],
  scriptSrc: ["'self'", 'https://www.googletagmanager.com', 'https://oapi.map.naver.com', 'https://*.pstatic.net', 'https://cdn.jsdelivr.net', 'https://unpkg.com'],
  connectSrc: ["'self'", 'https://*.google-analytics.com', 'https://*.analytics.google.com', 'https://www.googletagmanager.com', 'https://*.naver.com', 'https://*.pstatic.net'],
  imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
  styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://unpkg.com'],
  fontSrc: ["'self'", 'https://fonts.gstatic.com'],
  upgradeInsecureRequests: isHttps ? [] : null
} } }));

app.use(compression());                                      // PER-001: 응답 압축
app.use('/api/ai', express.json({ limit: '8mb' }));
app.use('/api/me/cook', express.json({ limit: '1mb' }));          // 냉장고 사진용 (전역 파서보다 먼저)
app.use(express.json({ limit: '100kb' }));

app.use(session({
  name: 'hankkiSid',
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  store: new MySQLStore({
    host: process.env.MYSQL_HOST, user: process.env.MYSQL_USER,
    password: process.env.MYSQL_PASSWORD, database: process.env.MYSQL_DATABASE,
    allowPublicKeyRetrieval: ['localhost', '127.0.0.1'].includes(process.env.MYSQL_HOST)
  }),                                                        // 서버를 재시작해도 로그인 유지
  cookie: { maxAge: 24 * 60 * 60 * 1000, httpOnly: true, secure: isHttps, sameSite: 'lax' }
}));
app.use(passport.initialize());

// 화면이 필요로 하는 공개 설정 (키는 .env 에서만 관리)
app.get('/api/config', (req, res) => res.json({
  gaId: process.env.GA_ID || '',
  naverMapKey: process.env.NAVER_MAP_KEY || '',
  providers: { google: !!process.env.GOOGLE_CLIENT_ID, naver: !!process.env.NAVER_CLIENT_ID, kakao: !!process.env.KAKAO_CLIENT_ID }
}));

app.use('/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 100 }));      // 무차별 대입 방지
app.use('/auth', require('./routes/auth'));
app.use('/api/recipes', require('./routes/recipes'));
app.use('/api/me', require('./routes/me'));
app.use('/api/ai', rateLimit({ windowMs: 60 * 1000, limit: 12 }), require('./routes/ai'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api/places', require('./routes/places'));
app.use('/api/posts', rateLimit({ windowMs: 60 * 1000, limit: 60 }), require('./routes/posts'));
app.use('/api/challenge', rateLimit({ windowMs: 60 * 1000, limit: 30 }), require('./routes/challenge'));
app.use('/api/insights', rateLimit({ windowMs: 60 * 1000, limit: 30 }), require('./routes/insights'));
app.use('/api/my-recipes', rateLimit({ windowMs: 60 * 1000, limit: 30 }), require('./routes/mine'));
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h' }));    // PER-001: 정적 파일 캐시

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ message: '서버 오류가 발생했습니다' });
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log('한끼노트 서버 시작: http://localhost:' + port));

process.on('SIGINT', async () => { await db.end(); process.exit(0); });
