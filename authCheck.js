// 세션 기반 인증 확인 (수업 authCheck.js와 동일한 인터페이스) + 정지 계정·관리자 검사
const db = require('./db');

async function loadUser(req) {
  const id = String(req.session.nickname || '').split('/')[0];
  const [[u]] = await db.query('SELECT role, status FROM Customers WHERE cust_id = ?', [id]);
  return u || null;
}

module.exports = {
  isOwner(request) {
    return !!request.session.is_logined;
  },
  statusUI(request) {
    if (this.isOwner(request)) {
      return request.session.nickname + '님 환영합니다 | <a href="/auth/logout">로그아웃</a>';
    }
    return '로그인후 사용 가능합니다';
  },
  // 로그인한 사용자의 ID (세션 nickname = "id/이름/")
  userId(request) {
    return String(request.session.nickname || '').split('/')[0];
  },
  // API 보호용 미들웨어 (정지된 계정은 차단)
  async require(req, res, next) {
    if (!(req.session && req.session.is_logined)) return res.status(401).json({ message: '로그인이 필요합니다' });
    let u = null;
    try { u = await loadUser(req); } catch (e) { console.error('authCheck', e.message); }
    if (u && u.status === 'S') return res.status(403).json({ message: '정지된 계정입니다. 관리자에게 문의하세요.' });
    next();
  },
  // 관리자 전용 미들웨어 (권한은 매번 DB에서 확인)
  async requireAdmin(req, res, next) {
    if (!(req.session && req.session.is_logined)) return res.status(401).json({ message: '로그인이 필요합니다' });
    let u = null;
    try { u = await loadUser(req); } catch (e) {
      console.error('authCheck admin', e.message);
      return res.status(500).json({ message: '권한을 확인하지 못했어요' });
    }
    if (!u || u.role !== 'admin') return res.status(403).json({ message: '관리자 권한이 없습니다' });
    next();
  }
};
