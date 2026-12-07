'use strict';
/* 한끼노트 화면 (서버 API 연동). 모든 외부 값은 esc() 로 이스케이프해서 표시한다 (PER-002). */
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const S = { u: null, v: 'home', q: '', cat: '', tm: 0, fr: [], prof: null, cur: null, plan: [], cfg: { providers: {} }, after: null };
const HUE = { '한식': 150, '중식': 45, '양식': 330, '샐러드': 100 };
const GR = {
  '채소': ['김치', '대파', '애호박', '양파', '토마토', '양상추', '방울토마토', '마늘', '감자', '고추'],
  '육류·해산물': ['베이컨', '닭가슴살', '새우'], '달걀·유제품·두부': ['달걀', '우유', '두부'], '곡물·면': ['밥', '파스타면', '스파게티면']
};
/* 새 레시피 재료 코너 */
Object.entries({"채소":["김치","대파","양파","당근","애호박","콩나물","시금치","감자","무","양배추","피망","양상추","방울토마토","토마토","마늘","고추","단무지"],"육류·해산물":["돼지고기","소고기","닭고기","닭가슴살","오징어","새우","어묵","참치캔","햄","베이컨","미역","김"],"달걀·유제품·두부":["달걀","두부","순두부","우유","치즈","버터"],"곡물·면":["밥","떡","당면","라면","중화면","스파게티면","파스타면","식빵","빵가루","밀가루","부침가루"]}).forEach(([k, v]) => v.forEach(n => { if (GR[k] && GR[k].includes(n) === false) GR[k].push(n); }));
const QF = ['달걀', '양파', '대파', '두부', '감자', '마늘', '우유', '밥'];
const TABS = [['home', '레시피'], ['fridge', '냉장고'], ['ai', '맞춤추천'], ['list', '장보기'], ['book', '내 쿡북'], ['feed', '커뮤니티']];
const CHART_JS = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.7/dist/chart.umd.min.js';
let C = null, T = null, rec = null, TO = null, DB = null, charts = [];

/* ---------- 공통 ---------- */
const loaded = {};
const loadScript = src => loaded[src] || (loaded[src] = new Promise((ok, no) => {
  const s = document.createElement('script'); s.src = src; s.onload = ok;
  s.onerror = () => { delete loaded[src]; no(new Error('외부 스크립트를 불러오지 못했어요')); }; document.head.appendChild(s);
}));
async function api(url, body, method) {
  const o = { method: method || (body !== undefined ? 'POST' : 'GET'), headers: {} };
  if (body !== undefined) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(body); }
  const r = await fetch(url, o);
  if (r.status === 401) { if (S.u) { S.u = null; S.fr = []; S.prof = null; } throw new Error('login'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.message || '요청에 실패했어요');
  return d;
}
const run = async fn => { try { await fn(); } catch (e) { if (e.message === 'login') { login(); } else if (e.message) toast(e.message); } };
const toast = m => { const t = $('#t'); t.textContent = m; t.style.display = 'block'; clearTimeout(TO); TO = setTimeout(() => t.style.display = 'none', 2800); };
const say = t => { try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = 'ko-KR'; speechSynthesis.speak(u); } catch (e) { } };
const ls = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } } };
function modal(h) { $('#m').innerHTML = '<div class="bk" data-a="bk"><div class="md" role="dialog" aria-modal="true">' + h + '</div></div>'; }
function closeM() { clearInterval(T); T = null; if (rec) { rec.onend = null; try { rec.stop(); } catch (e) { } rec = null; } C = null; try { speechSynthesis.cancel(); } catch (e) { } $('#m').innerHTML = ''; }
const X = '<button class="x" data-a="x" aria-label="닫기">✕</button>';
const gate = m => `<div class="empty">${m}<br><br><button class="bt" data-a="login">로그인 / 가입</button></div>`;

