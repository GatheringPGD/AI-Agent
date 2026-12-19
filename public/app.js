'use strict';
/* 그린톡 프런트엔드 (프레임워크 없음) */
const $app = document.getElementById('app');

// ---------- 유틸 ----------
function el(tag, props, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k === 'html') n.innerHTML = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k === 'value') n.value = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) n.append(c.nodeType ? c : document.createTextNode(c));
  return n;
}
const ICONS = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  mic: '<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  send: '<path d="M4 12 20 4l-4 16-4-7z"/><path d="m12 13 8-9"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/>',
  pencil: '<path d="M4 20l1-4L16 5l3 3L8 19z"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
  list: '<path d="M4 7h16M4 12h10M4 17h14"/>',
  leaf: '<path d="M5 19c0-9 5-14 14-14 0 9-5 14-14 14z"/><path d="M5 19 13 11"/>',
  trend: '<path d="M3 17l6-6 4 4 8-8M15 7h6v6"/>',
  monitor: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  check: '<path d="m5 12 5 5 9-10"/>',
};
const icon = (n) => el('span', { class: 'ico-wrap', html: `<svg class="ico" viewBox="0 0 24 24">${ICONS[n]}</svg>`, style: 'display:inline-flex' });
const sq = (n) => `<svg viewBox="0 0 24 24">${ICONS[n]}</svg>`;

async function api(path, opts = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const tok = sessionStorage.getItem('gt.admin');
  if (tok && path.startsWith('/api/admin/')) headers['x-admin-token'] = tok;
  const r = await fetch(path, { method: opts.method || (opts.body ? 'POST' : 'GET'), headers, body: opts.body ? JSON.stringify(opts.body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error || '요청에 실패했어요.'); e.status = r.status; throw e; }
  return j;
}
function toast(msg) {
  document.querySelectorAll('.toast').forEach((t) => t.remove());
  const t = el('div', { class: 'toast' }, icon('check'), msg);
  document.body.append(t);
  setTimeout(() => t.remove(), 2800);
}
function fmtTime(iso) {
  const d = new Date(iso);
  const hm = d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false });
  return d.toDateString() === new Date().toDateString() ? `오늘 ${hm}` : `${d.getMonth() + 1}/${d.getDate()} ${hm}`;
}
function modal(title, sub, body, { onClose } = {}) {
  const close = () => { ov.remove(); onClose && onClose(); };
  const ov = el('div', { class: 'overlay', onmousedown: (e) => { if (e.target === ov) close(); } },
    el('div', { class: 'modal', role: 'dialog' },
      el('div', { class: 'modal-head' }, el('div', {}, el('h2', { text: title }), sub ? el('p', { class: 'sub', text: sub }) : null),
        el('button', { class: 'xbtn', 'aria-label': '닫기', html: sq('x'), onclick: close })),
      body));
  document.body.append(ov);
  return { close, ov };
}
const STANCE = { env: '환경 보호', profit: '이윤 추구' };
const TEAM_LABEL = { 'env-A': '환경 보호 추구 기업 A팀', 'env-B': '환경 보호 추구 기업 B팀', 'profit-A': '이윤 추구 기업 A팀', 'profit-B': '이윤 추구 기업 B팀' };

let timers = [];
function clearTimers() { timers.forEach(clearInterval); timers = []; }

// ---------- 공통 헤더 ----------
const logo = () => el('div', { class: 'logo' }, el('i', { text: '✳' }), '그린톡');

// ---------- 시작 화면 ----------
function showStart() {
  clearTimers();
  history.replaceState(null, '', location.pathname);
  $app.replaceChildren(
    el('div', { class: 'topbar' }, logo(),
      el('div', { class: 'crumb center' }, '영어 역할극 수업 / ', el('b', { text: '01 입장 선택' })),
      el('button', { class: 'btn btn-soft', text: '관리자 화면', onclick: openAdminLogin })),
    el('main', { class: 'start-main' },
      el('div', { class: 'label', text: '01 / 입장 선택' }),
      el('h1', { text: '기업은 환경과 이윤 중 무엇을 우선해야 할까요?' }),
      el('p', { class: 'lead', text: '내 생각과 가까운 입장을 하나 골라 AI 토론을 시작해 보세요.' }),
      el('div', { class: 'cards' },
        stanceCard('env', '입장 A', 'leaf', '환경과 지속가능성', '환경 보호를 추구하는 기업', '자원과 환경을 지키는 것이 기업의 장기적인 성장에 도움이 된다고 생각해요.'),
        stanceCard('profit', '입장 B', 'trend', '수익과 성장', '이윤을 추구하는 기업', '기업이 수익을 내야 일자리를 만들고 새로운 기술에도 투자할 수 있다고 생각해요.'))),
    el('div', { class: 'steps' }, '수업 순서',
      ...['01 입장 선택', '02 AI 토론', '03 역할극 대본', '04 피드백'].flatMap((s, i) => [i ? '→' : null, el('span', { class: i === 0 ? 'on' : '' }, el('b', { text: s.slice(0, 2) }), s.slice(3))])));
}
function stanceCard(key, chipText, ic, label, title, desc) {
  return el('section', { class: `stance ${key}` },
    el('div', { class: 'top' }, el('span', { class: 'chip' + (key === 'profit' ? ' beige' : ''), text: chipText }), el('span', { class: 'leaf' }, icon(ic))),
    el('small', { text: label }), el('h2', { text: title }), el('p', { text: desc }),
    el('button', { class: 'btn btn-dark', 'data-stance': key, onclick: () => askIdentity(key) }, '이 입장 선택하기', icon('arrow')));
}
function askIdentity(stance) {
  const saved = JSON.parse(localStorage.getItem('gt.identity') || '{}');
  let team = saved.team || 'A';
  const name = el('input', { placeholder: '예: 김민아', maxlength: '20', value: saved.name || '', id: 'f-name' });
  const err = el('p', { class: 'err' });
  const segs = ['A', 'B'].map((t) => el('button', { type: 'button', class: t === team ? 'on' : '', 'data-team': t, text: `${t}팀`, onclick: () => { team = t; segs.forEach((s) => s.classList.toggle('on', s.dataset.team === t)); } }));
  const m = modal(`${STANCE[stance]} 입장으로 시작해요`, '이름과 우리 팀을 알려 주세요.',
    el('form', { onsubmit: async (e) => {
      e.preventDefault();
      if (!name.value.trim()) { err.textContent = '이름을 입력해 주세요.'; return; }
      try {
        const s = await api('/api/session', { body: { name: name.value.trim(), stance, team } });
        localStorage.setItem('gt.identity', JSON.stringify({ name: s.name, team }));
        localStorage.setItem('gt.session', JSON.stringify(s));
        m.close();
        showStudent(s, 'chat');
      } catch (ex) { err.textContent = ex.message; }
    } },
    el('label', { class: 'field' }, el('span', { text: '이름' }), name),
    el('div', { class: 'field' }, el('span', { text: '우리 팀' }), el('div', { class: 'segment' }, segs)),
    err,
    el('div', { class: 'actions' }, el('button', { type: 'button', class: 'btn btn-soft', text: '취소', onclick: () => m.close() }), el('button', { class: 'btn btn-dark', type: 'submit', text: '시작하기' }))));
  name.focus();
}

