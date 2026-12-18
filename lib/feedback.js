'use strict';
// 역할극 대본 문법·어휘 피드백
// 1) LanguageTool(규칙 기반 문법 검사) → 2) Datamuse(코퍼스 기반 연어·빈도) → 3) LLM(한국어 힌트 문장 다듬기, 선택)
// 오프라인이면 내장 규칙(정규식)으로 대체한다.
const { generateJson, provider, timeoutFetch } = require('./llm');

const LT_URL = () => process.env.LANGUAGETOOL_URL || 'https://api.languagetool.org/v2/check';
const LANG = () => process.env.SCRIPT_LANG || 'en-US';

async function languageTool(text) {
  const body = new URLSearchParams({ text, language: LANG(), level: 'default' });
  const r = await timeoutFetch(LT_URL(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body,
  }, 8000);
  if (!r.ok) throw new Error('languagetool ' + r.status);
  const j = await r.json();
  return j.matches || [];
}

// Datamuse: 바로 뒤에 자주 오는 단어(구글 북스 n-gram 기반 코퍼스 통계)
async function frequentFollowers(word) {
  try {
    const r = await timeoutFetch(
      `https://api.datamuse.com/words?rel_bga=${encodeURIComponent(word.toLowerCase())}&max=30&md=f`,
      {}, 5000
    );
    if (!r.ok) return [];
    const j = await r.json();
    return j
      .map((x) => ({ word: x.word, freq: Number((x.tags || []).find((t) => t.startsWith('f:'))?.slice(2) || 0) }))
      .sort((a, b) => b.freq - a.freq);
  } catch {
    return [];
  }
}

const OFFLINE_RULES = [
  { re: /\b(company|team|student|he|she|it)\s+(need|want|like|have|do|go)\b/i, kind: '문법', sub: '주어와 동사',
    fix: (m) => m[0].replace(/(need|want|like|have|do|go)$/i, (v) => (v === 'have' ? 'has' : v === 'do' ? 'does' : v === 'go' ? 'goes' : v + 's')),
    msg: '3인칭 단수 주어 뒤의 현재형 동사에는 -s를 붙여요.' },
  { re: /\binvest\s+on\b/i, kind: '어휘', sub: '전치사', fix: () => 'invest in', msg: '"투자하다"는 invest in 으로 써요.', prep: ['invest', 'in'] },
  { re: /\b(companies|students|people|we|they)\s+is\b/i, kind: '문법', sub: '주어와 동사', fix: (m) => m[0].replace(/is$/i, 'are'), msg: '복수 주어 뒤에는 is가 아니라 are를 써요.' },
  { re: /\b(dont|doesnt|cant|wont)\b/i, kind: '문법', sub: '축약형', fix: (m) => ({ dont: "don't", doesnt: "doesn't", cant: "can't", wont: "won't" }[m[0].toLowerCase()]), msg: '축약형에는 어포스트로피(\')가 필요해요.' },
];

function classify(m) {
  const id = `${m.rule?.id || ''} ${m.rule?.category?.id || ''}`.toUpperCase();
  if (/AGREEMENT|SUBJECT|VERB|TENSE|MODAL/.test(id)) return { kind: '문법', sub: '주어와 동사' };
  if (/PREPOSITION|PREP/.test(id)) return { kind: '어휘', sub: '전치사' };
  if (/CONFUSION|COLLOC|WORD_CHOICE|REDUNDANCY/.test(id)) return { kind: '어휘', sub: '단어 선택' };
  if (/ARTICLE|DET|A_AN|PLURAL|NNS/.test(id)) return { kind: '문법', sub: '관사·수' };
  if (/TYPO|SPELL|MORFOLOGIK/.test(id)) return { kind: '어휘', sub: '철자' };
  if (/PUNCT|CASING|UPPERCASE/.test(id)) return { kind: '문법', sub: '문장 부호·대소문자' };
  return { kind: '문법', sub: '문장 구조' };
}

function applyMatches(text, ms) {
  let out = text;
  [...ms].sort((a, b) => b.offset - a.offset).forEach((m) => {
    const rep = m.replacements?.[0]?.value;
    if (rep != null) out = out.slice(0, m.offset) + rep + out.slice(m.offset + m.length);
  });
  return out;
}