/* ---------- 구글 애널리틱스 (동의 후 수집, 개인정보는 보내지 않음) ---------- */
function track(name, p) { if (window.gtag) window.gtag('event', name, p || {}); }
function initGA(id) {
  if (!id) return;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { window.dataLayer.push(arguments); };
  gtag('consent', 'default', { analytics_storage: 'denied' });
  gtag('js', new Date()); gtag('config', id);
  loadScript('https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(id)).catch(() => { });
  const c = ls.get('ga');
  if (c === 'Y') gtag('consent', 'update', { analytics_storage: 'granted' });
  else if (!c) $('#consent').hidden = false;
}

/* ---------- 카드 / 공통 조각 ---------- */
const card = r => `<button class="cd" data-a="open" data-id="${r.recipe_id}"><div class="em" style="--h:${HUE[r.category] || 150}">${esc(r.emoji)}</div><h3>${esc(r.title)}</h3><p>${esc(r.category)} · ${r.cook_min}분 · ${esc(r.level)}</p>${r.pct !== undefined ? `<span class="bar"><i style="width:${r.pct}%"></i></span><small>${r.pct}% 보유${r.missing.length ? ' · 부족 ' + esc(r.missing.slice(0, 3).join(', ')) : ' · 바로 만들 수 있어요'}</small>` : ''}${r.reason ? `<small>${esc(r.reason)}</small>` : ''}</button>`;
async function draw(id, cfg) {
  await loadScript(CHART_JS);
  const el = document.getElementById(id); if (!el) return;
  window.Chart.defaults.color = getComputedStyle(document.body).color;
  charts.push(new window.Chart(el, cfg));
}
const cv = (id, title) => `<div class="cv"><b>${title}</b><canvas id="${id}"></canvas></div>`;

/* ---------- 화면(뷰) ---------- */
const V = {
  async home() {
    S.after = loadGrid;
    return `<h2>오늘 뭐 해먹지?</h2><div class="fl"><input type="search" data-a="q" maxlength="30" placeholder="레시피·재료 검색" value="${esc(S.q)}" aria-label="검색"><select data-a="cat" aria-label="분류"><option value="">전체 분류</option>${Object.keys(HUE).map(c => `<option ${S.cat === c ? 'selected' : ''}>${c}</option>`).join('')}</select><select data-a="tm" aria-label="조리 시간">${[[0, '시간 무관'], [15, '15분 이내'], [30, '30분 이내']].map(([v, n]) => `<option value="${v}" ${S.tm == v ? 'selected' : ''}>${n}</option>`).join('')}</select></div>${S.u ? '<p class="sub">내 알레르기·식단 설정이 자동으로 적용돼요.</p>' : ''}<div id="g"></div>`;
  },
  async fridge() {
    if (!S.u) return gate('냉장고는 로그인 후 사용할 수 있어요');
    const [fr, mt] = await Promise.all([api('/api/me/fridge'), api('/api/me/match')]); S.fr = fr;
    return `<h2>냉장고 식재료</h2><form data-f="fr" class="row"><input name="i" maxlength="30" required placeholder="예: 달걀" aria-label="재료 이름"><button class="bt">추가</button><button type="button" class="bt o" data-a="photo">📷 사진으로 추가</button></form><input type="file" id="ph" accept="image/*" hidden><div class="chips">${fr.map(i => `<span class="ch on">${esc(i)}<button class="rm" data-a="rmf" data-id="${esc(i)}" aria-label="${esc(i)} 삭제">×</button></span>`).join('') || '<span class="sub">재료를 추가하면 만들 수 있는 요리를 찾아드려요</span>'}</div><p class="sub">자주 쓰는 재료</p><div class="chips">${QF.filter(i => !fr.includes(i)).map(i => `<button class="ch" data-a="qf" data-id="${i}">+ ${i}</button>`).join('')}</div>${fr.length ? `<h3>만들 수 있는 요리 (재료 일치율 순)</h3><div class="gr">${mt.map(card).join('')}</div>` : ''}`;
  },
  async ai() {
    if (!S.u) return gate('맞춤 추천은 로그인 후 사용할 수 있어요');
    const p = S.prof = await api('/api/me/profile');
    return `<h2>맞춤 식단 추천</h2><p class="sub">내 식습관·알레르기·냉장고·요리 기록을 AI가 함께 보고 3일 식단을 짜줘요.</p><div class="box">식단 <b>${esc(p.diet)}</b> · 알레르기 ${p.allergies.length ? esc(p.allergies.join(', ')) : '없음'} · 선호 ${p.cuisines.length ? esc(p.cuisines.join(', ')) : '전체'} <button class="bt o s" data-a="prof">수정</button></div><div class="row"><button class="bt" data-a="plan">✨ AI 식단 만들기</button></div><p class="sub">※ 알레르기는 항상 제외돼요. 다만 레시피 수가 부족하면 식단·선호 요리와 관련 없는 레시피가 출력될 수 있습니다.</p><div id="plan"></div>`;
  },
  async list() {
    if (!S.u) return gate('장보기 목록은 로그인 후 사용할 수 있어요');
    const items = await api('/api/me/list'), g = {};
    items.forEach(x => { const k = Object.keys(GR).find(k => GR[k].includes(x.name)) || '양념·기타'; (g[k] = g[k] || []).push(x); });
    return `<h2>스마트 장보기</h2><p class="sub">냉장고에 있는 재료는 자동으로 빼고, 같은 재료는 한 번만 담고, 코너별로 묶어줘요.</p><form data-f="ls" class="row"><input name="n" maxlength="30" required placeholder="직접 추가" aria-label="항목"><button class="bt">추가</button></form>${Object.keys(g).map(k => `<h3>${k}</h3>` + g[k].map(x => `<div class="it"><input type="checkbox" id="l${x.item_id}" data-a="tg" data-id="${x.item_id}" ${x.done === 'Y' ? 'checked' : ''}><label for="l${x.item_id}" style="flex:1;${x.done === 'Y' ? 'text-decoration:line-through;color:var(--sub)' : ''}">${esc(x.name)}</label><button class="rm" data-a="rml" data-id="${x.item_id}" aria-label="삭제">×</button></div>`).join('')).join('') || '<p class="empty">목록이 비어 있어요. 레시피에서 부족한 재료를 담아보세요.</p>'}${items.some(x => x.done === 'Y') ? '<div class="row"><button class="bt" data-a="tofr">구매한 재료를 냉장고에 넣기</button></div>' : ''}<h3>🗺 근처 마트 찾기</h3><form data-f="map" class="row"><input name="a" maxlength="20" required placeholder="동네 이름 (예: 역삼동)" aria-label="동네"><button class="bt">찾기</button></form><div id="map" hidden></div><div id="places"></div>`;
  },
  async book() {
    if (!S.u) return gate('쿡북은 로그인 후 볼 수 있어요');
    const s = await api('/api/me/stats'), n = s.weekDone;
    S.after = async () => {
      if (s.monthly.length) await draw('c1', { type: 'bar', data: { labels: s.monthly.map(x => x.m), datasets: [{ label: '요리 횟수', data: s.monthly.map(x => x.n) }] }, options: { plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } } });
      if (s.byCat.length) await draw('c2', { type: 'doughnut', data: { labels: s.byCat.map(x => x.c), datasets: [{ data: s.byCat.map(x => x.n) }] } });
      if (s.weekly.length) await draw('c3', { type: 'line', data: { labels: s.weekly.map(x => x.w), datasets: [{ label: '주별 요리 횟수', data: s.weekly.map(x => x.n), tension: .3 }] }, options: { plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } } });
    };
    return `<h2>${esc(S.u.name)}의 쿡북</h2><div class="box"><b>이번 주 챌린지 · 20분 이내 요리 3가지 인증</b><div class="prog" style="margin:8px 0"><i style="width:${Math.min(100, n / 3 * 100)}%"></i></div>${n}/3 완료${n >= 3 ? ' 🎉 달성!' : ''}</div><h3>뱃지</h3><div class="chips">${[['🥄', '첫 요리', s.cooks >= 1], ['🔥', '요리 5회', s.cooks >= 5], ['🏆', '주간 챌린지', n >= 3], ['💬', '첫 리뷰', s.reviews >= 1], ['🍳', '요리 10회', s.cooks >= 10], ['📸', '사진 인증', (s.recent || []).some(x => x.has_photo)]].map(([i, t, o]) => `<span class="ch ${o ? 'on' : ''}" style="${o ? '' : 'opacity:.5'}">${i} ${t}</span>`).join('')}</div>${s.cooks ? cv('c1', '월별 요리 횟수') + cv('c2', '요리 분류 비율') + cv('c3', '주차별 요리 추이') : '<p class="sub">요리를 완주하면 그래프가 채워져요.</p>'}<h3>요리 기록 (${s.cooks})</h3>${s.recent.map(logItem).join('') || '<p class="sub">아직 완주한 요리가 없어요.</p>'}<h3>계정</h3><div class="row"><button class="bt o s" data-a="prof">식습관 수정</button><button class="bt o s" data-a="del">내 데이터 삭제</button></div>`;
  },
  async feed() {
    const [fd, top] = await Promise.all([api('/api/recipes/feed/recent'), api('/api/recipes/stats/top')]);
    if (top.length) S.after = () => draw('c4', { type: 'bar', data: { labels: top.map(x => x.title), datasets: [{ label: '리뷰 수', data: top.map(x => x.cnt) }] }, options: { indexAxis: 'y', plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true, ticks: { precision: 0 } } } } });
    return `<h2>커뮤니티</h2>${top.length ? cv('c4', '리뷰가 많은 레시피 TOP 5') : ''}<h3>최근 요리 인증</h3>${fd.map(p => `<div class="box"><b>${esc(p.name)}</b> <span class="sub">${esc(p.emoji)} ${esc(p.title)} 완주 · ${esc(p.d)}</span><p style="margin:4px 0 0">${esc(p.note || '완주했어요!')}</p>${p.has_photo ? '<img class="cp" loading="lazy" src="/api/recipes/log-photo/' + Number(p.log_id) + '" alt="요리 인증 사진">' : ''}</div>`).join('') || '<p class="empty">아직 인증이 없어요. 첫 번째 주인공이 되어보세요!</p>'}`;
  }
};
async function render() {
  charts.forEach(c => c.destroy()); charts = []; S.after = null;
  $('#nav').innerHTML = TABS.map(([k, n]) => `<button class="tb" data-a="tab" data-id="${k}" ${S.v === k ? 'aria-current="page"' : ''}>${n}</button>`).join('');
  $('#us').innerHTML = S.u ? `<span class="sub">${esc(S.u.name)}님</span> <button class="bt s" data-a="rnew">레시피 등록</button> <button class="bt o s" data-a="my">마이페이지</button> <a class="bt o s" href="/auth/logout" style="text-decoration:none">로그아웃</a>` : '<button class="bt s" data-a="login">로그인</button>';
  const app = $('#app'), v = S.v; app.innerHTML = '<p class="empty">불러오는 중…</p>';
  try {
    const h = await V[v](); if (S.v !== v) return; app.innerHTML = h;
    if (S.after) await S.after();
  } catch (e) { if (S.v === v) app.innerHTML = e.message === 'login' ? gate('로그인이 필요해요') : `<p class="empty">${esc(e.message || '오류가 발생했어요')}</p>`; }
}
async function loadGrid() {
  const p = new URLSearchParams({ q: S.q, cat: S.cat, max: S.tm });
  const list = await api('/api/recipes?' + p), g = $('#g'); if (!g) return;
  g.innerHTML = list.length ? `<div class="gr">${list.map(card).join('')}</div>` : '<p class="empty">조건에 맞는 레시피가 없어요. 검색어나 필터를 바꿔보세요.</p>';
}

