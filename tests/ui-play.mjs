// 浏览器端真人对打自动化测试：操控真实 DOM 完成叫分/出牌/不出，直到结算
import puppeteer from 'puppeteer-core';

const URL = process.env.URL || 'http://localhost:5173/#/game/doudizhu/single';
const SHOT = '/tmp';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: 'new',
  args: ['--no-sandbox', '--disable-gpu', '--window-size=1280,860'],
  defaultViewport: { width: 1280, height: 860 },
});
const page = await browser.newPage();
page.on('console', (m) => { if (m.type() === 'error') console.log('  [page error]', m.text()); });
await page.goto(URL, { waitUntil: 'networkidle2' });
await sleep(1500); // 等发牌动画

// 点击文本匹配且可用的按钮
async function clickBtn(texts) {
  return page.evaluate((texts) => {
    const btns = [...document.querySelectorAll('button')];
    for (const t of texts) {
      const b = btns.find((b) => b.textContent.trim().startsWith(t) && !b.disabled);
      if (b) { b.click(); return b.textContent.trim(); }
    }
    return null;
  }, texts);
}

async function readState() {
  return page.evaluate(() => {
    const all = [...document.querySelectorAll('button')];
    const byText = (t) => all.find((b) => b.textContent.trim().startsWith(t));
    const result = document.querySelector('.result-card');
    const hint = all.find((b) => b.textContent.trim() === '提示');
    const play = byText('出牌');
    const pass = all.find((b) => b.textContent.trim() === '不出');
    const bid = all.filter((b) => /^(不叫|1 分|2 分|3 分)/.test(b.textContent.trim()));
    return {
      finished: !!result,
      resultText: result ? result.innerText.replace(/\s+/g, ' ').trim() : null,
      myPlayTurn: !!(hint && !hint.disabled),
      playEnabled: !!(play && !play.disabled),
      passEnabled: !!(pass && !pass.disabled),
      bidTurn: bid.some((b) => !b.disabled),
      doubleTurn: all.some((b) => /^(明牌|加倍|不加倍)/.test(b.textContent.trim()) && !b.disabled),
      myHand: document.querySelectorAll('.hand .hand-slot').length,
      landlord: !!document.querySelector('.me-badge.landlord'),
      flash: document.querySelector('.boom')?.classList.contains('rocket') ? 'rocket'
        : document.querySelector('.boom') ? 'bomb' : null,
    };
  });
}

let plays = 0, passes = 0, bids = 0, bombs = 0, shotMid = false;
const t0 = Date.now();
let lastHand = 17;

console.log('▶ 打开单机斗地主，开始自动对打…');

while (Date.now() - t0 < 90000) {
  const s = await readState();

  if (s.finished) {
    await page.screenshot({ path: `${SHOT}/ui-result.png` });
    console.log('🏁 结算:', s.resultText);
    console.log(`   统计：出牌 ${plays} 次，不出 ${passes} 次，叫分 ${bids} 次，炸弹/王炸 ${bombs} 次`);
    break;
  }

  if (s.bidTurn) {
    const clicked = await clickBtn(['3 分', '2 分', '1 分', '不叫']);
    if (clicked) { bids++; console.log(`  叫分: ${clicked}`); }
    await sleep(700);
    continue;
  }

  if (s.doubleTurn) {
    // 优先明牌(测试 reveal 分支)，否则加倍
    const clicked = await clickBtn(['明牌', '加倍', '不加倍']);
    console.log(`  加倍选择: ${clicked}`);
    if (!shotMid) { await page.screenshot({ path: `${SHOT}/ui-double.png` }); }
    await sleep(800);
    continue;
  }

  if (s.myPlayTurn) {
    // 用「提示」自动选一手合法牌
    await clickBtn(['提示']);
    await sleep(450);
    const s2 = await readState();
    if (s2.flash) bombs++;
    if (s2.playEnabled) {
      await clickBtn(['出牌']);
      plays++;
      // 截一张中局图
      if (!shotMid && s.myHand <= 10) { await page.screenshot({ path: `${SHOT}/ui-mid.png` }); shotMid = true; }
    } else if (s2.passEnabled) {
      await clickBtn(['不出']);
      passes++;
    } else {
      // 兜底：手动点第一张牌再出
      await page.evaluate(() => document.querySelector('.hand .hand-slot .card')?.click());
      await sleep(200);
      await clickBtn(['出牌']);
      plays++;
    }
    if (s.myHand !== lastHand) lastHand = s.myHand;
    await sleep(550);
    continue;
  }

  // 轮到 AI，等待
  await sleep(400);
}

const final = await readState();
if (!final.finished) {
  await page.screenshot({ path: `${SHOT}/ui-timeout.png` });
  console.log('⚠ 未在时限内结束（可能卡住）。最后状态:', JSON.stringify(final));
  process.exitCode = 1;
}

await browser.close();
console.log('✓ 浏览器自动对打流程结束');
