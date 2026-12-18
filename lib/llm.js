'use strict';
// 교체 가능한 LLM 공급자: gemini | openai(호환 API) | mock

const TOPIC = '기업은 이윤과 환경 보호 중 무엇을 우선해야 할까요?';

function provider() {
  const p = (process.env.LLM_PROVIDER || 'gemini').toLowerCase();
  if (p === 'gemini' && process.env.GEMINI_API_KEY) return 'gemini';
  if (p === 'openai' && process.env.OPENAI_API_KEY) return 'openai';
  return 'mock';
}

async function timeoutFetch(url, opts, ms = 25000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...opts, signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}

function parseJson(text) {
  if (!text) throw new Error('empty');
  const cleaned = text.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const m = cleaned.match(/\{[\s\S]*\}/);
    if (m) return JSON.parse(m[0]);
    throw new Error('invalid json');
  }
}

// system, user: 문자열. JSON 객체를 반환한다.
async function generateJson(system, user) {
  const p = provider();
  if (p === 'gemini') {
    const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
    const generationConfig = { responseMimeType: 'application/json', temperature: 0.6 };
    if (model.includes('2.5')) generationConfig.thinkingConfig = { thinkingBudget: 0 };
    const r = await timeoutFetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [{ text: user }] }],
          generationConfig,
        }),
      }
    );
    if (!r.ok) throw new Error('gemini ' + r.status + ' ' + (await r.text()).slice(0, 200));
    const j = await r.json();
    return parseJson(j.candidates?.[0]?.content?.parts?.map((x) => x.text).join(''));
  }
  if (p === 'openai') {
    const base = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
    const r = await timeoutFetch(base + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + process.env.OPENAI_API_KEY },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || 'llama-3.3-70b-versatile',
        temperature: 0.6,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      }),
    });
    if (!r.ok) throw new Error('openai ' + r.status + ' ' + (await r.text()).slice(0, 200));
    const j = await r.json();
    return parseJson(j.choices?.[0]?.message?.content);
  }
  throw new Error('no provider');
}

const stanceName = { env: '환경 보호를 우선하는 기업', profit: '이윤을 우선하는 기업' };

function debateSystem(stance) {
  const mine = stanceName[stance];
  const other = stanceName[stance === 'env' ? 'profit' : 'env'];
  return `너는 한국 중학생과 토론 연습을 하는 친근한 AI 고양이 "모모"야. 토론 주제: "기업은 환경과 이윤 중 무엇을 우선해야 할까요?"
학생은 ${mine} 입장이야. 너는 반대 입장(${other})에서 정중하게 반론하는 토론 상대야.
학생은 한국어로 주장과 근거를 쓴다. 판단하고 반드시 아래 JSON으로만 답해라(모든 값은 한국어):
{
 "scores": {"objectivity":0|1|2,"reliability":0|1|2,"relevance":0|1|2,"sufficiency":0|1|2,"logic":0|1|2,"balance":0|1|2},
 "reason": "점수가 가장 낮은 항목들을 짚어 무엇을 보완하면 좋은지 한국어 1~2문장",
 "reply": "학생에게 하는 답변, 쉬운 한국어 2~3문장: 근거가 설득력 있는지 간단히 말하고, 반대 입장에서 질문이나 반론을 하나 제시",
 "replyKo": "",
 "studentSummary": "학생의 주장과 근거를 1~2문장으로 요약",
 "aiSummary": "너의 피드백/반론을 1~2문장으로 요약"
}
채점 루브릭(엄격하고 객관적으로 채점. 각 항목 2/1/0점):
1 objectivity(객관성): 2=통계·실험·관찰·조사 결과 제시 / 1=구체적 사례는 있으나 객관적 자료 부족 / 0=개인적 경험·감정·추측에 의존
2 reliability(신뢰성): 2=출처와 조사 방법을 확인할 수 있는 신뢰할 만한 자료 / 1=출처는 있으나 신뢰성 확인 어려움 / 0=출처 없거나 신뢰하기 어려운 자료
3 relevance(관련성): 2=근거가 주장을 직접 뒷받침 / 1=간접적으로 관련 / 0=관련성 부족
4 sufficiency(충분성): 2=자료의 양·질·조사 범위가 주장을 뒷받침하기에 충분 / 1=일부 근거는 있으나 일반화 어려움 / 0=제한적인 사례만으로 결론
5 logic(논리적 타당성): 2=근거에서 주장으로 이어지는 논리적 설명이 타당 / 1=근거와 주장 사이 설명 부족 / 0=논리적 비약이나 인과관계 오류
6 balance(균형성): 2=반대 근거와 자료의 한계를 고려 / 1=일부 반대 근거만 고려 / 0=자신의 주장에 유리한 근거만 선택
출처 없는 개인 경험·의견·느낌은 낮게(0점) 채점해라. 총점과 최종 판정은 서버가 계산하니 scores만 정확히 줘라.
학생이 영어로 쓰거나 주제에서 벗어나면 모든 항목 0점으로 채점하고 한국어로 주장과 근거를 쓰도록 부드럽게 안내해라.`;
}

const ITEMS = [
  ['objectivity', '객관성'], ['reliability', '신뢰성'], ['relevance', '관련성'],
  ['sufficiency', '충분성'], ['logic', '논리적 타당성'], ['balance', '균형성'],
];
const FIX = {
  objectivity: '통계·실험·조사 결과 같은 객관적 자료를 넣어 보세요.',
  reliability: '자료의 출처(기관, 보고서, 기사 등)를 밝혀 보세요.',
  relevance: '근거가 내 주장을 직접 뒷받침하는지 확인해 보세요.',
  sufficiency: '사례를 하나 더 들어 일반화할 수 있게 해 보세요.',
  logic: '근거에서 주장으로 이어지는 이유를 한 문장 더 설명해 보세요.',
  balance: '반대 입장의 근거나 내 자료의 한계도 함께 생각해 보세요.',
};