// ---------- 학생 화면 ----------
const SV = {}; // 학생 화면 상태

async function showStudent(session, tab) {
  clearTimers();
  history.replaceState(null, '', '#student');
  Object.assign(SV, { session, chat: [], menuOpen: false, mode: 'idle', summaryOpen: false, fb: null, talkTimer: null, busy: false });
  try {
    const d = await api('/api/session/' + session.id);
    SV.chat = d.chat;
  } catch { /* 새 세션 */ }
  SV.script = JSON.parse(localStorage.getItem('gt.script.' + session.id) || 'null') || [{ name: '', text: '' }, { name: '', text: '' }, { name: '', text: '' }];
  const tabBtn = (id, ic, label) => el('button', { class: 'tab', id: 'tab-' + id, onclick: () => switchTab(id) }, icon(ic), label);
  SV.crumb = el('div', { class: 'crumb center' });
  SV.noteBadge = el('span', { class: 'badge hidden', text: '0' });
  $app.replaceChildren(
    el('div', { class: 'tabbar' }, tabBtn('chat', 'chat', 'AI 토론'), tabBtn('script', 'pencil', '역할극 대본')),
    el('div', { class: 'topbar' }, logo(), SV.crumb,
      el('div', { style: 'display:flex;gap:10px' },
        el('button', { class: 'btn btn-white', id: 'my-notes', onclick: openMyNotes }, icon('mail'), '내 쪽지함', SV.noteBadge),
        el('button', { class: 'btn btn-soft', text: '입장 선택', onclick: () => { clearTimers(); showStart(); } }))),
    el('main', { class: 'student-main' }, buildChat(), buildScript()));
  switchTab(tab || 'chat');
  pollMyNotes();
  timers.push(setInterval(pollMyNotes, 12000));
}
function switchTab(id) {
  SV.tab = id;
  document.getElementById('tab-chat').classList.toggle('active', id === 'chat');
  document.getElementById('tab-script').classList.toggle('active', id === 'script');
  SV.chatView.classList.toggle('hidden', id !== 'chat');
  SV.scriptView.classList.toggle('hidden', id !== 'script');
  SV.crumb.replaceChildren('영어 역할극 수업 / ', el('b', { text: id === 'chat' ? '02 AI 토론' : '03 역할극 대본' }));
}

