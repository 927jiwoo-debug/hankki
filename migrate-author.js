require('dotenv').config();
const fs = require('fs');
const db = require('./db');
(async () => {
  const [cols] = await db.query("SELECT COLUMN_NAME c FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Recipes'");
  const has = n => cols.some(x => x.c === n);
  if (!has('author_id')) await db.query('ALTER TABLE Recipes ADD COLUMN author_id VARCHAR(100) NULL, ADD INDEX idx_recipes_author (author_id)');
  if (!has('created_at')) await db.query('ALTER TABLE Recipes ADD COLUMN created_at DATETIME DEFAULT CURRENT_TIMESTAMP');
  // 새로 설치할 때도 맞도록 schema.sql 동기화
  const s = fs.readFileSync('schema.sql', 'utf8');
  const from = "diet_tags VARCHAR(100) DEFAULT '', intro TEXT\n);";
  if (s.includes(from) && !s.includes('author_id')) {
    fs.writeFileSync('schema.sql', s.replace(from, "diet_tags VARCHAR(100) DEFAULT '', intro TEXT,\n  author_id VARCHAR(100) NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, INDEX idx_recipes_author (author_id)\n);"));
  }
  console.log('완료');
  process.exit(0);
})().catch(e => { console.error('실패:', e.message); process.exit(1); });
