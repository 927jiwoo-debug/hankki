<h1 align="center">🍚 한끼노트</h1>

<p align="center">
  <b>냉장고 속 재료로 시작하는 레시피 공유 웹 서비스</b><br>
  "오늘 뭐 해 먹지?"를 검색이 아니라 <i>내 냉장고와 내 식습관</i>에서 시작합니다.
</p>

<p align="center">
  <img alt="Node.js" src="https://img.shields.io/badge/Node.js-Express_5-339933?logo=nodedotjs&logoColor=white">
  <img alt="MySQL" src="https://img.shields.io/badge/MySQL-8-4479A1?logo=mysql&logoColor=white">
  <img alt="AWS" src="https://img.shields.io/badge/AWS-EC2-FF9900?logo=amazonaws&logoColor=white">
  <img alt="Gemini" src="https://img.shields.io/badge/Google-Gemini_API-4285F4?logo=google&logoColor=white">
</p>

---

## 💡 왜 만들었나요?

레시피는 넘쳐나지만, 막상 요리하려면 이런 일이 생깁니다.

- 냉장고에 있는 재료로 뭘 만들 수 있는지 알 수 없다
- 알레르기나 식단 때문에 레시피를 하나하나 가려 읽어야 한다
- 요리 중에는 손이 젖어서 화면을 넘기기 어렵다
- 장을 볼 때 이미 있는 재료까지 또 사게 된다

한끼노트는 **찾기 → 장보기 → 따라 하기 → 기록하기**를 한 곳에 모아 이 문제를 줄입니다.

---

## ✨ 주요 기능

| | 기능 | 한 줄 설명 |
| :-: | --- | --- |
| 🔎 | **안전한 레시피 탐색** | 이름·재료로 검색하고, 내 알레르기 재료가 든 레시피는 자동으로 숨깁니다 |
| 🧊 | **냉장고 매칭** | 가진 재료를 등록하면(사진 인식 지원) 만들 수 있는 요리를 일치율 그래프로 보여줍니다 |
| 🤖 | **AI 3일 식단** | 식습관·선호 요리·냉장고·요리 기록을 보고 Gemini가 식단을 짜 줍니다 |
| 🧑‍🍳 | **핸즈프리 조리 모드** | 한 단계씩 크게 보여주고, 타이머·음성 읽기·음성 명령·AI 질문을 지원합니다 |
| 🛒 | **스마트 장보기** | 부족한 재료만 중복 없이 담고, 마트 코너별로 정리하고, 근처 마트를 지도에 표시합니다 |
| 📸 | **완주 인증 & 쿡북** | 메모·사진을 남기면 기록과 통계 그래프가 쌓입니다 |
| 🏅 | **챌린지 & 뱃지** | 주간 미션, 경험치·레벨, 연속 요리일, 뱃지 14종, 주간 랭킹 |
| 💬 | **커뮤니티** | 별점 리뷰, 게시판, 댓글, 다른 사람의 완주 인증 피드 |
| ✍️ | **내 레시피 등록** | 누구나 레시피를 올리고 수정·삭제할 수 있습니다 |
| 🛠 | **관리자 화면** | 회원 관리, 레시피 관리, 부적절한 글 삭제 |

---

## 🍽 이렇게 쓰게 됩니다

> 평일 저녁, 자취생 A의 하루

1. **로그인 후 식습관 설정** — 식단은 '저염', 알레르기는 '땅콩', 좋아하는 요리는 '한식'으로 저장합니다.
2. **냉장고 사진 업로드** — AI가 두부·대파·계란을 찾아 주고, 맞는 재료만 골라 냉장고에 넣습니다.
3. **냉장고 그래프 확인** — 일치율 90%인 요리가 맨 위에 보입니다. 부족한 재료 1개만 장보기에 담습니다.
4. **조리 모드** — 손이 젖어도 "다음"이라고 말하거나 읽어주기를 켜 두고 타이머를 맞춥니다.
5. **완주 인증** — 완성 사진과 한 줄 메모를 남기면 경험치와 이번 주 챌린지 진행도가 오릅니다.

---

## 🏗 구조

```mermaid
flowchart LR
  U["사용자 브라우저<br/>(PC · 모바일)"] -->|HTTP| S
  subgraph EC2["AWS EC2 (Ubuntu · pm2)"]
    S["Node.js + Express"]
  end
  S --> D[("MySQL<br/>데이터 · 로그인 세션")]
  S --> G["Google Gemini API<br/>식단 · 사진 인식 · 질문"]
  S --> N["NAVER API HUB<br/>근처 마트 검색"]
  U -.->|지도·그래프 라이브러리| X["OpenStreetMap · Leaflet · Chart.js"]
```