// --- AI 토론 ---
function buildChat() {
  const s = SV.session;
  const rings = el('div', { class: 'rings' }, ...[360, 540, 720, 900].map((d) => el('i', { style: `width:${d}px;height:${d}px;left:0;top:0` })));
  SV.speech = el('div', { class: 'speech' });
  SV.cat = el('div', { class: 'cat' }, el('img', { class: 'idle', src: '/assets/cat.png', alt: 'AI 파트너 모모' }), el('img', { class: 'talk', src: '/assets/cat-talk.png', alt: '' }));
  SV.stage = el('div', { class: 'stage' },
    el('div', { style: 'position:absolute;inset:0;overflow:hidden;border-radius:32px' }, rings),
    el('div', { class: 'stage-center' }, SV.speech),
    SV.cat,
    el('div', { class: 'name-pill', html: 'AI 파트너 &nbsp;·&nbsp; 모모' }),
    el('div', { class: 'crit', id: 'criteria' },
      el('div', { class: 'crit-body' }, el('table', {}, el('thead', {}, el('tr', {}, el('th', { text: '총점' }), el('th', { text: '판단' }), el('th', { text: '판단 기준' }))),
        el('tbody', {}, [['10~12점', '충분함', 'good', '객관적이고 신뢰할 수 있는 근거가 주장을 충분히 뒷받침함'], ['7~9점', '부분적으로 충분함', 'mid', '주장을 뒷받침하지만 추가적인 자료나 설명이 필요함'], ['0~6점', '불충분함', 'bad', '근거의 신뢰성, 객관성 또는 논리적 타당성이 부족함']].map(([a, b, c, d]) => el('tr', {}, el('td', { class: 'sc', text: a }), el('td', {}, el('span', { class: 'bd ' + c, text: b })), el('td', { text: d }))))),
      el('p', { class: 'cn', text: '※ 신뢰성이나 관련성이 0점이면 총점이 높아도 충분한 근거로 판단하지 않습니다.' })),
      el('button', { class: 'crit-btn', id: 'crit-btn', 'aria-expanded': 'false', onclick: (e) => { const c = e.currentTarget.parentNode; const o = c.classList.toggle('open'); e.currentTarget.setAttribute('aria-expanded', String(o)); } }, '판정 기준 ', el('span', { class: 'ar', text: '▴' }))));
  SV.input = el('input', { placeholder: '주장과 근거를 한국어로 적어 보세요.', id: 'chat-input', maxlength: '600', autocomplete: 'off', onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) sendChat(); } });
  SV.micBtn = el('button', { class: 'sq', 'aria-label': '음성 입력', html: sq('mic'), onclick: toggleMic });
  SV.menu = el('div', { class: 'plusmenu hidden' },
    el('button', { id: 'menu-history', onclick: () => { toggleMenu(false); openHistory(); } }, icon('history'), '전체 대화문 돌아보기'),
    el('button', { id: 'menu-summary', onclick: () => { toggleMenu(false); openSummary(); } }, icon('list'), '요약 대화문 보기'));
  SV.bar = el('div', { class: 'inputbar' },
    el('button', { class: 'sq', id: 'plus-btn', 'aria-label': '메뉴', html: sq('plus'), onclick: (e) => { e.stopPropagation(); toggleMenu(); } }),
    SV.input, SV.micBtn,
    el('button', { class: 'sq dark', id: 'send-btn', 'aria-label': '전송', html: sq('send'), onclick: sendChat }));
  document.addEventListener('click', (e) => { if (SV.menu && !SV.menu.contains(e.target)) toggleMenu(false); });
  SV.chatView = el('div', {},
    el('div', { class: 'eyebrow', text: '02 / AI 토론' }),
    el('div', { class: 'title-row' },
      el('h1', { class: 'page-title', text: '기업은 환경과 이윤 중 무엇을 우선해야 할까요?' }),
      el('span', { class: 'pill', text: `내 입장 · ${STANCE[s.stance]}` })),
    SV.stage,
    el('div', { class: 'inputbar-wrap' }, SV.menu, SV.bar),
    el('div', { class: 'below' }, el('span', { text: '한국어로 주장과 그 근거를 함께 적어 보세요.' }),
      el('button', { class: 'btn btn-soft', id: 'to-script', onclick: () => switchTab('script') }, '대본 작성하기', icon('arrow'))));
  updateSpeech();
  return SV.chatView;
}
function toggleMenu(open) {
  SV.menuOpen = open == null ? !SV.menuOpen : open;
  SV.menu.classList.toggle('hidden', !SV.menuOpen);
}
const JLABEL = { sufficient: '근거 충분함', partial: '부분적으로 충분함', insufficient: '근거 불충분함' };
const JCLS = { sufficient: 'good', partial: 'mid', insufficient: 'bad' };
const RUBRIC_NAMES = [['objectivity', '객관성'], ['reliability', '신뢰성'], ['relevance', '관련성'], ['sufficiency', '충분성'], ['logic', '논리'], ['balance', '균형성']];
function updateSpeech(pending) {
  const lastAi = [...SV.chat].reverse().find((m) => m.role === 'ai');
  const lastStu = [...SV.chat].reverse().find((m) => m.role === 'student');
  const kids = [el('div', { class: 'who' }, '✦', 'AI 토론 파트너')];
  if (pending) kids.push(el('div', { class: 'en' }, el('span', { class: 'dots', text: '모모가 생각 중' })));
  else if (lastAi) {
    kids.push(el('div', { class: 'en', text: lastAi.text }));
    if (lastAi.textKo) kids.push(el('div', { class: 'ko', text: lastAi.textKo }));
    if (lastStu && lastStu.judgment) kids.push(el('div', { class: 'judge ' + JCLS[lastStu.judgment], text: `내 주장: ${JLABEL[lastStu.judgment]}${lastStu.total != null ? ` (${lastStu.total}/12)` : ''}${lastStu.reason ? ' · ' + lastStu.reason : ''}` }));
  } else {
    kids.push(el('div', { class: 'en', text: '기업은 무엇을 우선해야 할까요?' }), el('div', { class: 'ko', text: '주장과 그 근거를 한국어로 말해 주세요.' }));
  }
  SV.speech.replaceChildren(...kids);
}
function catTalk() {
  SV.cat.classList.add('talking');
  clearTimeout(SV.talkTimer);
  SV.talkTimer = setTimeout(() => SV.cat.classList.remove('talking'), 3200);
}
async function sendChat() {
  const text = SV.input.value.trim();
  if (!text || SV.busy) return;
  SV.busy = true; SV.input.value = ''; toggleMenu(false);
  const mine = { role: 'student', text };
  SV.chat.push(mine);
  if (SV.mode === 'history') renderHistory();
  updateSpeech(true);
  try {
    const r = await api('/api/chat', { body: { sessionId: SV.session.id, text } });
    SV.chat[SV.chat.length - 1] = r.student;
    SV.chat.push(r.ai);
    catTalk();
  } catch (e) {
    SV.chat.pop();
    SV.input.value = text;
    toast(e.message);
  }
  SV.busy = false;
  updateSpeech();
  if (SV.mode === 'history') renderHistory();
  if (SV.summaryOpen) renderSummary();
}
function toggleMic() {
  const R = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!R) { toast('이 브라우저는 음성 입력을 지원하지 않아요.'); return; }
  if (SV.rec) { SV.rec.stop(); return; }
  const rec = new R();
  rec.lang = 'en-US'; rec.interimResults = false;
  rec.onresult = (e) => { SV.input.value = (SV.input.value + ' ' + e.results[0][0].transcript).trim(); };
  rec.onend = () => { SV.rec = null; SV.micBtn.classList.remove('rec'); };
  rec.onerror = () => { SV.rec = null; SV.micBtn.classList.remove('rec'); };
  SV.rec = rec; SV.micBtn.classList.add('rec'); rec.start();
}

