# 한끼노트 개발·운영 가이드

> 설치, 실행, 환경 변수, DB, API, 보안, 운영 방법을 정리한 개발자용 문서입니다.

- 프로젝트 소개: [README](../README.md)
- 화면별 사용법: [사용 설명서](USER_GUIDE.md)

## 목차

1. [기술 구성](#1-기술-구성)
2. [설치와 실행](#2-설치와-실행)
3. [환경 변수](#3-환경-변수)
4. [데이터베이스 구조](#4-데이터베이스-구조)
5. [API 목록](#5-api-목록)
6. [보안과 개인정보](#6-보안과-개인정보)
7. [성능 최적화](#7-성능-최적화)
8. [사용 분석(Google Analytics)](#8-사용-분석google-analytics)
9. [운영 가이드](#9-운영-가이드)
10. [자주 묻는 질문과 문제 해결](#10-자주-묻는-질문과-문제-해결)
11. [알려진 한계와 앞으로의 계획](#11-알려진-한계와-앞으로의-계획)
12. [요구사항 대응표](#12-요구사항-대응표)
13. [최근 개선 사항](#13-최근-개선-사항)

---

## 1. 기술 구성

### 1.1 사용 기술

| 구분 | 기술 |
| --- | --- |
| 서버 | Node.js, Express 5 |
| 데이터베이스 | MySQL (`mysql2`), 세션 저장에도 사용(`express-mysql-session`) |
| 인증 | `express-session`, `bcrypt`(비밀번호 해시), `passport`(구글·네이버), 카카오(직접 연동) |
| 보안·성능 | `helmet`(보안 헤더·CSP), `express-rate-limit`(요청 횟수 제한), `compression`(응답 압축) |
| 프론트엔드 | 순수 JavaScript 단일 화면(SPA) — `public/index.html`, `public/app.js`, `public/style.css` |
| 차트 | Chart.js |
| 지도 | Leaflet + OpenStreetMap 타일 |
| AI | Google Gemini API (서버에서만 호출) |
| 장소 검색 | NAVER API HUB 지역 검색 (서버에서만 호출) |
| 분석 | Google Analytics (선택) |
| 운영 | AWS EC2(Ubuntu) + pm2 (nginx는 선택) |

### 1.2 구조도

```
 [브라우저]  index.html + app.js (사용자)   admin.html + admin.js (관리자)
     │   HTTP(S)   ※ 운영에서는 nginx 뒤에 둘 수 있음 (trust proxy 설정됨)
     ▼
 ┌─────────────────────────────────────────────────────────┐
 │ Node.js + Express  (app.js)                             │
 │  미들웨어: helmet(CSP) · compression · rate-limit ·     │
 │            session(MySQL 저장) · passport               │
 │                                                         │
 │  /auth          로그인·가입·로그아웃·소셜 로그인        │
 │  /api/recipes   검색·상세·리뷰·피드·인증 사진            │
 │  /api/me        프로필·냉장고·장보기·쿡북 통계·탈퇴      │
 │  /api/my-recipes  내 레시피 등록·수정·삭제               │
 │  /api/challenge   챌린지·레벨·뱃지·랭킹                  │
 │  /api/insights    냉장고 매칭 그래프 데이터              │
 │  /api/posts       게시판 글·댓글                         │
 │  /api/ai          AI 식단·사진 인식·질문                 │
 │  /api/places      근처 마트 검색                         │
 │  /api/admin       관리자 전용                            │
 └───────┬───────────────────┬──────────────────┬──────────┘
         ▼                   ▼                  ▼
      MySQL          Google Gemini API    NAVER API HUB
 (데이터 + 세션)       (식단·사진·질문)     (지역 검색)

 브라우저가 직접 불러오는 외부 자원: Chart.js(jsdelivr), Leaflet(unpkg),
 지도 타일(OpenStreetMap), Google Analytics(googletagmanager)
```

### 1.3 폴더 구조

```
hankki/
├─ app.js                 서버 시작점: 보안 설정, 세션, 라우터 연결
├─ authCheck.js           로그인·관리자·정지 계정 검사
├─ db.js                  MySQL 연결 풀
├─ schema.sql             테이블 정의 + 샘플 레시피 8개
├─ lib/
│  └─ filter.js           알레르기·식단 필터(SQL 조건 조립)
├─ routes/
│  ├─ auth.js             가입·로그인·소셜 로그인
│  ├─ recipes.js          검색·상세·리뷰·피드·인증 사진
│  ├─ me.js               프로필·냉장고·장보기·쿡북·탈퇴·기록 관리
│  ├─ mine.js             사용자 레시피 등록·수정·삭제
│  ├─ challenge.js        주간 챌린지·레벨·뱃지·랭킹
│  ├─ insights.js         냉장고 매칭 그래프 데이터
│  ├─ posts.js            커뮤니티 게시판
│  ├─ ai.js               Gemini 호출(식단·사진·질문)
│  ├─ places.js           근처 마트 검색
│  └─ admin.js            관리자 API
├─ public/
│  ├─ index.html          사용자 화면 틀
│  ├─ app.js              사용자 화면 로직(탭, 모달, 차트, 조리 모드 등)
│  ├─ style.css           스타일
│  ├─ admin.html          관리자 화면 틀
│  └─ admin.js            관리자 화면 로직
├─ setup-hankki.sh        서버 환경 설정 스크립트
├─ setup-admin.sh         관리자 계정 설정 스크립트
├─ patch-kakao.js         카카오 로그인 설정 보조
└─ deploy/                배포 관련 파일
```

---

## 2. 설치와 실행

### 2.1 준비물

- Node.js (LTS 권장), npm
- MySQL 8 계열
- (선택) 구글·네이버·카카오 로그인 키, Google Gemini API 키, NAVER API HUB 키, Google Analytics 측정 ID

### 2.2 내 컴퓨터에서 실행

```bash
# 1) 코드 받기
git clone <저장소 주소> hankki
cd hankki

# 2) 패키지 설치
npm install

# 3) MySQL에 데이터베이스와 계정 만들기 (MySQL 관리자 계정으로)
mysql -u root -p -e "CREATE DATABASE hankki DEFAULT CHARACTER SET utf8mb4;
  CREATE USER 'hankki'@'localhost' IDENTIFIED BY '원하는_비밀번호';
  GRANT ALL PRIVILEGES ON hankki.* TO 'hankki'@'localhost';"

# 4) 테이블 만들기 (샘플 레시피 8개 포함)
mysql -u hankki -p hankki < schema.sql

# 5) .env 파일 만들기 (3장 참고)
cp .env.example .env     # .env.example이 없다면 3장의 예시를 직접 작성

# 6) 실행
node app.js
```

브라우저에서 `http://localhost:3000`을 열면 됩니다. (포트는 `PORT` 환경 변수로 바꿉니다.)

> 소셜 로그인, AI, 마트 검색 키가 없어도 사이트는 열립니다. 해당 기능만 "설정되지 않았어요"라고 안내하거나 버튼이 보이지 않습니다.
> 이메일 가입과 레시피 보기는 키 없이 동작합니다.

### 2.3 서버(AWS EC2)에서 운영

```bash
# 최초 1회
sudo apt update && sudo apt install -y nodejs npm mysql-server
cd ~/hankki && npm install
# DB 생성·schema.sql 적용·.env 작성은 2.2의 3~5단계와 같습니다.
# (setup-hankki.sh가 환경 설정과 schema.sql 적용을 자동으로 해 주는 스크립트입니다.)

# 실행: pm2가 터미널을 닫아도 계속 실행하고, 죽으면 다시 살려 줍니다.
sudo npm install -g pm2
pm2 start app.js --name hankki
pm2 save

# 서버 재부팅 후에도 자동으로 켜지게 (출력되는 sudo 명령을 한 번 더 실행)
pm2 startup
pm2 save
```

- 접속 주소: `http://서버IP:3000` (EC2 보안 그룹에서 3000 포트를 열어야 합니다.)
- 코드를 고친 뒤: `pm2 restart hankki --update-env`
- 로그: `pm2 logs hankki --lines 50` (오류만 보려면 `--err`)
- HTTPS를 쓰려면 도메인을 연결하고 nginx와 인증서(certbot)를 붙인 뒤, 서버가 HTTPS를 인식하도록 설정합니다.
  (코드에 `trust proxy` 설정이 있어 nginx 뒤에서 동작하도록 준비돼 있습니다.)

### 2.4 관리자 계정 만들기

관리자 권한은 회원 정보의 `role` 값이 `admin`일 때 인정됩니다.
`setup-admin.sh`를 실행하거나, 가입한 계정을 DB에서 직접 관리자로 바꿉니다.

```bash
# 예: 가입한 계정(아이디 admin1)을 관리자로 지정
mysql -u hankki -p hankki -e "UPDATE Customers SET role='admin' WHERE cust_id='admin1';"
```

> `role`, `status` 컬럼이 없다는 오류가 나면 `setup-admin.sh`가 추가하는 컬럼이므로 먼저 그 스크립트를 실행하세요.

### 2.5 샘플 레시피 늘리기

`schema.sql`에는 샘플 레시피 8개만 들어 있습니다. 더 채우려면 관리자 화면의 `레시피 관리 → + 새 레시피`를 쓰거나,
일회용 시드 스크립트로 한꺼번에 넣을 수 있습니다. (같은 제목이 이미 있으면 건너뛰어 중복되지 않게 만드는 방식을 권합니다.)

---

## 3. 환경 변수

프로젝트 폴더의 `.env` 파일에 적습니다. **이 파일은 절대 공개 저장소에 올리지 마세요.**

```bash
# 서버
PORT=3000
SESSION_SECRET=길고_무작위한_문자열

# 데이터베이스
MYSQL_HOST=localhost
MYSQL_USER=hankki
MYSQL_PASSWORD=비밀번호
MYSQL_DATABASE=hankki

# 근처 마트 찾기 (NAVER API HUB > Application > 인증 정보)
NAVER_HUB_KEY_ID=Client ID
NAVER_HUB_KEY=Client Secret

# 카카오 로그인
KAKAO_CLIENT_ID=...
```

그 밖에 구글·네이버 로그인 키, Gemini API 키, 구글 애널리틱스 측정 ID 같은 값도 `.env`로 읽습니다.
**정확한 변수 이름은 코드에서 확인하세요.**

```bash
grep -rhno "process\.env\.[A-Z_]*" app.js routes lib | sort -u
```

| 변수 | 없으면 어떻게 되나요? |
| --- | --- |
| `SESSION_SECRET` | 로그인 세션을 안전하게 만들 수 없으므로 반드시 필요 |
| `MYSQL_*` | DB에 연결하지 못해 서버가 정상 동작하지 않음 |
| `NAVER_HUB_KEY_ID`, `NAVER_HUB_KEY` | 근처 마트 찾기가 "검색 키가 설정되지 않았어요"(503)로 응답 |
| 소셜 로그인 키 | 해당 소셜 로그인 버튼이 보이지 않음 |
| Gemini 키 | AI 식단·사진 인식·질문이 동작하지 않음 |
| 애널리틱스 ID | 분석이 켜지지 않음(사이트 사용에는 영향 없음) |

> 주의: NAVER **API HUB** 키(`naverapihub.apigw.ntruss.com`)는 네이버 개발자센터의 로그인용 키와 다른 키입니다.

---

## 4. 데이터베이스 구조

### 4.1 테이블 한눈에

| 테이블 | 설명 | 핵심 컬럼 |
| --- | --- | --- |
| `Customers` | 회원. 이메일 가입은 입력한 ID, 소셜은 `google:12345` 형태 | `cust_id`(PK), `passwd`(해시, 소셜은 NULL), `cust_name`, `provider`, 약관 동의 3종, `role`, `status` |
| `Profiles` | 식습관 설정 | `cust_id`(PK/FK), `diet`, `allergies`, `cuisines`, `onboarded` |
| `Recipes` | 레시피 기본 정보 | `recipe_id`(PK), `title`, `emoji`, `category`, `cook_min`, `level`, `diet_tags`, `intro`, `author_id`, `created_at` |
| `Recipe_ings` | 레시피별 재료 | `(recipe_id, ing_name)` PK, `ing_name` 인덱스 |
| `Recipe_allergens` | 레시피별 알레르기 유발 재료 | `(recipe_id, allergen)` PK |
| `Recipe_steps` | 조리 단계 | `(recipe_id, step_no)` PK, `content`, `timer_sec` |
| `Fridge` | 내 냉장고 재료 | `(cust_id, ing_name)` PK |
| `Cook_logs` | 요리 완주 기록 | `log_id`(PK), `cust_id`, `recipe_id`, `note`, `photo`(JPEG), `cooked_at` |
| `Reviews` | 레시피 리뷰 | `review_id`(PK), `recipe_id`, `cust_id`, `score`(1~5), `comment`, `created_at` |
| `Shop_list` | 장보기 항목 | `item_id`(PK), `cust_id`, `name`, `done`(Y/N), `(cust_id, name)` 유일 |
| `Posts` | 게시판 글 | `post_id`(PK), `cust_id`, `category`, `title`, `body`, `created_at` |
| `Post_comments` | 게시판 댓글 | `comment_id`(PK), `post_id`, `cust_id`, `body`, `created_at` |
| `sessions` | 로그인 세션(라이브러리가 자동 생성) | 세션 ID, 만료 시각, 데이터 |

### 4.2 관계

```
Customers ─┬─ 1:1 ─ Profiles
           ├─ 1:N ─ Fridge
           ├─ 1:N ─ Shop_list
           ├─ 1:N ─ Cook_logs ──── N:1 ─ Recipes
           ├─ 1:N ─ Reviews ────── N:1 ─ Recipes
           ├─ 1:N ─ Posts ── 1:N ─ Post_comments
           └─ (author_id) ──────── Recipes   ※ 외래키 없이 작성자만 기록

Recipes ─┬─ 1:N ─ Recipe_ings
         ├─ 1:N ─ Recipe_allergens
         └─ 1:N ─ Recipe_steps
```

- 회원을 지우면(탈퇴) 프로필, 냉장고, 장보기, 요리 기록, 리뷰, 게시글, 댓글이 **자동으로 함께 삭제**됩니다(`ON DELETE CASCADE`).
- 레시피를 지우면 재료, 알레르기, 단계가 함께 삭제됩니다. 리뷰와 요리 기록은 자동 삭제가 아니므로,
  관리자 삭제 API가 먼저 지운 뒤 레시피를 지웁니다.
- 레시피가 가진 재료·알레르기·단계는 쉼표 문자열이 아니라 별도 테이블로 나눠 저장해 재료 검색을 빠르게 합니다.

---

## 5. API 목록

모든 API는 JSON으로 주고받습니다. "로그인" 열이 `필요`인 API는 로그인하지 않으면 401을 돌려줍니다.
이 목록은 개발자·검수자가 동작을 확인할 때 보는 참고용입니다.

### 5.1 인증 `/auth`

| 메서드 | 경로 | 설명 | 로그인 |
| --- | --- | --- | --- |
| POST | `/auth/register` | 이메일 가입 | - |
| POST | `/auth/login` | 이메일 로그인 | - |
| GET | `/auth/session` | 현재 로그인 상태 | - |
| GET | `/auth/logout` | 로그아웃 | - |
| GET | `/auth/google`, `/auth/naver`, `/auth/kakao` | 소셜 로그인 시작 | - |
| GET | `/auth/<소셜>/callback` | 소셜 로그인 완료 | - |

### 5.2 레시피 `/api/recipes`

| 메서드 | 경로 | 설명 | 로그인 |
| --- | --- | --- | --- |
| GET | `/api/recipes?q=&cat=&max=` | 검색(이름·재료), 분류, 최대 조리 시간. 내 알레르기·식단 자동 적용 | - |
| GET | `/api/recipes/:id` | 상세(재료, 알레르기, 단계, 리뷰, 별점 분포) | - |
| POST | `/api/recipes/:id/reviews` | 리뷰 작성 `{score, comment}` | 필요 |
| GET | `/api/recipes/stats/top` | 리뷰 많은 레시피 TOP 5 | - |
| GET | `/api/recipes/feed/recent` | 최근 요리 인증 20개 | - |
| GET | `/api/recipes/log-photo/:id` | 요리 인증 사진(JPEG) | - |

### 5.3 내 정보 `/api/me`

| 메서드 | 경로 | 설명 |
| --- | --- | --- |
| GET, PUT | `/api/me/profile` | 식습관 조회·저장 |
| GET, POST | `/api/me/fridge` | 냉장고 조회·재료 추가 |
| DELETE | `/api/me/fridge/:name` | 냉장고 재료 삭제 |
| GET | `/api/me/match` | 냉장고 기준 레시피 매칭 |
| POST | `/api/me/cook` | 요리 완주 인증 `{recipe_id, note, photo}` |
| GET, POST | `/api/me/list` | 장보기 목록 조회·항목 추가 |
| POST | `/api/me/list/from-recipes` | 선택한 레시피의 부족 재료를 장보기에 담기 |
| POST | `/api/me/list/to-fridge` | 구매한 항목을 냉장고로 이동 |
| PATCH, DELETE | `/api/me/list/:id` | 체크 변경, 항목 삭제 |
| GET | `/api/me/stats` | 쿡북 통계(월·주·분류, 기록, 챌린지) |
| POST | `/api/me/logs/:id/update` | 내 요리 기록 메모 수정, 사진 삭제 |
| POST | `/api/me/logs/:id/delete` | 내 요리 기록 삭제 |
| DELETE | `/api/me` | 회원 탈퇴 |

### 5.4 그 밖의 사용자 API

| 메서드 | 경로 | 설명 | 로그인 |
| --- | --- | --- | --- |
| GET | `/api/my-recipes` | 내가 등록한 레시피 목록 | 필요 |
| GET | `/api/my-recipes/:id` | 수정용 상세(본인 것만) | 필요 |
| POST | `/api/my-recipes` | 레시피 등록 | 필요 |
| POST | `/api/my-recipes/:id/update` | 레시피 수정 | 필요 |
| POST | `/api/my-recipes/:id/delete` | 레시피 삭제 | 필요 |
| GET | `/api/challenge` | 레벨·경험치·챌린지·뱃지·랭킹 | 필요 |
| GET | `/api/insights/fridge-match` | 냉장고 매칭 그래프 데이터(상위 8) | 필요 |
| GET | `/api/posts?cat=` | 게시글 목록(최근 30) | - |
| GET | `/api/posts/:id` | 게시글과 댓글 | - |
| POST | `/api/posts` | 글쓰기 | 필요 |
| POST | `/api/posts/:id/delete` | 글 삭제(본인) | 필요 |
| POST | `/api/posts/:id/comments` | 댓글 쓰기 | 필요 |
| POST | `/api/posts/comments/:cid/delete` | 댓글 삭제(본인) | 필요 |
| POST | `/api/ai/plan` | 3일 식단 추천 | 서버 설정에 따름 |
| POST | `/api/ai/fridge-photo` | 냉장고 사진에서 재료 인식 `{image}` | 서버 설정에 따름 |
| POST | `/api/ai/ask` | 요리 중 질문 | 서버 설정에 따름 |
| GET | `/api/places?q=` | 근처 마트 검색(상위 5) | - |
| GET | `/api/config` | 화면이 쓰는 공개 설정(로그인 방식, 분석 ID 등) | - |

### 5.5 관리자 `/api/admin` (관리자만)

| 메서드 | 경로 | 설명 |
| --- | --- | --- |
| GET | `/api/admin/summary` | 요약 통계 |
| GET | `/api/admin/users` | 회원 목록 |
| POST | `/api/admin/users/status` | 정지 / 정지 해제 |
| GET, POST | `/api/admin/recipes` | 레시피 목록, 등록 |
| GET, PUT, DELETE | `/api/admin/recipes/:id` | 상세, 수정, 삭제(리뷰·기록 포함) |
| GET | `/api/admin/logs` | 요리 인증 글 목록 |
| POST | `/api/admin/logs/:id/clear-note` | 인증 글 메모 비우기 |
| DELETE | `/api/admin/logs/:id` | 인증 글 삭제 |
| GET | `/api/admin/reviews` | 리뷰 목록 |
| DELETE | `/api/admin/reviews/:id` | 리뷰 삭제 |
| GET | `/api/admin/posts` | 게시글 목록 |
| DELETE | `/api/admin/posts/:id` | 게시글 삭제 |

### 5.6 요청 횟수 제한

| 대상 | 제한 |
| --- | --- |
| `/auth/*` | 15분에 100회 (무차별 대입 방지) |
| `/api/ai/*` | 1분에 12회 |
| `/api/my-recipes`, `/api/challenge`, `/api/insights` | 1분에 30회 |
| `/api/posts` | 1분에 60회 |

---

## 6. 보안과 개인정보

| 항목 | 적용 내용 |
| --- | --- |
| 보안 헤더·CSP | `helmet`으로 허용한 도메인의 스크립트·스타일만 실행. 지도·차트·분석 도메인만 허용 |
| XSS 방어 | 사용자가 쓴 모든 값은 화면에 넣기 전에 `esc()`로 이스케이프 |
| SQL 인젝션 방어 | 모든 쿼리가 `?` 자리표시자로 값을 따로 전달 |
| 비밀번호 | `bcrypt`로 해시해 저장(원문 저장 안 함). 8자 이상 |
| 세션 쿠키 | `httpOnly`(자바스크립트가 못 읽음), `sameSite=lax`, HTTPS에서는 `secure`, 유효 24시간, 세션은 MySQL에 저장 |
| 요청 제한 | 로그인·AI·쓰기 API에 횟수 제한 |
| 입력 제한 | 일반 요청 본문 100KB, 요리 인증 1MB, AI 8MB. 글자 수·개수 제한을 서버에서 다시 검사 |
| 권한 검사 | 관리자 API는 요청마다 DB에서 권한 확인, 정지된 계정 차단. 내 레시피·기록·글은 서버에서 **본인 것인지** 확인 |
| 파일 검사 | 업로드 사진은 JPEG 시그니처와 600KB 이하를 서버가 확인 |
| 비밀 키 | 네이버·Gemini 키는 서버에서만 사용(브라우저에 전달하지 않음). `.env`는 저장소에 올리지 않음 |
| 개인정보 최소화 | 커뮤니티·리뷰·랭킹에서 이름은 첫 글자만 표시 |
| 동의 | 가입 시 이용약관·개인정보 수집 동의 체크 |
| 파기 | 회원 탈퇴 시 관련 데이터를 외래키 연쇄 삭제로 함께 삭제 |

**운영 시 꼭 하세요**

- `.env` 파일 권한을 본인만 읽도록 설정: `chmod 600 .env`
- DB 백업 파일에는 개인정보가 들어 있으니 안전하게 보관하고 오래 쌓아 두지 않기
- 실서비스에서는 HTTPS 적용 (아래 11장 참고)

---

## 7. 성능 최적화

| 방법 | 효과 |
| --- | --- |
| 응답 압축(`compression`) | 글자 데이터(JS, CSS, JSON) 전송량을 크게 줄임 |
| 정적 파일 캐시 | `public` 폴더 파일을 브라우저가 1시간 캐시 |
| DB 인덱스 | 재료 검색(`idx_ing_name`), 리뷰·기록·글·작성자 조회용 인덱스 |
| 사진 캐시 | 요리 인증 사진에 1시간 캐시 헤더 |
| 병렬 조회 | 한 화면에 필요한 여러 데이터를 동시에 요청 |
| 목록 제한 | 게시글 30개, 요리 인증 20개, 랭킹 5개처럼 한 번에 가져오는 양을 제한 |
| 클라이언트 압축 | 업로드 사진을 브라우저에서 먼저 줄여 전송량 감소 |

압축이 적용됐는지 확인하는 방법:

```bash
curl -s -o /dev/null -H "Accept-Encoding: gzip" -D - http://localhost:3000/app.js | grep -i content-encoding
```

---

## 8. 사용 분석(Google Analytics)

측정 ID가 설정돼 있을 때만 켜지며, 아래처럼 주요 행동을 이벤트로 보냅니다.

| 이벤트 | 보내는 시점 |
| --- | --- |
| `login` | 로그인 성공 (로그인 방식 포함) |
| `view_map` | 근처 마트 찾기 (동네 이름 포함) |
| `ai_photo` | 냉장고 사진 재료 인식 |
| `cook_start`, `cook_complete` | 요리 시작, 완주 |
| `recipe_add`, `recipe_edit` | 내 레시피 등록, 수정 |
| `post_add`, `comment_add` | 게시글, 댓글 작성 |

이 이벤트로 "어떤 기능이 많이 쓰이는지", "요리를 시작했다가 완주하는 비율", "가입 후 첫 행동"을 알 수 있습니다.

---

## 9. 운영 가이드

### 9.1 자주 쓰는 명령

```bash
pm2 list                           # 실행 상태
pm2 restart hankki --update-env    # 재시작 (.env 변경도 반영)
pm2 logs hankki --err --lines 20   # 최근 오류 로그
```

### 9.2 DB 백업과 복구

```bash
cd ~/hankki
set -a; . ./.env; set +a
# 백업
MYSQL_PWD="$MYSQL_PASSWORD" mysqldump -h"$MYSQL_HOST" -u"$MYSQL_USER" \
  --no-tablespaces --single-transaction "$MYSQL_DATABASE" > ~/hankki-backup-$(date +%Y%m%d%H%M).sql
# 복구
MYSQL_PWD="$MYSQL_PASSWORD" mysql -h"$MYSQL_HOST" -u"$MYSQL_USER" "$MYSQL_DATABASE" < ~/hankki-backup-날짜.sql
```

`--no-tablespaces`와 `--single-transaction`은 일반 계정에 PROCESS, LOCK TABLES 권한이 없어도 백업되게 하는 옵션입니다.
코드를 크게 고치기 전에는 백업과 함께 `cp app.js app.js.bak`처럼 파일 사본도 만들어 두면 되돌리기 쉽습니다.

### 9.3 서버를 껐다 켤 때

- 인스턴스를 **중지**(종료 아님)하면 요금이 멈추고 데이터는 유지됩니다. **종료**하면 모두 사라집니다.
- 다시 켜면 공개 IP가 바뀔 수 있습니다. 고정하려면 탄력적 IP를 연결하세요.
- 소셜 로그인 주소(리다이렉트 URL)를 등록했다면 IP가 바뀔 때 함께 고쳐야 합니다.
- `pm2 startup`과 `pm2 save`를 해 두면 켜지자마자 앱이 자동 실행됩니다.

### 9.4 비용 감각

- 서버를 켜 둔 시간만큼 EC2 요금이 나갑니다. 프리티어 한도와 예산 알림을 확인하세요.
- AI 토큰은 사용자가 AI 기능을 누를 때만 쓰입니다. 서버가 켜져 있는 것만으로는 쓰이지 않습니다.

---

## 10. 자주 묻는 질문과 문제 해결

**Q. 레시피가 하나도 안 보여요.**
알레르기 설정이 많으면 해당 레시피가 숨겨집니다. 식습관 설정을 확인하세요. 서버가 꺼져 있어도 목록이 비어 보입니다. 새로고침(Ctrl+Shift+R)을 해 보세요.

**Q. 소셜 로그인 버튼이 안 보여요.**
서버에 해당 로그인 키가 설정되지 않은 것입니다. 이메일 가입은 그대로 쓸 수 있습니다.

**Q. 코드를 고쳤는데 화면이 그대로예요.**
(1) `pm2 restart hankki --update-env`로 서버를 다시 켰는지, (2) 브라우저에서 Ctrl+Shift+R로 강력 새로고침했는지 확인하세요. 정적 파일은 1시간 캐시됩니다.
서버가 새 파일을 내보내는지는 `curl -s localhost:3000/app.js | grep "찾을문구"`로 볼 수 있습니다.

**Q. 근처 마트 찾기가 안 돼요.**
`.env`에 `NAVER_HUB_KEY_ID`, `NAVER_HUB_KEY`가 있는지, 서버를 재시작했는지 확인하세요. API HUB 키는 개발자센터 키와 다릅니다. 지도 칸만 비면 CSP에서 `unpkg.com`을 허용했는지 확인하세요.

**Q. 지도 배경 타일이 403으로 막혀요.**
OpenStreetMap 타일 서버는 요청 출처(Referer) 정보가 없으면 막습니다. 보안 헤더가 이를 지우지 않도록 타일 요청에 `referrerPolicy: 'strict-origin-when-cross-origin'`을 설정해야 합니다.

**Q. AI 기능이 404 오류를 내요.**
Gemini 모델 이름이 더 이상 제공되지 않는 경우입니다. `routes/ai.js`의 모델 이름을 Google이 안내하는 최신 모델로 바꾸세요.

**Q. 사진이 올라가지 않아요.**
이미지 파일인지 확인하세요. 서버는 JPEG 형식과 600KB 이하만 받습니다(브라우저가 자동으로 줄여서 보냅니다). 413이면 요청 크기 제한, 400이면 사진 형식 검사에 걸린 것입니다.

**Q. 레시피를 삭제할 수 없어요.**
사용자 화면에서는 다른 사람의 요리 기록이나 리뷰가 달린 레시피를 지울 수 없습니다. 관리자 화면에서는 리뷰·기록과 함께 삭제됩니다.

**Q. 경험치나 뱃지가 줄었어요.**
경험치와 뱃지는 요리 기록과 리뷰에서 매번 계산합니다. 기록이나 리뷰를 지우면 함께 줄어듭니다.

**Q. 콘솔에 `favicon.ico 404`가 떠요.**
사이트 아이콘 파일이 없다는 뜻이며 동작에는 영향이 없습니다. `public/favicon.ico`를 추가하면 사라집니다.

**Q. 콘솔에 `Cross-Origin-Opener-Policy ... untrustworthy` 경고가 떠요.**
`http://IP:3000`처럼 HTTPS가 아닌 주소로 접속할 때 나오는 브라우저 안내입니다. HTTPS를 적용하면 사라집니다.

---

## 11. 알려진 한계와 앞으로의 계획

**지금의 한계**

- HTTPS가 기본으로 적용돼 있지 않습니다. 실서비스에서는 도메인 + nginx + 인증서가 필요합니다.
- 사진을 DB에 직접 저장합니다. 사진이 많아지면 DB와 백업이 커지므로 파일 저장소(S3 등)로 옮기는 것이 좋습니다.
- 게시글·댓글·레시피 신고 기능과 금칙어 필터가 없어 부적절한 글은 관리자가 직접 삭제해야 합니다.
- 비밀번호 변경, 이름 변경 같은 계정 관리 기능이 아직 없습니다.
- 재료 분량(몇 g, 몇 개)과 인원수별 계산은 지원하지 않습니다. 분량은 조리 단계 문장에 들어 있습니다.
- 게시글 수정, 레시피 정렬(인기순·최신순), 즐겨찾기가 없습니다.
- CSRF는 `sameSite=lax` 쿠키로 막고 있으며 별도의 토큰 방식은 쓰지 않습니다.
- 좋아요, 팔로우, 유통기한 관리, 날씨 기반 추천, 장보기 목록의 메신저 공유는 계획서에 있었으나 구현하지 않았습니다.

**앞으로 하면 좋은 일**

1. 신고 기능과 관리자 신고 목록
2. HTTPS 적용과 쿠키 `secure` 설정 점검
3. DB 자동 백업(cron) 설정
4. 레시피 정렬·"지금 만들 수 있는 요리만 보기" 필터와 목록 "더 보기"
5. 즐겨찾기(찜)와 마이페이지의 찜한 레시피
6. 재료 유통기한 관리와 임박 재료 우선 추천
7. 관리자 요약 화면에 분류별 레시피 수, 일별 가입·인증 그래프
8. 이름·비밀번호 변경

---

## 12. 요구사항 대응표

프로젝트 계획서의 요구사항과 실제 기능의 대응입니다. (구현 범위는 계획서와 일부 다릅니다.)

| 요구사항 | 계획서 이름 | 실제 구현 |
| --- | --- | --- |
| SFR-001 | 소셜 간편 로그인 및 회원 계정 관리 | 구글·네이버·카카오 로그인, 이메일 가입·로그인(bcrypt), 세션 유지 |
| SFR-002 | 맞춤 식습관 & 알레르기 온보딩 | 식단 4종, 알레르기 6종, 선호 요리. 알레르기 레시피 자동 숨김 |
| SFR-003 | 다차원 레시피 검색 및 필터링 | 이름·재료 검색, 분류, 조리 시간 필터 |
| SFR-004 | 냉장고 식재료 매칭 | 냉장고 재료 관리, 일치 레시피, 보유 현황 그래프, AI 사진 인식 |
| SFR-005 | AI 개인화 레시피 & 식단 큐레이션 | Gemini 기반 3일 식단 추천(식습관·냉장고·요리 기록 반영) |
| SFR-006 | 인터랙티브 조리 가이드 | 단계별 조리 모드, 타이머, 음성 읽어주기·명령, 요리 중 AI 질문 |
| SFR-007 | 요리 완주 인증 & 디지털 쿡북 | 메모·사진 인증, 기록 관리, 월·분류·주별 그래프 |
| SFR-008 | 주간 쿠킹 챌린지 & 뱃지 | 기본+보너스 미션, 경험치·레벨, 연속 요리, 뱃지 14종, 주간 랭킹 |
| SFR-009 | 레시피 리뷰 & 커뮤니티 소통 피드 | 별점 리뷰, 요리 인증 피드, 게시판(글·댓글), 리뷰 TOP 5 |
| SFR-010 | AI 스마트 장보기 리스트 | 부족 재료 담기, 냉장고 재료 제외, 중복 제거, 코너별 정리, 근처 마트 지도 |
| PER-001 | 고성능 초저지연 응답속도 | 응답 압축, 정적 파일·사진 캐시, DB 인덱스, 목록 제한 |
| PER-002 | 개인정보 보호 및 웹 보안 강화 | CSP, XSS 이스케이프, SQL 파라미터, bcrypt, 요청 제한, 이름 마스킹, 탈퇴 시 데이터 삭제 |
| (추가) | 마이페이지, 사용자 레시피 등록, 관리자 화면 | 활동 요약·내 레시피 관리, 누구나 레시피 등록, 회원·레시피·글 관리 |

---

문의나 개선 제안은 팀(5조)에게 전달해 주세요. 즐거운 한 끼 되세요! 🍚

---

## 13. 최근 개선 사항

| 영역 | 변경 내용 |
| --- | --- |
| 레시피 목록 | 마이페이지의 좋아하는 요리와 같은 분류를 위로, 식단이 저염·다이어트면 해당 태그 레시피를 위로 정렬 |
| AI 식단 | 선호 요리가 충분하면 그 분류 안에서만 추천, 부족하면 선호 먼저 채우고 안내 문구 출력 |
| AI 식단 | 캐시 키를 사용자·한국 시간 날짜·식습관·냉장고 재료로 구성해 설정이 바뀌거나 날짜가 바뀌면 새로 추천 |
| AI 식단 | AI가 3개를 못 채우면 서버가 조건에 맞는 레시피로 보완하고 추천 항목에 `match` 표시를 붙임 |
| 외부 API | Gemini 모델명·NAVER API HUB 지역검색으로 교체, 지도 스크립트 CSP 허용 |