/* ---------- 로그인 (SFR-001) / 프로필 (SFR-002) ---------- */
function login(tab) {
  const p = S.cfg.providers, reg = tab === 'reg';
  modal(X + `<h2>${reg ? '이메일로 가입' : '로그인'}</h2>${p.google || p.naver || p.kakao ? `${p.google ? '<a class="pv go" href="/auth/google">구글로 시작하기</a>' : ''}${p.naver ? '<a class="pv n" href="/auth/naver">네이버로 시작하기</a>' : ''}${p.kakao ? '<a class="pv k" href="/auth/kakao">카카오로 시작하기</a>' : ''}<p class="sub" style="text-align:center">또는 이메일 계정으로</p>` : ''}${reg ? `<form data-f="reg"><div class="row"><input name="id" required minlength="4" maxlength="50" placeholder="아이디 (영문·숫자 4자 이상)" aria-label="아이디" autocomplete="username"></div><div class="row"><input name="pw" type="password" required minlength="8" maxlength="72" placeholder="비밀번호 (8자 이상)" aria-label="비밀번호" autocomplete="new-password"></div><div class="row"><input name="name" required maxlength="20" placeholder="이름(닉네임)" aria-label="이름"></div><label class="sub"><input type="checkbox" name="agree" required> 이용약관과 개인정보 수집에 동의합니다</label><div class="row"><button class="bt">가입하기</button><button type="button" class="bt o" data-a="authtab" data-id="login">로그인으로</button></div></form>` : `<form data-f="login"><div class="row"><input name="id" required maxlength="50" placeholder="아이디" aria-label="아이디" autocomplete="username"></div><div class="row"><input name="pw" type="password" required maxlength="72" placeholder="비밀번호" aria-label="비밀번호" autocomplete="current-password"></div><div class="row"><button class="bt">로그인</button><button type="button" class="bt o" data-a="authtab" data-id="reg">가입하기</button></div></form>`}`);
}
function onboard() {
  const p = S.prof || { diet: '일반', allergies: [], cuisines: [] };
  modal(X + `<h2>내 식습관 설정</h2><form data-f="ob"><h3>식단</h3><div class="chips">${['일반', '채식', '다이어트', '저염'].map(d => `<label class="ch"><input type="radio" name="d" value="${d}" ${p.diet === d ? 'checked' : ''}>${d}</label>`).join('')}</div><h3>알레르기 (해당 레시피는 자동으로 숨겨요)</h3><div class="chips">${['달걀', '우유', '밀', '대두', '새우', '땅콩'].map(a => `<label class="ch"><input type="checkbox" name="al" value="${a}" ${p.allergies.includes(a) ? 'checked' : ''}>${a}</label>`).join('')}</div><h3>좋아하는 요리</h3><div class="chips">${Object.keys(HUE).map(a => `<label class="ch"><input type="checkbox" name="cu" value="${a}" ${p.cuisines.includes(a) ? 'checked' : ''}>${a}</label>`).join('')}</div><div class="row"><button class="bt">저장</button></div></form>`);
}
async function afterLogin(method) {
  await loadSession(); closeM(); track('login', { method }); S.v = 'home'; await render();
  if (S.prof && !S.prof.onboarded) onboard();
}
async function loadSession() {
  const s = await fetch('/auth/session').then(r => r.json()).catch(() => ({ loggedIn: false }));
  S.u = s.loggedIn ? { id: s.id, name: s.name } : null;
  if (S.u) { [S.prof, S.fr] = await Promise.all([api('/api/me/profile').catch(() => null), api('/api/me/fridge').catch(() => [])]); }
  else { S.prof = null; S.fr = []; }
}

/* ---------- 레시피 상세 / 리뷰 (SFR-003, 009) ---------- */
function detail(r) {
  S.cur = r; track('view_item', { item_name: r.title });
  const warn = S.prof ? r.allergens.filter(a => S.prof.allergies.includes(a)) : [];
  const avg = r.reviews.length ? (r.reviews.reduce((a, x) => a + x.score, 0) / r.reviews.length).toFixed(1) : '-';
  modal(X + `<h2>${esc(r.emoji)} ${esc(r.title)}</h2><p class="sub">${esc(r.category)} · ${r.cook_min}분 · ${esc(r.level)} · ★${avg} (${r.reviews.length})</p>${warn.length ? `<p class="warn">⚠ 설정한 알레르기 성분(${esc(warn.join(', '))})이 들어 있어요</p>` : ''}<h3>재료</h3><div class="chips">${r.ings.map(i => `<span class="ch ${S.fr.includes(i) ? 'on' : ''}">${esc(i)}</span>`).join('')}</div><p class="sub">초록색은 냉장고에 있는 재료 · 알레르기 성분: ${esc(r.allergens.join(', ') || '없음')}</p><div class="row"><button class="bt" data-a="cook" data-id="${r.recipe_id}">요리 시작</button><button class="bt o" data-a="tolist" data-id="${r.recipe_id}">부족한 재료 담기</button></div>${r.dist.length ? cv('c5', '별점 분포') : ''}<h3>리뷰</h3>${r.reviews.map(x => `<div class="rv"><b>${esc(x.name)}</b> ${'★'.repeat(x.score)} <span class="sub">${esc(x.d)}</span><br>${esc(x.comment)}</div>`).join('') || '<p class="sub">첫 리뷰를 남겨보세요</p>'}<form data-f="rv" class="row"><select name="s" aria-label="별점">${[5, 4, 3, 2, 1].map(n => `<option value="${n}">${'★'.repeat(n)}</option>`).join('')}</select><input name="c" maxlength="120" required placeholder="한 줄 리뷰" aria-label="리뷰"><button class="bt">등록</button></form>`);
  if (r.dist.length) { const d = [1, 2, 3, 4, 5].map(k => (r.dist.find(x => x.score === k) || { n: 0 }).n); draw('c5', { type: 'bar', data: { labels: ['1점', '2점', '3점', '4점', '5점'], datasets: [{ data: d }] }, options: { plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } } }).catch(() => { }); }
}

