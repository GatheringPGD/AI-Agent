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
 "judgment": "sufficient" 또는 "insufficient",
 "reason": "판단 이유를 한 문장으로 (타당성, 부족한 근거 등)",
 "reply": "학생에게 하는 답변, 쉬운 한국어 2~3문장: 근거가 설득력 있는지 간단히 말하고, 반대 입장에서 질문이나 반론을 하나 제시",
 "replyKo": "",
 "studentSummary": "학생의 주장과 근거를 1~2문장으로 요약",
 "aiSummary": "너의 피드백/반론을 1~2문장으로 요약"
}
판단 기준: 주장과 관련된 구체적인 이유(원인-결과), 사례, 수치·자료·출처 중 하나 이상이 있고 논리적 비약이 없으면 "sufficient". 이유가 없거나 막연한 느낌/의견뿐이거나 주제와 무관하거나 논리적 비약이 있으면 "insufficient".
학생이 영어로 쓰거나 주제에서 벗어나면 "insufficient"로 판단하고 한국어로 주장과 근거를 쓰도록 부드럽게 안내해라.`;
}

const EVIDENCE_WORDS = /(왜냐하면|때문|덕분|므로|예를 들어|예를 들면|예컨대|예시|사례|연구|조사|통계|자료|보고서|뉴스|기사|논문|퍼센트|%|\d{2,}|because|for example|according|study|research|percent)/i;

function mockDebate(stance, text) {
  const hangul = /[가-힣]/.test(text);
  const hasEvidence = hangul && text.trim().length >= 20 && EVIDENCE_WORDS.test(text);
  const otherKo = stance === 'env' ? '이윤' : '환경 보호';
  const short = text.length > 70 ? text.slice(0, 68) + '…' : text;
  let reply;
  if (!hangul) {
    reply = '한국어로 주장과 근거를 하나 말해 줄래요?';
  } else if (hasEvidence) {
    reply = stance === 'env'
      ? '좋은 근거예요! 하지만 작은 기업은 친환경으로 바꿀 돈이 부족할 수 있어요. 그런 기업에는 뭐라고 말할래요?'
      : '좋은 근거예요! 하지만 지구도 위험해요. 자연이 망가지면 이윤이 계속될 수 있을까요?';
  } else {
    reply = '의견은 알겠지만 이유가 필요해요. 예시나 숫자를 하나 말해 줄래요?';
  }
  return {
    judgment: hasEvidence ? 'sufficient' : 'insufficient',
    reason: !hangul ? '한국어로 주장과 근거를 써 주세요.' : hasEvidence ? '구체적인 이유나 사례가 포함되어 있어요.' : '주장을 뒷받침하는 구체적인 이유나 사례가 부족해요.',
    reply,
    replyKo: '',
    studentSummary: short,
    aiSummary: hasEvidence ? `${otherKo} 입장에서 근거가 모든 경우에 통하는지 반문함.` : '근거가 부족하다고 알려 주고 구체적인 예시를 요청함.',
  };
}

function normalizeDebate(o) {
  const j = String(o.judgment || '').toLowerCase().startsWith('suf') ? 'sufficient' : 'insufficient';
  const s = (v, d) => (typeof v === 'string' && v.trim() ? v.trim() : d);
  return {
    judgment: j,
    reason: s(o.reason, ''),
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
module.exports = { provider, generateJson, debateTurn, timeoutFetch, TOPIC };

