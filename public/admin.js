(() => {
  const $ = s => document.querySelector(s);
  // 화면에 넣는 모든 글자는 textContent 로만 넣는다 (XSS 방지)
  function el(tag, props = {}, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') e.className = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
    return e;
  }
  async function api(url, method = 'GET', body) {
    const o = { method, headers: {} };
    if (body !== undefined) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(body); }
    const r = await fetch(url, o);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(d.message || '요청에 실패했어요'); e.status = r.status; throw e; }
    return d;
  }
  let TO;
  function toast(m, bad) {
    const t = $('#toast'); t.textContent = m; t.className = bad ? 'bad' : ''; t.style.display = 'block';
    clearTimeout(TO); TO = setTimeout(() => { t.style.display = 'none'; }, 2600);
  }
  const run = fn => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message, true); } };
  const table = (head, rows) => el('div', { class: 'wrap' }, el('table', {},
    el('thead', {}, el('tr', {}, head.map(h => el('th', {}, h)))),
    el('tbody', {}, rows.length ? rows : el('tr', {}, el('td', { colspan: head.length, class: 'sub' }, '내용이 없어요')))));
  const main = $('#main');
  const show = (...n) => { main.replaceChildren(...n); };

  const TABS = [['sum', '요약'], ['users', '회원 관리'], ['recipes', '레시피 관리'], ['community', '커뮤니티 관리'], ['posts', '게시글 관리']];
  let cur = 'sum';
  function nav() {
    $('#nav').replaceChildren(...TABS.map(([k, t]) => el('button', { class: k === cur ? 'on' : '', onclick: () => go(k) }, t)));
  }
  const go = run(async k => { cur = k; nav(); await VIEWS[k](); });

  const VIEWS = {
    async sum() {
      const s = await api('/api/admin/summary');
      const card = (t, n) => el('div', { class: 'card' }, el('b', {}, n), t);
      show(el('h2', {}, '현황'), el('div', { class: 'cards' },
        card('전체 회원', s.users), card('정지된 회원', s.suspended), card('레시피', s.recipes),
        card('요리 인증 글', s.logs), card('리뷰', s.reviews)));
    },

    async users() {
      const rows = await api('/api/admin/users');
      show(el('h2', {}, '회원 관리'), el('p', { class: 'sub' }, '정지된 회원은 로그인은 되지만 레시피 저장, 리뷰, AI 등 로그인이 필요한 기능이 모두 막혀요.'),
        table(['아이디', '이름', '가입 방식', '권한', '상태', '가입일', '작업'], rows.map(u => el('tr', {},
          el('td', {}, u.cust_id), el('td', {}, u.cust_name), el('td', {}, u.provider),
          el('td', {}, u.role === 'admin' ? '관리자' : '일반'),
          el('td', {}, el('span', { class: 'tag ' + (u.status === 'S' ? 's' : '') }, u.status === 'S' ? '정지' : '정상')),
          el('td', {}, u.created),
          el('td', {}, u.role === 'admin' ? '' : el('button', {
            class: 'b ' + (u.status === 'S' ? 'o' : 'd'),
            onclick: run(async () => {
              const next = u.status === 'S' ? 'A' : 'S';
              if (!confirm(u.cust_id + ' 계정을 ' + (next === 'S' ? '정지' : '정지 해제') + '할까요?')) return;
              await api('/api/admin/users/status', 'POST', { id: u.cust_id, status: next });
              toast(next === 'S' ? '정지했어요' : '정지를 해제했어요');
              await VIEWS.users();
            })
          }, u.status === 'S' ? '정지 해제' : '정지'))))));
    },

    async posts() {
      const rows = await api('/api/admin/posts');
      show(el('h2', {}, '게시글 관리'),
        table(['번호', '분류', '제목', '작성자', '작성일', '댓글', '작업'], rows.map(p => el('tr', {},
          el('td', {}, p.post_id), el('td', {}, p.category), el('td', {}, p.title),
          el('td', {}, p.cust_name + ' (' + p.cust_id + ')'), el('td', {}, p.d), el('td', {}, p.cmts),
          el('td', {}, el('button', { class: 'b d', onclick: run(async () => {
            if (!confirm('"' + p.title + '" 글을 삭제할까요? 댓글도 함께 삭제돼요.')) return;
            await api('/api/admin/posts/' + p.post_id, 'DELETE'); toast('삭제했어요'); await VIEWS.posts(); }) }, '삭제'))))));
    },

    async recipes() {
      const rows = await api('/api/admin/recipes');
      show(el('div', { class: 'row' }, el('h2', {}, '레시피 관리'),
        el('button', { class: 'b', style: 'margin-left:auto;align-self:center', onclick: run(() => recipeForm(null)) }, '+ 새 레시피')),
        table(['번호', '', '제목', '분류', '시간', '난이도', '식단 태그', '작업'], rows.map(r => el('tr', {},
          el('td', {}, r.recipe_id), el('td', {}, r.emoji), el('td', {}, r.title), el('td', {}, r.category),
          el('td', {}, r.cook_min + '분'), el('td', {}, r.level), el('td', {}, r.diet_tags || '-'),
          el('td', {}, el('button', { class: 'b o', onclick: run(() => recipeForm(r.recipe_id)) }, '수정'), ' ', el('button', { class: 'b d', onclick: run(async () => { if (!confirm('"' + r.title + '" 레시피를 삭제할까요? 이 레시피의 리뷰와 요리 기록도 함께 삭제되고 되돌릴 수 없어요.')) return; const d = await api('/api/admin/recipes/' + r.recipe_id, 'DELETE'); toast('삭제했어요 (리뷰 ' + d.reviews + '개, 요리 기록 ' + d.logs + '개 포함)'); await VIEWS.recipes(); }) }, '삭제'))))));
    },

    async community() {
      const [logs, reviews] = await Promise.all([api('/api/admin/logs'), api('/api/admin/reviews')]);
      const act = (label, cls, msg, fn) => el('button', { class: 'b ' + cls, onclick: run(async () => {
        if (!confirm(msg)) return; await fn(); toast('처리했어요'); await VIEWS.community(); }) }, label);
      show(el('h2', {}, '요리 인증 글'),
        el('p', { class: 'sub' }, '글을 삭제하면 그 회원의 쿡북 기록에서도 사라져요. 메모만 문제라면 "메모 비우기"를 쓰세요.'),
        table(['번호', '작성자', '레시피', '메모', '날짜', '작업'], logs.map(l => el('tr', {},
          el('td', {}, l.log_id), el('td', {}, l.cust_name + ' (' + l.cust_id + ')'), el('td', {}, l.title),
          el('td', {}, l.note || '-'), el('td', {}, l.d),
          el('td', {}, el('div', { class: 'row' },
            act('메모 비우기', 'o', '메모를 비울까요?', () => api('/api/admin/logs/' + l.log_id + '/clear-note', 'POST', {})),
            act('삭제', 'd', '이 인증 글을 삭제할까요?', () => api('/api/admin/logs/' + l.log_id, 'DELETE'))))))),
        el('h2', {}, '리뷰'),
        table(['번호', '작성자', '레시피', '별점', '내용', '날짜', '작업'], reviews.map(v => el('tr', {},
          el('td', {}, v.review_id), el('td', {}, v.cust_name + ' (' + v.cust_id + ')'), el('td', {}, v.title),
          el('td', {}, '★'.repeat(v.score)), el('td', {}, v.comment || '-'), el('td', {}, v.d),
          el('td', {}, act('삭제', 'd', '이 리뷰를 삭제할까요?', () => api('/api/admin/reviews/' + v.review_id, 'DELETE')))))));
    }
  };

  async function recipeForm(id) {
    let r = { title: '', emoji: '🍽', category: '한식', cook_min: 20, level: '쉬움', diet_tags: '', intro: '', ings: [], allergens: [], steps: [] };
    if (id) r = await api('/api/admin/recipes/' + id);
    const f = {};
    const input = (name, label, val, attrs = {}) => {
      const i = el('input', attrs); i.value = val; f[name] = i; return el('label', {}, label, i);
    };
    const area = (name, label, val, rows) => {
      const a = el('textarea', { rows }); a.value = val; f[name] = a; return el('label', {}, label, a);
    };
    const lvl = el('select', {}, ['쉬움', '보통', '어려움'].map(x => el('option', { value: x }, x)));
    lvl.value = ['쉬움', '보통', '어려움'].includes(r.level) ? r.level : '쉬움'; f.level = lvl;
    const stepText = (r.steps || []).map(s => s.content + (s.timer_sec ? ' | ' + s.timer_sec : '')).join('\n');
    const form = el('form', {},
      el('div', { class: 'two' },
        input('title', '제목', r.title, { maxlength: 100, required: true }),
        input('emoji', '이모지', r.emoji, { maxlength: 4 }),
        input('category', '분류 (예: 한식, 중식, 양식)', r.category, { maxlength: 20, required: true }),
        input('cook_min', '조리 시간(분)', r.cook_min, { type: 'number', min: 1, max: 600, required: true }),
        el('label', {}, '난이도', lvl)),
      input('diet_tags', '식단 태그 (쉼표로 구분, 예: 채식,다이어트)', r.diet_tags || '', { maxlength: 60 }),
      area('intro', '소개', r.intro || '', 2),
      input('ings', '재료 (쉼표로 구분)', (r.ings || []).join(', '), { required: true }),
      input('allergens', '알레르기 성분 (쉼표로 구분, 프로필 설정의 이름과 같게. 예: 달걀,대두)', (r.allergens || []).join(', ')),
      area('steps', '조리 단계 (한 줄에 한 단계, 타이머가 필요하면 "내용 | 초" 형식. 예: 3분 볶습니다 | 180)', stepText, 6),
      el('div', { class: 'row' },
        el('button', { class: 'b', type: 'submit' }, id ? '수정 저장' : '등록'),
        el('button', { class: 'b o', type: 'button', onclick: run(() => go('recipes')) }, '취소')));
    form.addEventListener('submit', run(async ev => {
      ev.preventDefault();
      const steps = f.steps.value.split('\n').map(x => x.trim()).filter(Boolean).map(line => {
        const i = line.lastIndexOf('|');
        return i < 0 ? { content: line, timer_sec: 0 } : { content: line.slice(0, i).trim(), timer_sec: parseInt(line.slice(i + 1), 10) || 0 };
      });
      const body = {
        title: f.title.value, emoji: f.emoji.value, category: f.category.value, cook_min: f.cook_min.value, level: f.level.value,
        diet_tags: f.diet_tags.value, intro: f.intro.value, ings: f.ings.value, allergens: f.allergens.value, steps
      };
      await api(id ? '/api/admin/recipes/' + id : '/api/admin/recipes', id ? 'PUT' : 'POST', body);
      toast(id ? '수정했어요' : '등록했어요');
      await go('recipes');
    }));
    show(el('h2', {}, id ? '레시피 수정 (#' + id + ')' : '새 레시피 등록'), form);
  }

  (async () => {
    try {
      await api('/api/admin/summary');
      nav(); await VIEWS.sum();
    } catch (e) {
      const msg = e.status === 403 ? '관리자 권한이 없는 계정입니다.' : '관리자로 로그인이 필요합니다.';
      show(el('h2', {}, msg), el('p', { class: 'sub' }, '먼저 사이트 첫 화면에서 관리자 계정으로 로그인한 뒤, 이 페이지를 새로고침하세요.'), el('a', { href: '/' }, '사이트로 이동'));
    }
  })();
})();