// 요약 대화문
function openSummary() {
  if (SV.mode === 'history') closeHistory(true);
  SV.summaryOpen = true;
  SV.stage.classList.add('with-summary');
  SV.summary && SV.summary.remove();
  SV.summary = el('aside', { class: 'summary', id: 'summary' });
  SV.stage.append(SV.summary);
  renderSummary();
}
function renderSummary() {
  const turns = [];
  SV.chat.forEach((m, i) => { if (m.role === 'student') turns.push({ s: m, a: SV.chat[i + 1] && SV.chat[i + 1].role === 'ai' ? SV.chat[i + 1] : null }); });
  SV.summary.replaceChildren(
    el('div', { style: 'display:flex;justify-content:space-between;align-items:center' }, el('h3', { text: '요약 대화문' }),
      el('button', { class: 'xbtn', id: 'summary-close', 'aria-label': '닫기', html: sq('x'), onclick: closeSummary })),
    el('div', { class: 'list' }, turns.length ? turns.map((t) => el('div', { class: 'turn' },
      el('div', { class: 'row me' }, el('small', {}, '학생의 주장', t.s.judgment ? el('span', { class: 'tag ' + JCLS[t.s.judgment], text: JLABEL[t.s.judgment] }) : null), t.s.summary || t.s.text),
      t.a ? el('div', { class: 'row ai' }, el('small', {}, 'AI의 주장'), t.a.summary || t.a.text) : null))
      : el('p', { class: 'empty', text: '아직 대화가 없어요. 먼저 의견을 말해 보세요.' })));
  const list = SV.summary.querySelector('.list'); list.scrollTop = list.scrollHeight;
}
function closeSummary() {
  SV.summaryOpen = false;
  SV.stage.classList.remove('with-summary');
  if (SV.summary) { SV.summary.remove(); SV.summary = null; }
}

// 전체 대화문 + 고양이 애니메이션
function catTargets() {
  const c = SV.cat.getBoundingClientRect();
  const b = SV.bar.getBoundingClientRect();
  return { dx: (b.right - 130) - (c.left + c.width / 2), dy: (b.top + 8) - c.bottom };
}
function openHistory() {
  if (SV.mode !== 'idle') return;
  SV.mode = 'history';
  if (SV.summaryOpen) closeSummary();
  const { dx, dy } = catTargets();
  SV.stage.classList.add('fading');
  SV.cat.style.transformOrigin = '50% 100%';
  const anim = SV.cat.animate([
    { transform: 'translate(0,0) scale(1)', opacity: 1, offset: 0 },
    { transform: `translate(${dx * 0.25}px,-70px) scale(.9)`, opacity: 1, offset: 0.25 },
    { transform: `translate(${dx * 0.55}px,${dy * 0.4 - 90}px) scale(.7)`, opacity: .85, offset: 0.55 },
    { transform: `translate(${dx * 0.85}px,${dy * 0.85 - 30}px) scale(.5)`, opacity: .4, offset: 0.85 },
    { transform: `translate(${dx}px,${dy}px) scale(.42)`, opacity: 0, offset: 1 },
  ], { duration: 950, easing: 'ease-in-out', fill: 'forwards' });
  SV.catAnim = anim;
  setTimeout(() => {
    if (SV.mode !== 'history') return;
    SV.hist = el('div', { class: 'history', id: 'history' });
    SV.stage.append(SV.hist);
    renderHistory();
  }, 600);
}
function renderHistory() {
  if (!SV.hist) return;
  SV.hist.replaceChildren(
    el('div', { class: 'hd' }, el('div', {}, el('small', { text: '토론 기록' }), el('h3', { text: '전체 대화문' })),
      el('button', { class: 'xbtn', id: 'history-close', 'aria-label': '닫기', html: sq('x'), onclick: () => closeHistory() })),
    el('div', { class: 'msgs' }, SV.chat.length ? SV.chat.map((m) => m.role === 'ai'
      ? el('div', { class: 'msg ai' }, el('div', { class: 'who', text: '모모 · AI' }), el('div', { class: 'bubble' }, el('span', { class: 'en', text: m.text }), m.textKo ? el('span', { class: 'ko', text: m.textKo }) : null))
      : el('div', { class: 'msg me' }, el('div', { class: 'who', text: '나 · 학생' }), el('div', { class: 'bubble en', text: m.text }),
        m.judgment ? el('span', { class: 'tag ' + JCLS[m.judgment], text: JLABEL[m.judgment] }) : null))
      : el('p', { class: 'empty', text: '아직 대화가 없어요.' })));
  const msgs = SV.hist.querySelector('.msgs'); msgs.scrollTop = msgs.scrollHeight;
}
function closeHistory(instant) {
  if (SV.mode !== 'history') return;
  SV.mode = 'closing';
  if (SV.hist) { SV.hist.remove(); SV.hist = null; }
  SV.stage.classList.remove('fading');
  if (SV.catAnim) SV.catAnim.cancel();
  if (instant) { SV.mode = 'idle'; return; }
  const { dx, dy } = catTargets(); // 취소 후 원래 위치 기준
  const a = SV.cat.animate([
    { transform: `translate(${dx}px,${dy}px) scale(.42)`, opacity: 0, offset: 0 },
    { transform: `translate(${dx}px,${dy - 10}px) scale(.42)`, opacity: 1, offset: 0.2 },
    { transform: `translate(${dx * 0.6}px,${dy * 0.45 - 110}px) scale(.65)`, opacity: 1, offset: 0.55 },
    { transform: 'translate(0,0) scale(1)', opacity: 1, offset: 1 },
  ], { duration: 1000, easing: 'ease-in-out' });
  a.onfinish = () => { SV.mode = 'idle'; };
}

