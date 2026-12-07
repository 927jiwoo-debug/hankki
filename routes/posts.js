// 커뮤니티 게시판: 글·댓글 (읽기는 공개, 쓰기·삭제는 로그인 필요, 삭제는 본인 것만)
const router = require('express').Router();
const db = require('../db');
const authCheck = require('../authCheck');

const CATS = ['자유', '질문', '꿀팁', '후기'];
const POST_DAILY = 10, COMMENT_DAILY = 50;
const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, n);
const idOf = v => { const n = +v; return Number.isInteger(n) && n > 0 ? n : 0; };
const me = req => (authCheck.isOwner(req) ? authCheck.userId(req) : null);
const wrap = fn => (req, res) => fn(req, res).catch(e => {
  console.error('posts', e.message);
  res.status(500).json({ message: '처리 중 오류가 발생했어요' });
});
const MASK = "RPAD(SUBSTRING(c.cust_name, 1, 1), CHAR_LENGTH(c.cust_name), '*')";

router.get('/', wrap(async (req, res) => {
  const cat = CATS.includes(req.query.cat) ? req.query.cat : '';
  const [rows] = await db.query(
    `SELECT p.post_id, p.category, p.title, DATE_FORMAT(p.created_at, '%m.%d %H:%i') d, ${MASK} name,
            (SELECT COUNT(*) FROM Post_comments m WHERE m.post_id = p.post_id) cmts
       FROM Posts p JOIN Customers c ON c.cust_id = p.cust_id
      WHERE (? = '' OR p.category = ?) ORDER BY p.post_id DESC LIMIT 30`, [cat, cat]);
  res.json(rows.map(r => ({ ...r, cmts: Number(r.cmts) })));
}));

router.get('/:id', wrap(async (req, res) => {
  const id = idOf(req.params.id), uid = me(req);
  const [[p]] = await db.query(
    `SELECT p.post_id, p.cust_id, p.category, p.title, p.body, DATE_FORMAT(p.created_at, '%Y.%m.%d %H:%i') d, ${MASK} name
       FROM Posts p JOIN Customers c ON c.cust_id = p.cust_id WHERE p.post_id = ?`, [id]);
  if (!p) return res.status(404).json({ message: '글을 찾지 못했어요' });
  const [cm] = await db.query(
    `SELECT m.comment_id, m.cust_id, m.body, DATE_FORMAT(m.created_at, '%m.%d %H:%i') d, ${MASK} name
       FROM Post_comments m JOIN Customers c ON c.cust_id = m.cust_id WHERE m.post_id = ? ORDER BY m.comment_id LIMIT 200`, [id]);
  res.json({
    post_id: p.post_id, category: p.category, title: p.title, body: p.body, d: p.d, name: p.name, mine: !!uid && p.cust_id === uid,
    comments: cm.map(m => ({ comment_id: m.comment_id, body: m.body, d: m.d, name: m.name, mine: !!uid && m.cust_id === uid }))
  });
}));

router.post('/', authCheck.require, wrap(async (req, res) => {
  const uid = authCheck.userId(req);
  const category = CATS.includes(req.body.category) ? req.body.category : '';
  const title = clean(req.body.title, 60), body = clean(req.body.body, 2000);
  if (!category) return res.status(400).json({ message: '분류를 선택해 주세요' });
  if (!title) return res.status(400).json({ message: '제목을 입력해 주세요' });
  if (!body) return res.status(400).json({ message: '내용을 입력해 주세요' });
  const [[t]] = await db.query('SELECT COUNT(*) n FROM Posts WHERE cust_id = ? AND created_at >= CURDATE()', [uid]);
  if (Number(t.n) >= POST_DAILY) return res.status(400).json({ message: '하루에 ' + POST_DAILY + '개까지 글을 쓸 수 있어요' });
  const [ins] = await db.query('INSERT INTO Posts (cust_id, category, title, body) VALUES (?,?,?,?)', [uid, category, title, body]);
  res.json({ success: true, post_id: ins.insertId });
}));

router.post('/:id/delete', authCheck.require, wrap(async (req, res) => {
  const [r] = await db.query('DELETE FROM Posts WHERE post_id = ? AND cust_id = ?', [idOf(req.params.id), authCheck.userId(req)]);
  if (!r.affectedRows) return res.status(404).json({ message: '글을 찾지 못했어요' });
  res.json({ success: true });
}));

router.post('/:id/comments', authCheck.require, wrap(async (req, res) => {
  const uid = authCheck.userId(req), id = idOf(req.params.id);
  const body = clean(req.body.body, 300);
  if (!body) return res.status(400).json({ message: '댓글 내용을 입력해 주세요' });
  const [[p]] = await db.query('SELECT post_id FROM Posts WHERE post_id = ?', [id]);
  if (!p) return res.status(404).json({ message: '글을 찾지 못했어요' });
  const [[t]] = await db.query('SELECT COUNT(*) n FROM Post_comments WHERE cust_id = ? AND created_at >= CURDATE()', [uid]);
  if (Number(t.n) >= COMMENT_DAILY) return res.status(400).json({ message: '하루에 ' + COMMENT_DAILY + '개까지 댓글을 쓸 수 있어요' });
  await db.query('INSERT INTO Post_comments (post_id, cust_id, body) VALUES (?,?,?)', [id, uid, body]);
  res.json({ success: true });
}));

router.post('/comments/:cid/delete', authCheck.require, wrap(async (req, res) => {
  const [r] = await db.query('DELETE FROM Post_comments WHERE comment_id = ? AND cust_id = ?', [idOf(req.params.cid), authCheck.userId(req)]);
  if (!r.affectedRows) return res.status(404).json({ message: '댓글을 찾지 못했어요' });
  res.json({ success: true });
}));

module.exports = router;
