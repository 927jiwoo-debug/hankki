// MySQL 연결 풀 (수업 db.js와 동일한 구조)
require('dotenv').config();
const mysql = require('mysql2/promise');

const db = mysql.createPool({
  host: process.env.MYSQL_HOST,
  user: process.env.MYSQL_USER,
  password: process.env.MYSQL_PASSWORD,
  database: process.env.MYSQL_DATABASE,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  charset: 'utf8mb4',
  allowPublicKeyRetrieval: ['localhost', '127.0.0.1'].includes(process.env.MYSQL_HOST)
});

db.getConnection()
  .then(c => { console.log('데이터베이스에 성공적으로 연결되었습니다.'); c.release(); })
  .catch(err => console.error('데이터베이스 연결 오류:', err.message));

module.exports = db;