// --- 역할극 대본 ---
function buildScript() {
  SV.rowsBox = el('div', { id: 'rows' });
  SV.fbBox = el('section', { class: 'card fb hidden', id: 'fb' });
  SV.grid = el('div', { class: 'script-grid' },
    el('section', { class: 'card', id: 'script-card' },
      el('div', { class: 'hd' }, el('div', {}, el('h3', { text: '내 역할극 대본' }), el('p', { text: '등장인물과 영어 대사를 한 줄에 적어 보세요.' })), el('span', { class: 'chip', text: '작성 중' })),
      el('div', { class: 'collabels' }, el('span'), el('span', { text: '인물 이름' }), el('span'), el('span', { text: '대사' })),
      SV.rowsBox,
      el('div', { class: 'script-actions' }, el('button', { class: 'btn btn-soft', id: 'add-row', onclick: () => { SV.script.push({ name: '', text: '' }); renderRows(SV.script.length - 1, 'name'); } }, icon('plus'), '줄 추가')),
      el('p', { class: 'hint-txt', text: 'Enter 키를 눌러 새 대사 줄을 추가하세요.' }),
      el('div', { class: 'foot' }, el('span', { text: '영어 역할극  /  기업의 선택' }),
        el('button', { class: 'btn btn-dark', id: 'fb-btn', onclick: runFeedback }, '✳ 피드백'))),
    SV.fbBox);
  SV.scriptView = el('div', {},
    el('div', { class: 'eyebrow', text: '03 / 역할극 대본' }),
    el('h1', { class: 'page-title', text: '토론을 역할극 대본으로 바꿔 보세요' }),
    el('p', { class: 'page-sub', text: '등장인물과 대사를 입력하고, AI 피드백으로 문법과 어휘를 점검해 보세요.' }),
    SV.grid);
  renderRows();
  return SV.scriptView;
}
function saveScript() { localStorage.setItem('gt.script.' + SV.session.id, JSON.stringify(SV.script)); }
function renderRows(focusIdx, focusField) {
  SV.rowsBox.replaceChildren(...SV.script.map((r, i) => {
    const nameIn = el('input', { placeholder: '인물 이름', value: r.name, 'data-f': 'name', 'aria-label': `${i + 1}번 인물 이름`, maxlength: '30',
      oninput: (e) => { r.name = e.target.value; saveScript(); },
      onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); textIn.focus(); } } });
    const textIn = el('input', { placeholder: '대사를 입력하세요.', value: r.text, 'data-f': 'text', 'aria-label': `${i + 1}번 대사`, maxlength: '300',
      oninput: (e) => { r.text = e.target.value; saveScript(); },
      onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); SV.script.splice(i + 1, 0, { name: '', text: '' }); saveScript(); renderRows(i + 1, 'name'); } } });
    return el('div', { class: 'srow' }, el('span', { class: 'no', text: String(i + 1).padStart(2, '0') }), nameIn, el('span', { class: 'colon', text: ':' }), textIn);
  }));
  if (focusIdx != null) SV.rowsBox.children[focusIdx].querySelector(`[data-f=${focusField}]`).focus();
}
async function runFeedback() {
  SV.grid.classList.add('split');
  SV.fbBox.classList.remove('hidden');
  SV.fbBox.replaceChildren(el('p', { class: 'loading' }, el('span', { class: 'dots', text: 'AI가 문법과 어휘를 살펴보는 중이에요' })));
  const lines = SV.script.map((r) => ({ name: r.name, text: r.text }));
  try {
    const r = await api('/api/feedback', { body: { lines } });
    SV.fb = { items: r.items.map((it) => ({ ...it, level: 0, status: 'wait', draft: it.original })), engine: r.engine };
  } catch (e) {
    SV.fb = { items: [], error: e.message };
  }
  renderFb();
}
function closeFeedback() { SV.grid.classList.remove('split'); SV.fbBox.classList.add('hidden'); }
function renderFb() {
  const fb = SV.fb;
  const head = el('div', { class: 'hd' }, el('div', {}, el('h3', { text: 'AI 피드백' }), el('p', { text: '1차 점검 · 문법과 어휘' })),
    el('button', { class: 'btn btn-dark', id: 'note-btn', onclick: openNoteModal }, icon('mail'), '선생님께 쪽지 보내기'));
  const body = [head, el('div', { class: 'notice', text: 'AI 제안은 참고용이에요. 헷갈리는 표현은 선생님께 확인해 보세요.' })];
  if (fb.error) body.push(el('p', { class: 'loading', text: fb.error }));
  else if (!fb.items.length) body.push(el('p', { class: 'loading', text: SV.script.some((r) => r.text.trim()) ? '고칠 곳을 찾지 못했어요. 잘 썼어요! 🎉' : '먼저 대사를 입력한 뒤 피드백을 눌러 주세요.' }));
  fb.items.forEach((it, idx) => body.push(fbItem(it, idx)));
  body.push(el('div', {}, el('button', { class: 'btn btn-soft', id: 'fb-close', text: '피드백 닫기', onclick: closeFeedback })));
  SV.fbBox.replaceChildren(...body);
}
const STATUS = { wait: '검토 대기', fixed: '수정 완료', kept: '내 글 유지' };
function fbItem(it, idx) {
  const input = el('input', { value: it.draft, 'aria-label': `${idx + 1}번 문장 수정`, 'data-idx': idx, oninput: (e) => { it.draft = e.target.value; } });
  const hints = [];
  for (let i = 0; i < it.level; i++) hints.push(el('div', { class: 'hintbox' }, el('small', { text: `힌트 ${i + 1}/3` }), it.hints[i]));
  if (it.msg) hints.push(el('div', { class: 'hintbox warn', text: it.msg }));
  const done = it.status !== 'wait';
  return el('div', { class: 'fitem' + (done ? ' done' : ''), 'data-status': it.status },
    el('div', { class: 'meta' }, el('span', {}, String(idx + 1).padStart(2, '0') + ' / ', el('b', { text: `${it.kind} · ${it.sub}` })), el('span', { class: 'st ' + (it.status === 'fixed' ? 'done' : ''), text: STATUS[it.status] })),
    el('div', { class: 'line' }, input,
      el('button', { class: 'btn btn-soft', 'data-act': 'hint', text: '힌트', disabled: done || it.level >= 3, onclick: () => { it.level = Math.min(3, it.level + 1); it.msg = ''; renderFb(); } }),
      el('button', { class: 'btn btn-white', 'data-act': 'keep', text: '내 글 유지', disabled: done, onclick: () => { it.status = 'kept'; it.msg = ''; renderFb(); } }),
      el('button', { class: 'btn btn-dark', 'data-act': 'ok', text: '확인', disabled: done, onclick: () => confirmFix(it) })),
    ...hints);
}
const norm = (s) => s.replace(/\s+/g, ' ').trim();
async function confirmFix(it) {
  if (norm(it.draft) === norm(it.original)) { it.msg = '아직 그대로예요. 문장을 고쳐 보거나 힌트를 눌러 보세요.'; renderFb(); return; }
  let ok = norm(it.draft).toLowerCase() === norm(it.corrected).toLowerCase();
  if (!ok) {
    try { const r = await api('/api/feedback', { body: { lines: [{ name: '', text: it.draft }] } }); ok = r.items.length === 0; } catch { ok = false; }
  }
  if (ok) {
    it.status = 'fixed'; it.msg = '';
    const row = SV.script[it.line];
    if (row) { row.text = it.draft; saveScript(); renderRows(); }
  } else it.msg = '아직 고칠 부분이 남아 있어요. 힌트를 눌러 보세요.';
  renderFb();
}

