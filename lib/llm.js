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

const stanceName = { env: 'a company that puts environmental protection first', profit: 'a company that puts profit first' };

function debateSystem(stance) {
  const mine = stanceName[stance];
  const other = stanceName[stance === 'env' ? 'profit' : 'env'];
  return `You are "Momo", a friendly AI debate partner cat for Korean middle-school students practicing English. Debate topic: "Should companies put the environment or profit first?"
The student argues for ${mine}. You respectfully take the opposing view (${other}) as a devil's advocate.
The student writes an English opinion and reason. Judge it and answer ONLY with JSON:
{
 "judgment": "sufficient" or "insufficient",
 "reason": "ONE short Korean sentence explaining the judgment (validity, missing evidence, etc.)",
 "reply": "Your reply in SIMPLE English (CEFR A2-B1), 2-3 short sentences: briefly say whether the evidence is convincing, then raise ONE counterpoint or question from the opposing side.",
 "replyKo": "Natural Korean translation of reply",
 "studentSummary": "Korean, 1-2 sentences summarizing the student's claim and evidence",
 "aiSummary": "Korean, 1-2 sentences summarizing your feedback/counterpoint"
}
judgment: "sufficient" if the claim has a concrete, relevant reason, example, or data; "insufficient" if it is vague, missing a reason, or a logical leap.
If the student writes in Korean or goes off topic, judge "insufficient" and gently ask for an English opinion with a reason about the topic.`;
}

const EVIDENCE_WORDS = /(because|for example|for instance|since|so that|according|study|research|percent|%|news|report|\d{2,}|example|data)/i;

function mockDebate(stance, text) {
  const hasEvidence = text.trim().split(/\s+/).length >= 8 && EVIDENCE_WORDS.test(text);
  const hangul = /[가-힣]/.test(text);
  const otherKo = stance === 'env' ? '이윤' : '환경 보호';
  const short = text.length > 70 ? text.slice(0, 68) + '…' : text;
  let reply, replyKo;
  if (hangul) {
    reply = 'Please try in English. Tell me your opinion and one reason.';
    replyKo = '영어로 말해 볼까요? 의견과 이유를 하나 말해 주세요.';
  } else if (hasEvidence) {
    reply = stance === 'env'
      ? 'Good reason! But small companies may not have enough money to go green. What would you say to them?'
      : 'Good reason! But the planet is also in danger. Can profit last if nature is damaged?';
    replyKo = stance === 'env'
      ? '좋은 근거예요! 하지만 작은 기업은 친환경으로 바꿀 돈이 부족할 수 있어요. 그런 기업에는 뭐라고 말할래요?'
      : '좋은 근거예요! 하지만 지구도 위험해요. 자연이 망가지면 이윤이 계속될 수 있을까요?';
  } else {
    reply = 'I see your opinion, but I need a reason. Can you give one example or number?';
    replyKo = '의견은 알겠지만 이유가 필요해요. 예시나 숫자를 하나 말해 줄래요?';
  }
  return {
    judgment: hasEvidence ? 'sufficient' : 'insufficient',
    reason: hangul ? '영어로 주장과 이유를 써 주세요.' : hasEvidence ? '구체적인 이유나 사례가 포함되어 있어요.' : '주장을 뒷받침하는 구체적인 이유나 사례가 부족해요.',
    reply,
    replyKo,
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
    reply: s(o.reply, 'Can you tell me more?'),
    replyKo: s(o.replyKo, ''),
    studentSummary: s(o.studentSummary, ''),
    aiSummary: s(o.aiSummary, ''),
  };
}

async function debateTurn(stance, history, text) {
  const hist = history.slice(-10).map((m) => `${m.role === 'student' ? 'Student' : 'Momo'}: ${m.text}`).join('\n');
  const user = `${hist ? 'Conversation so far:\n' + hist + '\n\n' : ''}Student's new message:\n${text}`;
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

