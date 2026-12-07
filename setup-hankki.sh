#!/bin/bash
# 한끼노트 초기 설정 (서버에서 한 번 실행)
#  1) MySQL 에 hankki DB 와 전용 계정 생성 (비밀번호는 무작위 생성)
#  2) .env 파일 생성 (비밀번호·세션 키 자동 입력, 권한 600)
#  3) schema.sql 로 테이블과 샘플 레시피 입력
set -e
cd "$(dirname "$0")"

if ! command -v mysql >/dev/null 2>&1; then
  echo "mysql 이 설치되어 있지 않습니다. README 의 2단계를 먼저 진행하세요."; exit 1
fi

if [ -f .env ]; then
  cp .env ".env.backup.$(date +%Y%m%d%H%M%S)"
  echo "기존 .env 를 백업했습니다."
fi

read -p "사이트 주소 (예: https://example.com, 없으면 Enter): " BASE_URL
BASE_URL=${BASE_URL:-http://localhost:3000}

# MySQL 비밀번호 정책(대소문자·숫자·특수문자·8자 이상)을 만족하도록 구성
DBPW="Hk$(openssl rand -hex 8)!9"
SECRET=$(openssl rand -hex 32)

sudo mysql <<SQL
CREATE DATABASE IF NOT EXISTS hankki CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'hankki'@'localhost' IDENTIFIED BY '$DBPW';
ALTER USER 'hankki'@'localhost' IDENTIFIED BY '$DBPW';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, INDEX ON hankki.* TO 'hankki'@'localhost';
FLUSH PRIVILEGES;
SQL

cat > .env <<ENV
PORT=3000
BASE_URL=$BASE_URL
MYSQL_HOST=localhost
MYSQL_USER=hankki
MYSQL_PASSWORD='$DBPW'
MYSQL_DATABASE=hankki
SESSION_SECRET=$SECRET
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
NAVER_CLIENT_ID=
NAVER_CLIENT_SECRET=
NAVER_MAP_KEY=
GA_ID=
ANTHROPIC_API_KEY=
ENV
chmod 600 .env
touch .gitignore
grep -qx '.env' .gitignore || echo '.env' >> .gitignore

if [ -f schema.sql ]; then
  MYSQL_PWD="$DBPW" mysql -u hankki hankki < schema.sql
  echo "테이블과 샘플 레시피를 만들었습니다."
fi

echo ""
echo "완료! 다음 순서로 진행하세요."
echo " 1) npm install"
echo " 2) nano .env   (GOOGLE_*, NAVER_*, NAVER_MAP_KEY, GA_ID, ANTHROPIC_API_KEY 입력 - 비워두면 해당 기능만 꺼집니다)"
echo " 3) node app.js"