// 쪽지 보내기 팝업
function openNoteModal() {
  const sender = el('input', { value: SV.session.name, maxlength: '20', id: 'note-sender' });
  const title = el('input', { placeholder: '예: invest in / invest on 표현 질문', maxlength: '80', id: 'note-title' });
  const body = el('textarea', { placeholder: '선생님께 확인하고 싶은 내용을 적어 주세요.', maxlength: '1000', id: 'note-body' });
  const err = el('p', { class: 'err' });
  const m = modal('선생님께 쪽지 보내기', 'AI 피드백으로도 헷갈리는 표현을 선생님께 확인해 보세요.',
    el('form', { onsubmit: async (e) => {
      e.preventDefault();
      if (!title.value.trim() || !body.value.trim()) { err.textContent = '제목과 내용을 입력해 주세요.'; return; }
      try {
        await api('/api/notes', { body: { sessionId: SV.session.id, sender: sender.value, title: title.value, body: body.value } });
        m.close(); toast('선생님께 쪽지를 보냈어요.');
      } catch (ex) { err.textContent = ex.message; }
    } },
    el('label', { class: 'field' }, el('span', { text: '보내는 사람' }), sender),
    el('label', { class: 'field' }, el('span', { text: '제목' }), title),
    el('label', { class: 'field' }, el('span', { text: '내용' }), body),
    err,
    el('div', { class: 'actions' }, el('button', { type: 'button', class: 'btn btn-soft', text: '취소', onclick: () => m.close() }), el('button', { class: 'btn btn-dark', id: 'note-send', type: 'submit' }, icon('mail'), '쪽지 보내기'))));
  title.focus();
}