/* ---------- 조리 모드: 단계·타이머·음성·AI 질문 (SFR-006) ---------- */
const fmt = s => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
function cookView() {
  const r = C.r, st = r.steps[C.i], last = C.i === r.steps.length - 1;
  modal(X + `<h2>${esc(r.emoji)} ${esc(r.title)}</h2><div class="prog"><i style="width:${(C.i + 1) / r.steps.length * 100}%"></i></div><p class="sub">${C.i + 1} / ${r.steps.length} 단계</p><p class="big">${esc(st.content)}</p>${st.timer_sec ? `<div class="tm" id="tm">${fmt(st.timer_sec)}</div><button class="bt o" data-a="tmr">⏱ 타이머 시작</button>` : ''}<div class="row"><button class="bt o" data-a="pv" ${C.i ? '' : 'disabled'}>이전</button><button class="bt" data-a="nx">${last ? '완주 인증하기' : '다음'}</button></div><div class="row"><button class="bt o s" data-a="say">🔊 읽어주기</button><button class="bt o s" data-a="mic">🎙 음성 명령</button></div><form data-f="ask" class="row"><input name="q" maxlength="200" required placeholder="🤖 궁금한 점 (예: 우유 대신 뭘 써요?)" aria-label="질문"><button class="bt s">질문</button></form><p class="sub" id="ans"></p>`);
}
function step(d) {
  clearInterval(T); T = null;
  if (C.i + d >= C.r.steps.length) {
    const r = C.r;
    modal(X + `<h2>🎉 ${esc(r.title)} 완주!</h2><form data-f="done"><label class="sub" for="nt">오늘의 요리 메모 (커뮤니티에 함께 공개돼요)</label><textarea id="nt" name="n" maxlength="150" rows="3" style="width:100%"></textarea><div class="row"><button class="bt">인증하고 쿡북에 저장</button></div></form>`); return;
  }
  C.i = Math.max(0, C.i + d); cookView(); if (rec) say(C.r.steps[C.i].content);
}
function tmr() {
  clearInterval(T); let left = C.r.steps[C.i].timer_sec; if (!left) return;
  T = setInterval(() => { left--; const e = $('#tm'); if (e) e.textContent = left > 0 ? fmt(left) : '완료!'; if (left <= 0) { clearInterval(T); say('타이머가 끝났어요'); } }, 1000);
}
function mic() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return toast('이 브라우저는 음성 인식을 지원하지 않아요');
  if (rec) { rec.onend = null; try { rec.stop(); } catch (e) { } rec = null; return toast('음성 명령을 껐어요'); }
  rec = new SR(); rec.lang = 'ko-KR'; rec.continuous = true;
  rec.onresult = ev => { if (!C) return; const t = ev.results[ev.results.length - 1][0].transcript; if (/다음/.test(t)) step(1); else if (/이전/.test(t)) step(-1); else if (/타이머/.test(t)) tmr(); else if (/읽어/.test(t)) say(C.r.steps[C.i].content); };
  rec.onend = () => { if (rec && C) try { rec.start(); } catch (e) { } };
  try { rec.start(); toast('"다음", "이전", "타이머", "읽어줘"라고 말해보세요'); } catch (e) { rec = null; }
}

/* ---------- 지도 (SFR-010 연계) · Leaflet + OpenStreetMap (키 불필요) ---------- */
let martMap = null;
function loadCss(href) {
  if (document.querySelector('link[href="' + href + '"]')) return;
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; document.head.appendChild(l);
}
async function showMarts(area) {
  const list = await api('/api/places?q=' + encodeURIComponent(area + ' 마트'));
  $('#places').innerHTML = list.length ? list.map(p => `<div class="it"><p><b>${esc(p.name)}</b><br><span class="sub">${esc(p.address)}</span></p></div>`).join('') : '<p class="sub">검색 결과가 없어요</p>';
  track('view_map', { area });
  const el = $('#map');
  if (martMap) { try { martMap.remove(); } catch (e) {} martMap = null; }
  if (!list.length) { el.hidden = true; return; }
  loadCss('https://unpkg.com/leaflet@1.9.4/dist/leaflet.css');
  if (!window.L) await loadScript('https://unpkg.com/leaflet@1.9.4/dist/leaflet.js');
  el.hidden = false; el.style.height = '280px'; el.style.margin = '8px 0'; el.style.borderRadius = '12px';
  const L = window.L;
  martMap = L.map(el).setView([list[0].lat, list[0].lng], 15);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, referrerPolicy: 'strict-origin-when-cross-origin', attribution: '&copy; OpenStreetMap' }).addTo(martMap);
  const pts = list.map(p => {
    L.marker([p.lat, p.lng]).addTo(martMap).bindPopup(esc(p.name));
    return [p.lat, p.lng];
  });
  if (pts.length > 1) martMap.fitBounds(pts, { padding: [30, 30], maxZoom: 16 });
}

/* ---------- 냉장고 사진 (SFR-004) ---------- */
function shrink(file) {
  return new Promise((ok, no) => {
    const img = new Image(), u = URL.createObjectURL(file);
    img.onload = () => { const k = Math.min(1, 1024 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = img.width * k; c.height = img.height * k; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u); ok(c.toDataURL('image/jpeg', 0.8)); };
    img.onerror = () => no(new Error('이미지를 읽지 못했어요')); img.src = u;
  });
}