| 계층 | 사용 기술 |
| --- | --- |
| 화면 | HTML · CSS · JavaScript(SPA), Chart.js, Leaflet, Web Speech API |
| 서버 | Node.js, Express 5, passport(Google·네이버), 카카오 OAuth |
| 데이터 | MySQL(mysql2), 세션도 MySQL에 저장 |
| 외부 API | Google Gemini, NAVER API HUB 지역검색, Google Analytics |
| 운영 | AWS EC2 Ubuntu, pm2 |

---

## 🚀 직접 실행해 보기

필요한 것은 **Node.js**와 **MySQL 8**입니다. 소셜 로그인·AI·마트 검색 키가 없어도 이메일 가입과 레시피 보기는 동작합니다.

```bash
git clone <이 저장소 주소> hankki && cd hankki
npm install

# DB와 계정 만들기 (MySQL 관리자 계정으로)
mysql -u root -p -e "CREATE DATABASE hankki DEFAULT CHARACTER SET utf8mb4;
  CREATE USER 'hankki'@'localhost' IDENTIFIED BY '원하는_비밀번호';
  GRANT ALL PRIVILEGES ON hankki.* TO 'hankki'@'localhost';"
mysql -u hankki -p hankki < schema.sql     # 테이블 + 샘플 레시피

cp .env.example .env                       # 값을 채워 넣기
node app.js                                # http://localhost:3000
```

환경 변수와 서버 배포 방법은 [개발·운영 가이드](docs/DEVELOPMENT.md)에 있습니다.

---

## 🛡 신경 쓴 부분

<details>
<summary><b>보안·개인정보</b></summary>

- 비밀번호는 bcrypt(cost 10)로 해시하여 저장하고, 평문은 보관하지 않습니다
- 세션 쿠키는 `httpOnly` · `sameSite=lax` · 24시간 만료입니다
- helmet CSP, 요청 횟수 제한(로그인 15분 100회 · AI 분당 12회)을 적용했습니다
- SQL은 항상 `?` 바인딩을 사용하고, 화면 출력은 이스케이프해 XSS를 막습니다
- 다른 사람의 이름은 첫 글자만 보이고, 탈퇴하면 관련 데이터가 함께 삭제됩니다
- API 키와 DB 비밀번호는 `.env`에만 두고 저장소에는 올리지 않습니다

</details>

<details>
<summary><b>속도</b></summary>

- 응답 gzip 압축, 정적 파일 1시간 캐시, 자주 쓰는 컬럼 DB 인덱스
- 완성 사진은 브라우저에서 줄여 올리고(JPEG 600KB 이하) 1시간 캐시
- AI 식단은 같은 설정·같은 날이면 결과를 재사용해 호출을 아낍니다

</details>

<details>
<summary><b>AI를 믿되 검증하는 방식</b></summary>

- AI에게는 알레르기·식단 필터를 통과한 레시피만 후보로 보여줍니다
- AI가 후보에 없는 레시피를 답하면 서버가 버리고, 모자라면 조건에 맞는 레시피로 채웁니다
- 선호 요리와 맞지 않는 결과가 섞이면 화면에 안내 문구를 띄웁니다

</details>

---

## 🗂 폴더 구성

```text
hankki/
├─ app.js · authCheck.js · db.js · schema.sql
├─ lib/filter.js        알레르기·식단 필터
├─ routes/              auth · recipes · me · mine · challenge · insights · posts · ai · places · admin
├─ public/              사용자 화면(index) · 관리자 화면(admin)
└─ deploy/ · setup-*.sh 배포·설정 스크립트
```

---

## 🧭 로드맵

- [x] 소셜·이메일 로그인, 식습관 프로필
- [x] 레시피 검색, 냉장고 매칭, AI 식단
- [x] 조리 모드(타이머·음성), 완주 인증, 쿡북
- [x] 챌린지·뱃지, 커뮤니티, 장보기·근처 마트
- [x] 관리자 화면, 응답 압축·캐시, 기본 보안
- [ ] 도메인 + HTTPS 적용
- [ ] DB 자동 백업과 서버 모니터링
- [ ] 신고 기능, 좋아요·팔로우
- [ ] 인원수별 재료 계산, 유통기한 임박 표시
- [ ] AI 호출 실패 시 자동 재시도

---

## 📚 문서

| 문서 | 내용 |
| --- | --- |
| [사용 설명서](docs/USER_GUIDE.md) | 화면별 기능, 경험치·뱃지 규칙, 용어 |
| [개발·운영 가이드](docs/DEVELOPMENT.md) | 설치, 환경 변수, DB, API, 보안, 운영, 문제 해결 |

---

## 👥 팀

| | |
| --- | --- |
| 프로젝트 | 요리 레시피 공유 웹사이트 구축 |
| 과목 | 동의대학교 컴퓨터소프트웨어공학과 · 클라우드 기반 웹 개발 |
| 지도교수 | 박유현 |
| 팀 | 5조 오이조 — 최필균(팀장), 서지우 |
| 기간 | 2026.09.01 ~ 2026.12.07 |