// 학생이 보는 답장
async function pollMyNotes() {
  if (!SV.session) return;
  try {
    const r = await api('/api/notes?sessionId=' + SV.session.id);
    SV.myNotes = r.notes;
    SV.noteBadge.textContent = r.unseenReplies;
    SV.noteBadge.classList.toggle('hidden', !r.unseenReplies);
  } catch { /* 무시 */ }
}
async function openMyNotes() {
  await pollMyNotes();
  const notes = SV.myNotes || [];
  const list = el('div', { id: 'my-note-list' }, notes.length ? notes.map((n) => el('div', { class: 'box', style: 'padding:18px 22px;margin-bottom:12px' },
    el('div', { class: 'm' }, fmtTime(n.createdAt), ' · ', n.replied ? '답변 완료' : '답변 대기 중'),
    el('h3', { style: 'font-size:18px', text: n.title }), el('div', { class: 'bd', text: n.body }),
    n.reply ? el('div', { class: 'rd', style: 'margin-top:12px;min-height:0;background:#eef4e9;border-radius:14px;padding:12px 16px' }, el('small', { style: 'display:block;color:#6b7a72;margin-bottom:4px', text: '선생님의 답장' }), n.reply.body) : null))
    : el('p', { class: 'empty', text: '보낸 쪽지가 아직 없어요.' }));
  modal('내 쪽지함', '선생님께 보낸 쪽지와 답장을 확인해요.', list);
  if (notes.some((n) => n.reply && !n.reply.seen)) { await api('/api/notes/seen', { body: { sessionId: SV.session.id } }); pollMyNotes(); }
}