/* ---------- 이벤트 ---------- */
const A = {
  bk(id, b, e) { if (e.target === b) closeM(); }, x: closeM,
  tab(id) { S.v = id; return render(); },
  async open(id) { detail(await api('/api/recipes/' + id)); },
  login() { login(); }, authtab(id) { login(id); },
  async prof() { if (!S.u) return login(); S.prof = await api('/api/me/profile'); onboard(); },
  del() { modal(X + '<h2>내 데이터를 삭제할까요?</h2><p class="sub">계정, 식습관, 냉장고, 쿡북, 장보기 목록이 모두 삭제되며 되돌릴 수 없어요.</p><div class="row"><button class="bt" data-a="del2">삭제</button><button class="bt o" data-a="x">취소</button></div>'); },
  async del2() { await api('/api/me', undefined, 'DELETE'); S.u = null; S.fr = []; S.prof = null; closeM(); S.v = 'home'; await render(); toast('삭제했어요'); },
  async qf(id) { await api('/api/me/fridge', { name: id }); await render(); },
  async rmf(id) { await api('/api/me/fridge/' + encodeURIComponent(id), undefined, 'DELETE'); await render(); },
  photo() { $('#ph').click(); },
  async plan() {
    const box = $('#plan'); box.innerHTML = '<p class="sub">AI가 식단을 고르는 중… (몇 초 걸려요)</p>'; track('ai_plan');
    const [plan, all] = await Promise.all([api('/api/ai/plan', {}), api('/api/recipes')]);
    const by = Object.fromEntries(all.map(r => [r.recipe_id, r]));
    S.plan = plan.filter(x => by[x.recipe_id]);
    box.innerHTML = S.plan.length ? S.plan.map(x => `<h3>${esc(x.day || '추천')} 메뉴</h3><div class="gr">${card({ ...by[x.recipe_id], reason: x.reason })}</div>`).join('') + '<div class="row"><button class="bt" data-a="toplan">3일 식단 재료 장보기에 담기</button></div>' : '<p class="sub">추천할 메뉴를 찾지 못했어요. 설정을 확인해 주세요.</p>';
    if (S.plan.length && S.plan.length < 3) box.insertAdjacentHTML('beforeend', all.length < 3
      ? '<p class="sub">부합하는 카테고리에 레시피 수가 부족합니다. (내 알레르기·식단에 맞는 레시피가 ' + all.length + '개예요)</p>'
      : '<p class="sub">AI가 3일치를 모두 채우지 못했어요. 다시 만들어 보세요.</p>');
    if (S.plan.length && S.plan.length < 3) box.insertAdjacentHTML('beforeend', all.length < 3
      ? '<p class="sub">부합하는 카테고리에 레시피 수가 부족합니다. (내 알레르기·식단에 맞는 레시피가 ' + all.length + '개예요)</p>'
      : '<p class="sub">AI가 3일치를 모두 채우지 못했어요. 다시 만들어 보세요.</p>');
  },
  async toplan() { const r = await api('/api/me/list/from-recipes', { recipe_ids: S.plan.map(x => x.recipe_id) }); track('add_to_list', { count: r.added }); toast(r.added ? r.added + '개 재료를 장보기에 담았어요' : '필요한 재료가 모두 있어요'); },
  async tolist(id) { if (!S.u) return login(); const r = await api('/api/me/list/from-recipes', { recipe_ids: [+id] }); track('add_to_list', { count: r.added }); toast(r.added ? r.added + '개 재료를 장보기에 담았어요' : '필요한 재료가 모두 냉장고에 있어요'); },
  async tg(id) { await api('/api/me/list/' + id, {}, 'PATCH'); await render(); },
  async rml(id) { await api('/api/me/list/' + id, undefined, 'DELETE'); await render(); },
  async tofr() { await api('/api/me/list/to-fridge', {}); await render(); toast('냉장고에 넣었어요'); },
  cook(id) { if (!S.u) return login(); if (!S.cur || S.cur.recipe_id != id) return; const r = S.cur; closeM(); C = { r, i: 0 }; track('cook_start', { recipe_id: r.recipe_id }); cookView(); },
  nx() { step(1); }, pv() { step(-1); }, tmr, say() { say(C.r.steps[C.i].content); }, mic,
  gaY() { ls.set('ga', 'Y'); if (window.gtag) gtag('consent', 'update', { analytics_storage: 'granted' }); $('#consent').hidden = true; },
  gaN() { ls.set('ga', 'N'); $('#consent').hidden = true; }
};
const F = {
  async login(d) { await api('/auth/login', { id: d.get('id'), pw: d.get('pw') }); await afterLogin('email'); },
  async reg(d) { await api('/auth/register', { id: d.get('id'), pw: d.get('pw'), name: d.get('name'), agree: d.get('agree') === 'on' }); await afterLogin('email'); },
  async ob(d) { await api('/api/me/profile', { diet: d.get('d') || '일반', allergies: d.getAll('al'), cuisines: d.getAll('cu') }, 'PUT'); S.prof = await api('/api/me/profile'); closeM(); toast('설정을 저장했어요'); await render(); },
  async fr(d) { await api('/api/me/fridge', { name: d.get('i') }); await render(); const n = $('[name=i]'); if (n) n.focus(); },
  async ls(d) { await api('/api/me/list', { name: d.get('n') }); await render(); },
  async map(d) { await showMarts(String(d.get('a')).trim()); },
  async rv(d) { const id = S.cur.recipe_id; await api('/api/recipes/' + id + '/reviews', { score: +d.get('s'), comment: d.get('c') }); detail(await api('/api/recipes/' + id)); toast('리뷰를 등록했어요'); },
  async ask(d) { const a = $('#ans'); a.textContent = '생각 중…'; const r = await api('/api/ai/ask', { recipe_id: C.r.recipe_id, step: C.i + 1, question: d.get('q') }); a.textContent = r.answer; say(r.answer); },
  async done(d) {
    const r = C.r; await api('/api/me/cook', { recipe_id: r.recipe_id, note: d.get('n'), photo: await cookPhoto() }); track('cook_complete', { recipe_id: r.recipe_id });
    closeM(); S.v = 'book'; await render();
    const s = await api('/api/me/stats'); if (s.weekDone === 3) track('challenge_done'); toast(s.weekDone >= 3 ? '🏆 주간 챌린지 달성!' : '🥄 요리 인증 완료!');
  },
  async ph(d) { const names = d.getAll('p'); if (names.length) { await api('/api/me/fridge', { names }); toast(names.length + '개 재료를 냉장고에 넣었어요'); } closeM(); await render(); }
};
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return; const f = A[b.dataset.a]; if (f) run(() => f(b.dataset.id, b, e)); });
document.addEventListener('submit', e => { e.preventDefault(); const f = F[e.target.dataset.f]; if (f) run(() => f(new FormData(e.target))); });
document.addEventListener('input', e => { if (e.target.dataset.a === 'q') { const v = e.target.value.trim().slice(0, 30); clearTimeout(DB); DB = setTimeout(() => { S.q = v; run(loadGrid); }, 200); } });
document.addEventListener('change', e => {
  const a = e.target.dataset.a;
  if (a === 'cat' || a === 'tm') { S[a] = a === 'tm' ? +e.target.value : e.target.value; run(loadGrid); }
  if (e.target.id === 'ph' && e.target.files[0]) run(async () => {
    toast('AI가 사진을 보는 중…'); const img = await shrink(e.target.files[0]); track('ai_photo');
    const items = await api('/api/ai/fridge-photo', { image: img });
    modal(X + `<h2>인식된 재료</h2><p class="sub">냉장고에 넣을 재료를 확인하세요.</p><form data-f="ph"><div class="chips">${items.map(i => `<label class="ch"><input type="checkbox" name="p" value="${esc(i)}" checked>${esc(i)}</label>`).join('') || '<span class="sub">인식된 재료가 없어요</span>'}</div><div class="row"><button class="bt">선택한 재료 넣기</button></div></form>`);
  });
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeM(); });

/* ---------- 시작 ---------- */
(async function start() {
  try { S.cfg = await fetch('/api/config').then(r => r.json()); } catch (e) { }
  initGA(S.cfg.gaId);
  await loadSession();
  if (new URLSearchParams(location.search).get('login') === 'fail') toast('로그인에 실패했어요. 다시 시도해 주세요.');
  await render();
  if (S.u && S.prof && !S.prof.onboarded) onboard();
})();

/* 로고: 키보드로도 첫 화면 이동 */
(() => {
  const lg = document.querySelector('.logo[data-a]');
  if (lg) lg.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); lg.click(); }
  });
})();

