require('dotenv').config();
const fs = require('fs');
const db = require('./db');
(async () => {
  const [cols] = await db.query("SELECT COLUMN_NAME c FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Cook_logs'");
  if (!cols.some(x => x.c === 'photo')) await db.query('ALTER TABLE Cook_logs ADD COLUMN photo MEDIUMBLOB NULL');
  const s = fs.readFileSync('schema.sql', 'utf8');
  const from = 'note VARCHAR(150), cooked_at DATETIME DEFAULT CURRENT_TIMESTAMP,';
  if (s.includes(from) && !s.includes('photo MEDIUMBLOB')) {
    fs.writeFileSync('schema.sql', s.replace(from, () => 'note VARCHAR(150), photo MEDIUMBLOB NULL, cooked_at DATETIME DEFAULT CURRENT_TIMESTAMP,'));
  }
  console.log('완료');
  process.exit(0);
})().catch(e => { console.error('실패:', e.message); process.exit(1); });