function wordBefore(text, offset) {
  const m = text.slice(0, offset).trim().match(/([A-Za-z']+)$/);
  return m ? m[1] : null;
}

async function checkLine(line, names) {
  const text = line.text.trim();
  if (text.split(/\s+/).length < 2 || /[가-힣]/.test(text)) return null;
  let matches = null;
  let source = 'languagetool';
  try {
    matches = (await languageTool(text)).filter((m) => m.replacements?.length);
    matches = matches.filter((m) => {
      const id = (m.rule?.id || '') + (m.rule?.category?.id || '');
      if (/MORFOLOGIK|SPELL|TYPOS/i.test(id)) {
        const w = text.slice(m.offset, m.offset + m.length).toLowerCase();
        if (names.has(w)) return false;
      }
      return true;
    });
  } catch {
    matches = null;
  }
  let item = null;
  if (matches && matches.length) {
    const corrected = applyMatches(text, matches);
    if (corrected !== text) {
      const first = matches[0];
      const c = classify(first);
      const prev = wordBefore(text, first.offset);
      const rep = first.replacements[0].value;
      item = { corrected, ...c, message: first.message, prev, rep, wrong: text.slice(first.offset, first.offset + first.length) };
    }
  }
  // 공개 LanguageTool 이 놓치는 흔한 오류(예: Our company need)는 내장 규칙으로 보완
  if (!item) {
    source = matches === null ? 'offline-rules' : 'languagetool+rules';
    for (const r of OFFLINE_RULES) {
      const m = text.match(r.re);
      if (m) {
        const corrected = text.replace(r.re, r.fix(m));
        item = { corrected, kind: r.kind, sub: r.sub, message: r.msg, prev: r.prep?.[0] || null, rep: r.prep?.[1] || null, wrong: m[0] };
        break;
      }
    }
  }
  if (!item) return null;

  let corpus = null;
  if (item.prev) {
    const fol = await frequentFollowers(item.prev);
    if (fol.length) {
      const top = fol.slice(0, 5).map((x) => x.word);
      const repWord = (item.rep || '').split(/\s+/)[0].toLowerCase();
      const rank = fol.findIndex((x) => x.word === repWord);
      corpus = { word: item.prev, top, repWord, rank: rank >= 0 ? rank + 1 : null };
    }
  }
  return { line: line.index, original: text, speaker: line.name, ...item, corpus, source };
}

function templateHints(it) {
  const h1 = `${it.kind} · ${it.sub} 부분에 고쳐야 할 곳이 있어요. 문장을 다시 읽어 보세요.`;
  let h2;
  if (it.corpus && it.corpus.rank) {
    h2 = `코퍼스(Datamuse)에서 "${it.corpus.word}" 바로 뒤에 자주 오는 말은 ${it.corpus.top.join(', ')} 순이에요. 그중 "${it.corpus.repWord}"이(가) ${it.corpus.rank}위예요.`;
  } else if (it.corpus) {
    h2 = `"${it.corpus.word}" 뒤에 자주 오는 말은 ${it.corpus.top.join(', ')} 이에요. 지금 쓴 "${it.wrong}"과(와) 비교해 보세요.`;
  } else {
    h2 = it.message ? `${it.message} (“${it.wrong}” 부분을 살펴보세요.)` : `“${it.wrong}” 부분을 살펴보세요.`;
  }
  return [h1, h2, `고친 문장: ${it.corrected}`];
}

async function llmHints(items) {
  const system = `You help Korean middle-school students fix English role-play lines. For each item write three Korean hints (easy, friendly, 1 sentence each): hint1 = only the TYPE of error (do not reveal the answer), hint2 = more specific clue that uses the given corpus frequency evidence if present (still do not give the full corrected sentence), hint3 = "고친 문장: <corrected sentence>" plus a very short reason. Answer ONLY JSON: {"items":[{"i":0,"hints":["...","...","..."]}]}`;
  const user = JSON.stringify(items.map((it, i) => ({
    i, original: it.original, corrected: it.corrected, category: `${it.kind}/${it.sub}`, tool_message: it.message, corpus: it.corpus,
  })));
  const out = await generateJson(system, user);
  return out.items || [];
}

async function scriptFeedback(lines) {
  const names = new Set(lines.map((l) => (l.name || '').toLowerCase()).filter(Boolean));
  const targets = lines.filter((l) => (l.text || '').trim());
  const results = (await Promise.all(targets.map((l) => checkLine(l, names).catch(() => null)))).filter(Boolean);
  results.forEach((it) => { it.hints = templateHints(it); });
  let engine = 'template';
  if (results.length && provider() !== 'mock') {
    try {
      const hs = await llmHints(results);
      hs.forEach((h) => {
        const it = results[h.i];
        if (it && Array.isArray(h.hints) && h.hints.length === 3 && h.hints.every((x) => typeof x === 'string' && x)) {
          if (!h.hints[2].includes(it.corrected)) h.hints[2] = `고친 문장: ${it.corrected}`;
          it.hints = h.hints;
        }
      });
      engine = provider();
    } catch (e) {
      console.warn('[feedback] LLM 힌트 실패, 템플릿 사용:', e.message);
    }
  }
  return { items: results, engine, source: results[0]?.source || 'languagetool' };
}

module.exports = { scriptFeedback };