/* ---------- 마이페이지 ---------- */
V.my = async function () {
  if (!S.u) return gate('마이페이지는 로그인 후 사용할 수 있어요');
  const [s, fr, ls] = await Promise.all([api('/api/me/stats'), api('/api/me/fridge'), api('/api/me/list')]);
  const p = S.prof || {}, al = p.allergies || [], cu = p.cuisines || [];
  const fn = Array.isArray(fr) ? fr.length : 0;
  const left = Array.isArray(ls) ? ls.filter(x => x.done !== 'Y').length : 0;
  const n = s.weekDone || 0;
  const stat = (t, v) => `<div class="box" style="flex:1;min-width:90px;text-align:center"><div style="font-size:24px;font-weight:700">${v}</div><span class="sub">${t}</span></div>`;
  return `<h2>👤 ${esc(S.u.name)}님의 마이페이지</h2>
<h3>내 활동</h3>
<div class="row" style="gap:8px;flex-wrap:wrap">${stat('요리 완주', s.cooks || 0)}${stat('작성한 리뷰', s.reviews || 0)}${stat('냉장고 재료', fn)}${stat('장보기 남음', left)}</div>
<div class="box"><b>이번 주 챌린지 · 20분 이내 요리 3가지 인증</b><div class="prog" style="margin:8px 0"><i style="width:${Math.min(100, n / 3 * 100)}%"></i></div>${n}/3 완료${n >= 3 ? ' 🎉 달성!' : ''}</div>
<h3>내 식습관</h3>
<div class="box">식단 <b>${esc(p.diet || '미설정')}</b> · 알레르기 ${al.length ? esc(al.join(', ')) : '없음'} · 선호 ${cu.length ? esc(cu.join(', ')) : '전체'} <button class="bt o s" data-a="prof">수정</button></div>
<h3>바로가기</h3>
<div class="row" style="gap:8px;flex-wrap:wrap"><button class="bt o s" data-a="tab" data-id="book">내 쿡북</button><button class="bt o s" data-a="tab" data-id="fridge">냉장고</button><button class="bt o s" data-a="tab" data-id="list">장보기</button><button class="bt o s" data-a="tab" data-id="feed">커뮤니티</button></div>
<h3>최근 요리 기록</h3>
${(s.recent || []).slice(0, 5).map(x => `<div class="it"><span style="font-size:28px">${esc(x.emoji)}</span><p><b>${esc(x.title)}</b> <span class="sub">${esc(x.d)}</span><br>${esc(x.note || '메모 없음')}</p></div>`).join('') || '<p class="sub">아직 완주한 요리가 없어요.</p>'}
<h3>계정</h3>
<div class="row"><a class="bt o s" href="/auth/logout" style="text-decoration:none">로그아웃</a><button class="bt o s" data-a="del">내 데이터 삭제</button></div>`;
};
document.addEventListener('click', e => {
  if (e.target.closest('[data-a="my"]')) { S.v = 'my'; window.scrollTo(0, 0); render(); }
});