// ---------- 관리자 ----------
function openAdminLogin() {
  if (sessionStorage.getItem('gt.admin')) return showAdmin();
  const pw = el('input', { type: 'password', placeholder: '비밀번호', id: 'admin-pw', autocomplete: 'current-password' });
  const err = el('p', { class: 'err' });
  const m = modal('관리자 화면', '교사 비밀번호를 입력해 주세요.',
    el('form', { onsubmit: async (e) => {
      e.preventDefault();
      try {
        const r = await api('/api/admin/login', { body: { password: pw.value } });
        sessionStorage.setItem('gt.admin', r.token); m.close(); showAdmin();
      } catch (ex) { err.textContent = ex.message; pw.select(); }
    } },
    el('label', { class: 'field' }, el('span', { text: '비밀번호' }), pw), err,
    el('div', { class: 'actions' }, el('button', { type: 'button', class: 'btn btn-soft', text: '취소', onclick: () => m.close() }), el('button', { class: 'btn btn-dark', id: 'admin-enter', type: 'submit', text: '입장' }))));
  pw.focus();
}
const AD = { page: 'overview', team: 'env-A', note: null, overview: null, notes: [] };
function adminLogout() { sessionStorage.removeItem('gt.admin'); clearTimers(); showStart(); }
async function showAdmin() {
  clearTimers();
  AD.page = 'overview';
  await refreshAdmin();
  timers.push(setInterval(async () => { if (AD.page !== 'reply') { await refreshAdmin(); } }, 8000));
}
async function refreshAdmin() {
  try {
    AD.overview = await api('/api/admin/overview');
    if (AD.page === 'notes') AD.notes = (await api('/api/admin/notes?team=' + AD.team)).notes;
  } catch (e) { if (e.status === 401) return adminLogout(); }
  renderAdmin();
}
function renderAdmin() {
  const pending = AD.overview ? AD.overview.pending : 0;
  const nav = (id, ic, label) => el('button', { class: 'nav on', 'data-nav': id, onclick: () => { goAdmin(id); } }, icon(ic), label);
  const crumb = el('div', { class: 'crumb' }, '수업 관리  /  ', el('b', { text: '영어 역할극' }));
  const top = el('div', { class: 'atop' }, crumb,
    el('button', { class: 'btn btn-white', id: 'admin-mail', onclick: () => { AD.team = (AD.overview.teams.find((t) => t.pending) || AD.overview.teams[0]).key; goAdmin('notes'); } }, icon('mail'), '쪽지', pending ? el('span', { class: 'badge', id: 'admin-badge', text: String(pending) }) : null));
  let content;
  if (AD.page === 'overview') content = viewOverview();
  else if (AD.page === 'notes') content = viewNotes();
  else content = viewReply();
  $app.replaceChildren(el('div', { class: 'admin' },
    el('aside', { class: 'side' }, logo(), el('div', { class: 'sec', text: '교사 공간' }), nav('overview', 'mail', '쪽지함'),
      el('div', { class: 'org' }, '영어 역할극 수업', el('small', { text: '2학년 3반  ·  교사' })),
      el('button', { class: 'exit', text: '관리자 화면 나가기', onclick: adminLogout })),
    el('main', { class: 'amain' }, top, content)));
}
async function goAdmin(page) {
  AD.page = page;
  if (page === 'notes') { AD.notes = (await api('/api/admin/notes?team=' + AD.team)).notes; }
  renderAdmin();
}
function viewOverview() {
  return el('div', {}, el('h1', { class: 'atitle', text: '쪽지함' }), el('p', { class: 'asub', text: '팀별 구성원과 받은 쪽지의 누적 건수를 확인하세요.' }),
    el('div', { class: 'tgrid' }, AD.overview.teams.map((t) => el('section', { class: `tcard ${t.stance}`, 'data-team': t.key },
      el('div', { class: 'th' }, t.label.replace('환경 보호', '환경보호'),
        el('button', { class: 'btn btn-white', 'data-open': t.key, onclick: () => { AD.team = t.key; goAdmin('notes'); } }, icon('mail'), '쪽지', t.pending ? el('span', { class: 'badge', text: String(t.pending) }) : null)),
      el('div', { class: 'tb' }, el('small', { text: `구성원 ${t.members.length}명 · 받은 쪽지 ${t.total}건` }),
        el('div', { class: 'rubrics' }, (t.rubric || []).map((r) => el('div', { class: 'rb' }, el('b', { text: r.name }), el('span', { class: 'tag ' + JCLS[r.judgment], text: `${JLABEL[r.judgment]} ${r.total}/12` }), el('small', { text: RUBRIC_NAMES.map(([k, n]) => `${n} ${r.scores[k]}`).join(' · ') })))),
        el('div', { class: 'members' }, t.members.length ? t.members.map((m, i) => el('span', {}, el('i', { text: String(i + 1).padStart(2, '0') }), m)) : el('span', { text: '아직 입장한 학생이 없어요.' })))))));
}
function viewNotes() {
  const team = AD.overview.teams.find((t) => t.key === AD.team);
  const pend = AD.notes.filter((n) => !n.replied).length;
  return el('div', {}, el('h1', { class: 'atitle', text: '쪽지함' }), el('p', { class: 'asub', text: '학생이 확인을 요청한 문법과 어휘 쪽지예요.' }),
    el('div', { class: 'tabs2' }, AD.overview.teams.map((t) => el('button', { class: t.key === AD.team ? 'on' : '', 'data-tab': t.key, onclick: () => { AD.team = t.key; goAdmin('notes'); } }, t.label, t.pending ? el('span', { class: 'badge', text: String(t.pending) }) : null))),
    el('div', { class: 'listhead' }, `받은 쪽지 ${AD.notes.length}건`, pend ? el('span', { class: 'chip beige', text: `미완료 ${pend}건` }) : null),
    AD.notes.length ? AD.notes.map(noteCard) : el('p', { class: 'empty', text: `${team.label}에서 받은 쪽지가 아직 없어요.` }));
}
function noteCard(n) {
  return el('div', { class: 'note ' + (n.read ? 'read' : 'unread'), 'data-note': n.id, onclick: () => openNote(n) },
    el('div', { class: 'info' }, el('div', { class: 'who' }, n.sender, '·', fmtTime(n.createdAt), el('span', { class: 'rs ' + (n.read ? 'r' : 'u'), text: n.read ? '읽음' : '읽지 않음' }), el('span', { class: 'chip ' + (n.replied ? 'done' : 'beige'), text: n.replied ? '답변 완료' : '미완료' })),
      el('div', { class: 'ttl', text: n.title }), el('div', { class: 'pv', text: n.body })),
    el('div', { class: 'side-r' }, el('button', { class: 'btn ' + (n.replied ? 'btn-soft' : 'btn-dark'), 'data-reply': n.id, onclick: (e) => { e.stopPropagation(); openNote(n); } }, n.replied ? '답변 보기' : [icon('arrow'), '답장하기'])));
}
async function openNote(n) {
  if (!n.read) { api('/api/admin/notes/' + n.id + '/read', { method: 'POST', body: {} }).catch(() => {}); n.read = true; }
  AD.note = n; AD.page = 'reply'; renderAdmin();
}
function viewReply() {
  const n = AD.note;
  const meta = el('div', { class: 'box' }, el('div', { class: 'm', text: `${n.sender}  ·  ${fmtTime(n.createdAt)}` }), el('h3', { text: n.title }), el('div', { class: 'bd', text: n.body }));
  const back = el('button', { class: 'btn btn-soft back', id: 'back-list', onclick: () => goAdmin('notes') }, icon('back'), '쪽지함으로');
  if (n.replied) {
    return el('div', {}, back, el('h1', { class: 'atitle', text: '답변 보기' }), el('p', { class: 'asub', text: '학생에게 전달한 답변을 확인하세요.' }), meta,
      el('div', { class: 'box' }, el('h4', { text: '답장 내용' }), el('div', { class: 'rd', id: 'reply-view', text: n.reply.body })));
  }
  const ta = el('textarea', { id: 'reply-body', placeholder: '학생에게 보낼 답장을 입력하세요.' });
  return el('div', {}, back, el('h1', { class: 'atitle', text: '답장하기' }), el('p', { class: 'asub', text: '학생의 질문을 확인하고 답변을 작성하세요.' }), meta,
    el('div', { class: 'box' }, el('h4', { text: '답장 내용' }), ta,
      el('div', { class: 'btnrow' }, el('button', { class: 'btn btn-soft', text: '취소', onclick: () => goAdmin('notes') }),
        el('button', { class: 'btn btn-dark', id: 'reply-send', onclick: async () => {
          if (!ta.value.trim()) { ta.focus(); return; }
          try {
            await api('/api/admin/notes/' + n.id + '/reply', { body: { body: ta.value } });
            await refreshAdmin(); AD.page = 'notes'; AD.notes = (await api('/api/admin/notes?team=' + AD.team)).notes; renderAdmin();
            toast('답장을 보냈습니다.');
          } catch (e) { toast(e.message); }
        } }, icon('mail'), '답장 보내기'))));
}

// ---------- 시작 ----------
(function init() {
  const saved = JSON.parse(localStorage.getItem('gt.session') || 'null');
  if (saved && location.hash === '#student') showStudent(saved, 'chat');
  else showStart();
})();
