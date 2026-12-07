require('dotenv').config();
const fs = require('fs');
const db = require('./db');
const T1 = `CREATE TABLE IF NOT EXISTS Posts (
  post_id INT AUTO_INCREMENT PRIMARY KEY,
  cust_id VARCHAR(100) NOT NULL, category VARCHAR(10) NOT NULL,
  title VARCHAR(60) NOT NULL, body TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_post_cat (category, post_id), INDEX idx_post_user (cust_id, created_at),
  FOREIGN KEY (cust_id) REFERENCES Customers(cust_id) ON DELETE CASCADE
)`;
const T2 = `CREATE TABLE IF NOT EXISTS Post_comments (
  comment_id INT AUTO_INCREMENT PRIMARY KEY,
  post_id INT NOT NULL, cust_id VARCHAR(100) NOT NULL, body VARCHAR(300) NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_pc_post (post_id, comment_id),
  FOREIGN KEY (post_id) REFERENCES Posts(post_id) ON DELETE CASCADE,
  FOREIGN KEY (cust_id) REFERENCES Customers(cust_id) ON DELETE CASCADE
)`;
(async () => {
  await db.query(T1);
  await db.query(T2);
  const s = fs.readFileSync('schema.sql', 'utf8');
  if (!s.includes('Post_comments')) fs.appendFileSync('schema.sql', '\n-- 커뮤니티 게시판\n' + T1 + ';\n' + T2 + ';\n');
  console.log('완료');
  process.exit(0);
})().catch(e => { console.error('실패:', e.message); process.exit(1); });