/* ---------- 레시피 등록 (일반 사용자) ---------- */
function recForm(r) {
  const edit = !!(r && r.recipe_id), cats = Object.keys(HUE);
  const tg = r && r.diet_tags ? String(r.diet_tags).split(',') : [];
  const stepText = r && r.steps ? r.steps.map(s => s.content + (s.timer_sec > 0 ? ' | ' + Math.max(1, Math.round(s.timer_sec / 60)) : '')).join('\n') : '';
  modal(X + `<h2>${edit ? '레시피 수정' : '레시피 등록'}</h2>
<form data-f="rsave">
<input type="hidden" name="id" value="${edit ? Number(r.recipe_id) : ''}">
<div class="row"><input name="title" required maxlength="100" placeholder="레시피 이름" aria-label="레시피 이름" value="${esc(r ? r.title : '')}"><input name="emoji" maxlength="4" placeholder="🍽" aria-label="이모지" style="max-width:70px" value="${esc(r ? r.emoji : '')}"></div>
<div class="row"><select name="category" aria-label="분류">${cats.map(c => `<option ${r && r.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select><select name="level" aria-label="난이도">${['쉬움', '보통'].map(l => `<option ${r && r.level === l ? 'selected' : ''}>${l}</option>`).join('')}</select><input name="cook_min" type="number" min="1" max="600" required placeholder="조리 시간(분)" aria-label="조리 시간" value="${r ? Number(r.cook_min) : ''}"></div>
<div class="chips"><label class="ch"><input type="checkbox" name="tags" value="채식" ${tg.includes('채식') ? 'checked' : ''}>채식</label><label class="ch"><input type="checkbox" name="tags" value="다이어트" ${tg.includes('다이어트') ? 'checked' : ''}>다이어트</label></div>
<div class="row"><textarea name="intro" maxlength="2000" rows="2" placeholder="한 줄 소개 (선택)" aria-label="소개" style="width:100%">${esc(r ? r.intro : '')}</textarea></div>
<div class="row"><textarea name="ings" required rows="2" placeholder="재료를 쉼표로 구분해 주세요 (예: 달걀, 대파, 소금)" aria-label="재료" style="width:100%">${esc(r && r.ings ? r.ings.join(', ') : '')}</textarea></div>
<div class="row"><textarea name="steps" required rows="6" placeholder="조리 순서를 한 줄에 하나씩 적어 주세요.&#10;타이머가 필요하면 줄 끝에 ' | 5' (5분)처럼 적어요." aria-label="조리 순서" style="width:100%">${esc(stepText)}</textarea></div>
<p class="sub">알레르기 표시는 재료를 보고 자동으로 붙어요. 고기·해산물 재료가 있으면 채식 표시는 자동으로 빠져요. 재료 이름은 '대파', '달걀'처럼 간단히 적으면 냉장고 재료와 잘 맞아요.</p>
<div class="row"><button class="bt">${edit ? '수정 완료' : '등록하기'}</button></div></form>`);
}
A.rnew = () => { if (!S.u) return login(); recForm(null); };
A.redit = async id => { recForm(await api('/api/my-recipes/' + encodeURIComponent(id))); };
A.rdel = async id => {
  if (!confirm('이 레시피를 삭제할까요?')) return;
  await api('/api/my-recipes/' + encodeURIComponent(id) + '/delete', {});
  toast('삭제했어요'); await render();
};
F.rsave = async fd => {
  const id = fd.get('id');
  const steps = String(fd.get('steps') || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => {
    const m = l.match(/^(.*?)\s*\|\s*(\d{1,3})$/);
    return m && m[1] ? { content: m[1], timer_sec: (+m[2]) * 60 } : { content: l, timer_sec: 0 };
  });
  const body = {
    title: fd.get('title'), emoji: fd.get('emoji'), category: fd.get('category'), level: fd.get('level'),
    cook_min: fd.get('cook_min'), intro: fd.get('intro'), diet_tags: fd.getAll('tags'),
    ings: String(fd.get('ings') || '').split(/[,\n]/).map(x => x.trim()).filter(Boolean), steps
  };
  await api(id ? '/api/my-recipes/' + encodeURIComponent(id) + '/update' : '/api/my-recipes', body);
  closeM(); toast(id ? '레시피를 수정했어요' : '레시피를 등록했어요'); track(id ? 'recipe_edit' : 'recipe_add'); await render();
};

// 마이페이지에 "내가 등록한 레시피" 섹션 추가
const _myBase = V.my;
V.my = async function () {
  const h = await _myBase();
  if (!S.u) return h;
  const list = await api('/api/my-recipes').catch(() => []);
  const sec = '<h3>내가 등록한 레시피</h3><div class="row"><button class="bt s" data-a="rnew">+ 레시피 등록</button></div>' +
    (list.map(x => `<div class="it"><span style="font-size:28px">${esc(x.emoji)}</span><p style="flex:1"><b>${esc(x.title)}</b> <span class="sub">${esc(x.category)} · ${Number(x.cook_min)}분</span></p><button class="bt o s" data-a="redit" data-id="${Number(x.recipe_id)}">수정</button> <button class="bt o s" data-a="rdel" data-id="${Number(x.recipe_id)}">삭제</button></div>`).join('') || '<p class="sub">아직 등록한 레시피가 없어요.</p>');
  const mark = '<h3>바로가기</h3>';
  return h.includes(mark) ? h.replace(mark, () => sec + mark) : h + sec;
};

/* ---------- 냉장고 매칭 그래프 ---------- */
const _fridgeBase = V.fridge;
V.fridge = async function () {
  const h = await _fridgeBase();
  if (!S.u) return h;
  let rows = [];
  try { rows = await api('/api/insights/fridge-match'); } catch (e) { return h; }
  const head = '<h3>📊 내 냉장고로 만들 수 있는 요리</h3>';
  if (!rows.length) return h + head + '<p class="sub">냉장고에 재료를 넣으면, 지금 가진 재료로 얼마나 만들 수 있는지 그래프로 보여줘요.</p>';
  const prev = S.after;
  S.after = async () => {
    if (prev) await prev();
    const cut = t => (t.length > 12 ? t.slice(0, 12) + '…' : t);
    await draw('cm', {
      type: 'bar',
      data: {
        labels: rows.map(r => cut(r.emoji + ' ' + r.title)),
        datasets: [
          { label: '있는 재료', data: rows.map(r => r.have), backgroundColor: '#5b9a6b' },
          { label: '부족한 재료', data: rows.map(r => r.total - r.have), backgroundColor: '#d9d9d9' }
        ]
      },
      options: {
        indexAxis: 'y',
        plugins: { legend: { position: 'bottom' } },
        scales: { x: { stacked: true, beginAtZero: true, ticks: { precision: 0 } }, y: { stacked: true } }
      }
    });
  };
  return h + head + '<p class="sub">막대가 초록색으로 길수록 지금 바로 만들기 쉬운 요리예요. 회색은 더 필요한 재료 수예요.</p>' + cv('cm', '재료 보유 현황 TOP 8');
};

/* ---------- 요리 완주 인증 사진 · 쿡북 기록 관리 ---------- */
function shrinkTo(file, max, q) {
  return new Promise((ok, no) => {
    const img = new Image(), u = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(u); ok(c.toDataURL('image/jpeg', q));
    };
    img.onerror = () => { URL.revokeObjectURL(u); no(new Error('이미지를 읽지 못했어요')); };
    img.src = u;
  });
}
async function cookPhoto() {
  const el = document.getElementById('cphoto');
  const f = el && el.files && el.files[0];
  if (!f) return '';
  if (!/^image\//.test(f.type)) throw new Error('이미지 파일만 올릴 수 있어요');
  return await shrinkTo(f, 800, 0.75);
}

// 완주 화면에 사진 선택 칸 끼워 넣기
const _modalBase = modal;
modal = function (h) {
  _modalBase(h);
  const f = document.querySelector('form[data-f="done"]');
  if (f && !document.getElementById('cphoto')) {
    const box = document.createElement('div');
    box.className = 'row';
    box.style.flexDirection = 'column';
    box.style.alignItems = 'flex-start';
    box.innerHTML = '<label class="sub" for="cphoto">📸 인증 사진 (선택 · 메모와 함께 커뮤니티에 공개돼요)</label><input id="cphoto" type="file" accept="image/*">';
    f.insertBefore(box, f.querySelector('.row'));
  }
};

// 쿡북 요리 기록 한 줄
const LOGM = {};
function logItem(x) {
  LOGM[x.log_id] = x;
  const photo = x.has_photo ? '<img class="cp" loading="lazy" src="/api/recipes/log-photo/' + Number(x.log_id) + '" alt="인증 사진">' : '';
  return `<div class="it" style="align-items:flex-start;gap:10px"><span style="font-size:28px">${esc(x.emoji)}</span><div style="flex:1"><b>${esc(x.title)}</b> <span class="sub">${esc(x.d)}</span><br>${esc(x.note || '메모 없음')}${photo}<div class="row" style="margin-top:6px"><button class="bt o s" data-a="open" data-id="${Number(x.recipe_id)}">레시피 보기</button><button class="bt o s" data-a="ledit" data-id="${Number(x.log_id)}">메모 수정</button><button class="bt o s" data-a="ldel" data-id="${Number(x.log_id)}">삭제</button></div></div></div>`;
}
A.ledit = async id => {
  const x = LOGM[id];
  const n = prompt('요리 메모를 수정해 주세요 (150자까지)', x && x.note ? x.note : '');
  if (n === null) return;
  const rm = !!(x && x.has_photo) && confirm('인증 사진도 삭제할까요?\n(취소를 누르면 사진은 그대로 둬요)');
  await api('/api/me/logs/' + encodeURIComponent(id) + '/update', { note: n, remove_photo: rm });
  toast('수정했어요'); await render();
};
A.ldel = async id => {
  if (!confirm('이 요리 기록을 삭제할까요? 커뮤니티에 올라간 인증 글도 함께 사라져요.')) return;
  await api('/api/me/logs/' + encodeURIComponent(id) + '/delete', {});
  toast('삭제했어요'); await render();
};

/* ---------- 주간 챌린지 · 게이미피케이션 뱃지 ---------- */
const gKey = () => 'hk_game_' + (S.u ? S.u.id : '');
function gGet() { try { return JSON.parse(localStorage.getItem(gKey()) || 'null'); } catch (e) { return null; } }
function gSet(v) { try { localStorage.setItem(gKey(), JSON.stringify(v)); } catch (e) { } }

// 새 뱃지·레벨 업 알림 (이 브라우저에서 이전에 본 상태와 비교)
function announce(g, fromCook) {
  let prev = gGet();
  const earned = g.badges.filter(b => b.earned).map(b => b.id);
  if (!prev && fromCook) prev = { badges: [], level: 1 };
  if (prev) {
    const nb = g.badges.filter(b => b.earned && !prev.badges.includes(b.id));
    if (nb.length) toast('🎉 새 뱃지 획득! ' + nb.map(b => b.icon + ' ' + b.name).join(', '));
    else if (g.level > prev.level) toast('⬆️ 레벨 업! Lv.' + g.level + ' ' + g.levelName);
  }
  gSet({ badges: earned, level: g.level });
}

function gamePanel(g) {
  const pct = (c, t) => Math.min(100, Math.round(c / t * 100));
  const mission = (tag, x) => `<div class="box" style="margin:6px 0"><b>${tag}</b> ${x.done ? '<span class="ch on">달성 🎉</span>' : ''}<div class="prog" style="margin:8px 0"><i style="width:${pct(x.cur, x.target)}%"></i></div><span class="sub">${esc(x.title)} · ${Number(x.cur)}/${Number(x.target)}</span></div>`;
  const got = g.badges.filter(b => b.earned).length;
  return `<h3>🎮 나의 레벨</h3>
<div class="box"><b>Lv.${Number(g.level)} ${esc(g.levelName)}</b> <span class="sub">· 경험치 ${Number(g.xp)}점</span>
<div class="prog" style="margin:8px 0"><i style="width:${Number(g.levelPct)}%"></i></div>
<span class="sub">다음 레벨까지 ${Number(g.toNext)}점 · 🔥 연속 ${Number(g.streak.cur)}일 (최고 ${Number(g.streak.best)}일)</span>
<br><span class="sub">요리 1회 10점 · 리뷰 5점 · 챌린지 달성 30점 · 보너스 20점</span></div>
<h3>🗓 이번 주 챌린지 <span class="sub">(${Number(g.week.daysLeft)}일 남음)</span></h3>
${mission('기본 미션', g.week.main)}${mission('보너스 미션', g.week.bonus)}
<h3>🏅 뱃지 (${got}/${g.badges.length})</h3>
<div class="chips">${g.badges.map(b => `<span class="ch ${b.earned ? 'on' : ''}" style="${b.earned ? '' : 'opacity:.5'}" title="${esc(b.desc)}">${esc(b.icon)} ${esc(b.name)}${b.earned ? '' : ' ' + Number(b.cur) + '/' + Number(b.target)}</span>`).join('')}</div>
<h3>🏆 이번 주 요리 랭킹 TOP 5</h3>
${g.rank.length ? g.rank.map((r, i) => `<div class="it"><b style="width:28px">${i + 1}</b><p style="flex:1;${r.me ? 'font-weight:700' : ''}">${esc(r.name)}${r.me ? ' (나)' : ''}</p><span class="sub">서로 다른 요리 ${Number(r.n)}가지</span></div>`).join('') : '<p class="sub">이번 주 첫 요리 주인공이 되어보세요!</p>'}`;
}

const _bookBase = V.book;
V.book = async function () {
  const h = await _bookBase();
  if (!S.u) return h;
  let g;
  try { g = await api('/api/challenge'); } catch (e) { return h; }
  announce(g);
  const panel = gamePanel(g);
  const re = /<div class="box"><b>이번 주 챌린지[\s\S]*?<\/div><h3>뱃지<\/h3><div class="chips">[\s\S]*?<\/div>/;
  return re.test(h) ? h.replace(re, () => panel) : h.replace('</h2>', () => '</h2>' + panel);
};

// 요리 완주 직후 새 뱃지·레벨 업 알림
if (F.done) {
  const _done = F.done;
  F.done = async function (...a) {
    await _done.apply(this, a);
    try { announce(await api('/api/challenge'), true); } catch (e) { }
  };
}

/* ---------- 커뮤니티 게시판 ---------- */
const PCATS = ['자유', '질문', '꿀팁', '후기'];
S.pcat = S.pcat || '';

const _feedBase = V.feed;
V.feed = async function () {
  const h = await _feedBase();
  let list;
  try { list = await api('/api/posts?cat=' + encodeURIComponent(S.pcat || '')); } catch (e) { return h; }
  const chips = ['', ...PCATS].map(c => `<button class="bt ${S.pcat === c ? '' : 'o'} s" data-a="pcat" data-id="${esc(c)}">${c || '전체'}</button>`).join('');
  const board = `<h3>📝 게시판</h3><div class="row" style="gap:8px;flex-wrap:wrap"><button class="bt s" data-a="pnew">+ 글쓰기</button>${chips}</div>` +
    (list.length ? list.map(p => `<div class="it" data-a="popen" data-id="${Number(p.post_id)}" style="cursor:pointer"><p style="flex:1"><span class="ch">${esc(p.category)}</span> <b>${esc(p.title)}</b>${p.cmts ? ` <span class="sub">[${Number(p.cmts)}]</span>` : ''}<br><span class="sub">${esc(p.name)} · ${esc(p.d)}</span></p></div>`).join('')
      : '<p class="sub">아직 글이 없어요. 첫 글을 남겨 보세요!</p>');
  const mark = '<h3>최근 요리 인증</h3>';
  return h.includes(mark) ? h.replace(mark, () => board + mark) : h + board;
};

A.pcat = id => { S.pcat = id || ''; return render(); };
A.pnew = () => {
  if (!S.u) return login();
  modal(X + `<h2>게시판 글쓰기</h2><form data-f="psave"><div class="row"><select name="c" aria-label="분류">${PCATS.map(c => `<option>${c}</option>`).join('')}</select><input name="t" required maxlength="60" placeholder="제목" aria-label="제목"></div><div class="row"><textarea name="b" required maxlength="2000" rows="8" placeholder="내용을 입력하세요 (2000자까지)" aria-label="내용" style="width:100%"></textarea></div><p class="sub">작성한 글은 모든 방문자에게 공개돼요. 전화번호 같은 개인정보는 적지 마세요.</p><div class="row"><button class="bt">등록</button></div></form>`);
};
A.popen = async id => {
  const p = await api('/api/posts/' + encodeURIComponent(id));
  modal(X + `<h2>${esc(p.title)}</h2><p class="sub"><span class="ch">${esc(p.category)}</span> ${esc(p.name)} · ${esc(p.d)}</p><div class="box" style="white-space:pre-wrap;word-break:break-word">${esc(p.body)}</div>${p.mine ? `<div class="row"><button class="bt o s" data-a="pdel" data-id="${Number(p.post_id)}">글 삭제</button></div>` : ''}<h3>댓글 (${p.comments.length})</h3>${p.comments.map(c => `<div class="it"><p style="flex:1;white-space:pre-wrap;word-break:break-word"><b>${esc(c.name)}</b> <span class="sub">${esc(c.d)}</span><br>${esc(c.body)}</p>${c.mine ? `<button class="rm" data-a="cdel" data-id="${Number(c.comment_id)}" data-post="${Number(p.post_id)}" aria-label="댓글 삭제">×</button>` : ''}</div>`).join('') || '<p class="sub">첫 댓글을 남겨 보세요.</p>'}${S.u ? `<form data-f="cmt"><input type="hidden" name="id" value="${Number(p.post_id)}"><div class="row"><input name="b" required maxlength="300" placeholder="댓글을 입력하세요" aria-label="댓글"><button class="bt s">등록</button></div></form>` : '<p class="sub">댓글은 로그인 후 쓸 수 있어요.</p>'}`);
};
A.pdel = async id => {
  if (!confirm('이 글을 삭제할까요? 댓글도 함께 삭제돼요.')) return;
  await api('/api/posts/' + encodeURIComponent(id) + '/delete', {});
  closeM(); toast('삭제했어요'); await render();
};
A.cdel = async (id, b) => {
  if (!confirm('이 댓글을 삭제할까요?')) return;
  const pid = b && b.dataset ? b.dataset.post : '';
  await api('/api/posts/comments/' + encodeURIComponent(id) + '/delete', {});
  toast('삭제했어요');
  if (pid) await A.popen(pid);
};
F.psave = async fd => {
  await api('/api/posts', { category: fd.get('c'), title: fd.get('t'), body: fd.get('b') });
  closeM(); toast('글을 등록했어요'); track('post_add'); await render();
};
F.cmt = async fd => {
  const id = fd.get('id');
  await api('/api/posts/' + encodeURIComponent(id) + '/comments', { body: fd.get('b') });
  toast('댓글을 등록했어요'); track('comment_add'); await A.popen(id);
};
