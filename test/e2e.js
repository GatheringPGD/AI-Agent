'use strict';
// E2E: 실제 브라우저로 주요 흐름 검증.  실행: npm i -D playwright-core && npm test
// (Edge/Chrome 이 설치되어 있어야 함. 스크린샷은 SHOTS 환경변수 폴더에 저장)
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'greentalk-'));
process.env.LLM_PROVIDER = 'mock';
process.env.ADMIN_PASSWORD = 'pw-test';
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const server = require('../server');

const SHOTS = process.env.SHOTS || path.join(os.tmpdir(), 'greentalk-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const step = (m) => console.log('✔', m);

(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = 'http://localhost:' + server.address().port;
  let browser;
  for (const channel of ['msedge', 'chrome', undefined]) {
    try { browser = await chromium.launch({ channel, headless: true }); break; } catch { /* 다음 */ }
  }
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const stu = await ctx.newPage();
  const shot = (p, n) => p.screenshot({ path: path.join(SHOTS, n + '.png') });
  stu.on('pageerror', (e) => { throw e; });

  // 1. 시작 화면 → 입장 선택
  await stu.goto(base);
  await stu.waitForSelector('.stance');
  await shot(stu, '01-start');
  await stu.click('[data-stance=env]');
  await stu.fill('#f-name', '김민아');
  await stu.click('[data-team=A]');
  await stu.click('button[type=submit]');
  await stu.waitForSelector('#chat-input');
  assert.match(await stu.textContent('.pill'), /환경 보호/);
  step('입장 선택 → AI 토론 탭');

  const { verdictFrom } = require('../lib/llm');
assert.equal(verdictFrom({ objectivity: 2, reliability: 0, relevance: 2, sufficiency: 2, logic: 2, balance: 2 }).judgment, 'partial');
assert.equal(verdictFrom({ objectivity: 2, reliability: 2, relevance: 2, sufficiency: 2, logic: 2, balance: 2 }).judgment, 'sufficient');
assert.equal(verdictFrom({ objectivity: 1, reliability: 1, relevance: 1, sufficiency: 1, logic: 1, balance: 1 }).judgment, 'insufficient');
// 2. 채팅: 근거 불충분 → 근거 충분
  await stu.fill('#chat-input', '기업은 자연을 보호해야 한다.');
  await stu.press('#chat-input', 'Enter');
  await stu.waitForSelector('.speech .judge');
  assert.match(await stu.textContent('.speech .judge'), /근거 불충분/);
  await stu.fill('#chat-input', '기업은 자연을 보호해야 한다. 왜냐하면 환경부 보고서에 따르면 공장 오염 때문에 물이 30% 줄었다는 연구 결과가 있기 때문이다. 물론 비용이 들지만 장기적으로 이익이다.');
  await stu.press('#chat-input', 'Enter');
  await stu.waitForFunction(() => /근거 충분/.test(document.querySelector('.speech .judge')?.textContent || ''));
  await stu.waitForTimeout(300);
  await shot(stu, '02-chat');
  step('주장·근거 판정 (불충분 → 충분)');

  // 3. + 메뉴 → 요약 대화문
  await stu.click('#plus-btn');
  assert.ok(await stu.isVisible('#menu-history') && await stu.isVisible('#menu-summary'));
  await shot(stu, '03-plus-menu');
  await stu.click('#menu-summary');
  await stu.waitForSelector('#summary .row.me');
  const summaryText = await stu.textContent('#summary');
  assert.match(summaryText, /학생의 주장/); assert.match(summaryText, /AI의 주장/);
  assert.match(summaryText, /근거 불충분/); assert.match(summaryText, /근거 충분/);
  await stu.waitForTimeout(600);
  await shot(stu, '04-summary');
  await stu.click('#summary-close');
  assert.equal(await stu.locator('#summary').count(), 0);
  step('요약 대화문 패널 열기/닫기');

  // 4. 전체 대화문 + 고양이 애니메이션
  await stu.click('#plus-btn'); await stu.click('#menu-history');
  await stu.waitForTimeout(350);
  await shot(stu, '05-cat-jump');
  await stu.waitForSelector('#history .msg.me');
  assert.equal(await stu.locator('#history .msg').count(), 4);
  await stu.waitForTimeout(700);
  await shot(stu, '06-history');
  const op = await stu.evaluate(() => getComputedStyle(document.querySelector('.cat')).opacity);
  assert.equal(op, '0');
  await stu.click('#history-close');
  await stu.waitForTimeout(450);
  await shot(stu, '07-cat-return');
  await stu.waitForTimeout(900);
  assert.equal(await stu.evaluate(() => getComputedStyle(document.querySelector('.cat')).opacity), '1');
  step('전체 대화문 + 고양이 점프/페이드 및 복귀');

  // 5. 대본 탭 / Enter 줄 추가
  await stu.click('#to-script');
  await stu.waitForSelector('#rows');
  const rows0 = await stu.locator('.srow').count();
  const inputs = stu.locator('.srow').first();
  await inputs.locator('[data-f=name]').fill('Mina');
  await inputs.locator('[data-f=text]').fill('Our company need to reduce waste.');
  await inputs.locator('[data-f=text]').press('Enter');
  assert.equal(await stu.locator('.srow').count(), rows0 + 1);
  const second = stu.locator('.srow').nth(1);
  assert.equal(await second.locator('[data-f=name]').evaluate((n) => n === document.activeElement), true);
  await second.locator('[data-f=name]').fill('Joon');
  await second.locator('[data-f=text]').fill('We can invest on cleaner technology.');
  await shot(stu, '08-script');
  step('대본 탭 이동, Enter 로 줄 추가');

  // 6. 피드백 패널 + 3단계 힌트
  await stu.click('#fb-btn');
  await stu.waitForSelector('.fitem', { timeout: 30000 });
  assert.ok((await stu.locator('.fitem').count()) >= 1);
  const gridCols = await stu.evaluate(() => getComputedStyle(document.querySelector('.script-grid')).gridTemplateColumns.split(' ').length);
  assert.equal(gridCols, 2);
  const first = stu.locator('.fitem').first();
  await first.locator('[data-act=hint]').click();
  await stu.locator('.fitem').first().locator('[data-act=hint]').click();
  await stu.locator('.fitem').first().locator('[data-act=hint]').click();
  assert.equal(await stu.locator('.fitem').first().locator('.hintbox:not(.warn)').count(), 3);
  assert.equal(await stu.locator('.fitem').first().locator('[data-act=hint]').isDisabled(), true);
  await shot(stu, '09-feedback');
  const corrected = (await stu.locator('.fitem').first().locator('.hintbox').nth(2).textContent()).replace(/.*고친 문장:\s*/, '').trim();
  await stu.locator('.fitem').first().locator('input').fill(corrected);
  await stu.locator('.fitem').first().locator('[data-act=ok]').click();
  await stu.waitForFunction(() => document.querySelector('.fitem')?.dataset.status === 'fixed');
  const line1 = await stu.locator('.srow').first().locator('[data-f=text]').inputValue();
  assert.equal(line1, corrected);
  if (await stu.locator('.fitem').count() > 1) {
    await stu.locator('.fitem').nth(1).locator('[data-act=keep]').click();
    assert.equal(await stu.locator('.fitem').nth(1).getAttribute('data-status'), 'kept');
  }
  step('피드백 1/2 분할, 힌트 3단계, 확인/내 글 유지');

  // 7. 쪽지 보내기
  await stu.click('#note-btn');
  await stu.waitForSelector('#note-title');
  assert.equal(await stu.inputValue('#note-sender'), '김민아');
  await shot(stu, '10-note-modal');
  await stu.fill('#note-title', 'invest in / invest on 표현 질문');
  await stu.fill('#note-body', "'친환경 기술에 투자한다'에는 invest in이 맞나요?");
  await stu.click('#note-send');
  await stu.waitForSelector('.toast');
  step('쪽지 팝업으로 쪽지 전송');

  // 8. 관리자: 로그인(오류→성공) → 배지 → 읽음/답장
  const adm = await ctx.newPage();
  adm.on('pageerror', (e) => { throw e; });
  await adm.goto(base);
  await adm.click('text=관리자 화면');
  await adm.fill('#admin-pw', 'wrong');
  await adm.click('#admin-enter');
  await adm.waitForFunction(() => /올바르지/.test(document.querySelector('.err')?.textContent || ''));
  await adm.fill('#admin-pw', 'pw-test');
  await adm.click('#admin-enter');
  await adm.waitForSelector('.tcard');
  assert.equal(await adm.textContent('#admin-badge'), '1');
  assert.equal(await adm.locator('.tcard').count(), 4);
  await shot(adm, '11-admin-overview');
  await adm.click('[data-open=env-A]');
  await adm.waitForSelector('.note.unread');
  assert.equal(await adm.locator('.tabs2 button').count(), 4);
  assert.match(await adm.textContent('.note'), /읽지 않음/);
  assert.match(await adm.textContent('.note'), /미완료/);
  await shot(adm, '12-admin-list');
  await adm.click('[data-reply]');
  await adm.fill('#reply-body', '네, 투자하다는 invest in 을 써요.');
  await shot(adm, '13-admin-reply');
  await adm.click('#reply-send');
  await adm.waitForSelector('.toast');
  await adm.waitForSelector('.note.read');
  assert.match(await adm.textContent('.note'), /답변 완료/);
  assert.equal(await adm.locator('#admin-badge').count(), 0);
  const color = await adm.evaluate(() => getComputedStyle(document.querySelector('.note .ttl')).color);
  assert.notEqual(color, 'rgb(0, 0, 0)');
  await shot(adm, '14-admin-after');
  step('관리자 로그인, 배지, 읽음 처리, 답장, 상태 변경');

  // 9. 다른 팀 탭에는 쪽지가 안 쌓임
  await adm.click('[data-tab=profit-A]');
  await adm.waitForSelector('.empty');
  step('팀별 라우팅(다른 팀 탭은 비어 있음)');

  // 10. 학생이 답장 확인
  await stu.click('#my-notes');
  await stu.waitForSelector('#my-note-list .rd');
  assert.match(await stu.textContent('#my-note-list'), /invest in 을 써요/);
  await shot(stu, '15-student-reply');
  step('학생이 선생님 답장 확인');

  await browser.close();
  server.close();
  console.log('ALL OK. 스크린샷:', SHOTS);
  process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