function clampScore(v) {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(0, Math.min(2, n)) : 0;
}

// 총점 10~12 충분 / 7~9 부분적 / 0~6 불충분. 신뢰성·관련성이 0점이면 '충분'이 될 수 없다.
function verdictFrom(scores) {
  const sc = {};
  for (const [k] of ITEMS) sc[k] = clampScore(scores && scores[k]);
  const total = ITEMS.reduce((a, [k]) => a + sc[k], 0);
  let judgment = total >= 10 ? 'sufficient' : total >= 7 ? 'partial' : 'insufficient';
  if (judgment === 'sufficient' && (sc.reliability === 0 || sc.relevance === 0)) judgment = 'partial';
  return { scores: sc, total, judgment };
}

function weakFeedback(scores) {
  const weak = ITEMS.filter(([k]) => scores[k] < 2).sort((a, b) => scores[a[0]] - scores[b[0]]).slice(0, 2);
  if (!weak.length) return '모든 항목에서 근거가 탄탄해요!';
  return weak.map(([k, n]) => `${n}: ${FIX[k]}`).join(' ');
}

const RX = {
  data: /(통계|실험|조사 결과|설문|관찰|\d+\s*(%|퍼센트|명|배|도|톤|억|만|건)|\d{2,})/,
  example: /(예를 들어|예를 들면|예컨대|예시|사례|처럼)/,
  source: /(에 따르면|보고서|논문|뉴스|기사|통계청|IPCC|연구소|대학|유엔|UN|WHO|OECD|출처)/i,
  study: /(연구|조사|통계|자료|실험)/,
  cause: /(왜냐하면|때문|므로|따라서|그래서|덕분)/,
  counter: /(하지만|그러나|반면|물론|한계|다만)/g,
};

function mockScores(text) {
  const z = { objectivity: 0, reliability: 0, relevance: 0, sufficiency: 0, logic: 0, balance: 0 };
  if (!/[가-힣]/.test(text) || text.trim().length < 10) return z;
  const data = RX.data.test(text), ex = RX.example.test(text), src = RX.source.test(text), st = RX.study.test(text), cause = RX.cause.test(text);
  const long = text.trim().length >= 25;
  const counter = (text.match(RX.counter) || []).length;
  return {
    objectivity: data ? 2 : ex ? 1 : 0,
    reliability: src && (data || st) ? 2 : src || st ? 1 : 0,
    relevance: long && cause ? 2 : long ? 1 : 0,
    sufficiency: [data, ex, st].filter(Boolean).length >= 2 ? 2 : data || ex ? 1 : 0,
    logic: cause && long ? 2 : long ? 1 : 0,
    balance: counter >= 2 ? 2 : counter === 1 ? 1 : 0,
  };
}

function mockDebate(stance, text) {
  const hangul = /[가-힣]/.test(text);
  const v = verdictFrom(mockScores(text));
  const otherKo = stance === 'env' ? '이윤' : '환경 보호';
  const short = text.length > 70 ? text.slice(0, 68) + '…' : text;
  const reply = !hangul
    ? '한국어로 주장과 근거를 하나 말해 줄래요?'
    : v.judgment === 'sufficient'
      ? (stance === 'env'
        ? '탄탄한 근거예요! 하지만 작은 기업은 친환경으로 바꿀 돈이 부족할 수 있어요. 그런 기업에는 뭐라고 말할래요?'
        : '탄탄한 근거예요! 하지만 지구도 위험해요. 자연이 망가지면 이윤이 계속될 수 있을까요?')
      : '좋은 시도예요. 다만 근거가 더 필요해요. 출처가 있는 자료나 구체적인 사례를 하나 들어 줄래요?';
  return {
    ...v,
    reason: hangul ? weakFeedback(v.scores) : '한국어로 주장과 근거를 써 주세요.',
    reply,
    replyKo: '',
    studentSummary: short,
    aiSummary: v.judgment === 'sufficient' ? `${otherKo} 입장에서 근거가 모든 경우에 통하는지 반문함.` : '근거가 부족하다고 알려 주고 보완할 점을 안내함.',
  };
}

function normalizeDebate(o) {
  const v = verdictFrom(o.scores);
  const s = (x, d) => (typeof x === 'string' && x.trim() ? x.trim() : d);
  return {
    ...v,
    reason: s(o.reason, weakFeedback(v.scores)),
    reply: s(o.reply, '조금 더 자세히 말해 줄래요?'),
    replyKo: s(o.replyKo, ''),
    studentSummary: s(o.studentSummary, ''),
    aiSummary: s(o.aiSummary, ''),
  };
}
async function debateTurn(stance, history, text) {
  const hist = history.slice(-10).map((m) => `${m.role === 'student' ? '학생' : '모모'}: ${m.text}`).join('\n');
  const user = `${hist ? '지금까지의 대화:\n' + hist + '\n\n' : ''}학생의 새 메시지:\n${text}`;
  if (provider() !== 'mock') {
    try {
      const out = normalizeDebate(await generateJson(debateSystem(stance), user));
      if (!out.studentSummary) out.studentSummary = text.slice(0, 60);
      if (!out.aiSummary) out.aiSummary = out.replyKo.slice(0, 60);
      return { ...out, engine: provider() };
    } catch (e) {
      console.warn('[llm] 실패, mock 으로 대체:', e.message);
    }
  }
  return { ...mockDebate(stance, text), engine: 'mock' };
}
module.exports = { verdictFrom, ITEMS, provider, generateJson, debateTurn, timeoutFetch, TOPIC };

