// Produces store-size assets and framed screenshots from the actual app UI.
// PLAYWRIGHT_MODULE and SHARP_MODULE can point at provisioned runtime packages.
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const sharp = require(process.env.SHARP_MODULE || 'sharp');
const catalog = require('../data/catalog.json');
const out = path.resolve(__dirname, '../store-assets');
const base = process.env.QA_URL || 'http://127.0.0.1:8082';
const channel = name => Object.values(catalog.channels).find(c => c.name === name);
const names = ['Veritasium', '3Blue1Brown', 'Computerphile', 'Numberphile', 'Kurzgesagt – In a Nutshell'];
const entries = names.map(channel).filter(Boolean);
const library = {
  version: 1,
  collections: [
    { id: 'store-science', name: 'Science & discovery', parentId: null },
    { id: 'store-tech', name: 'Tech worth watching', parentId: null },
    { id: 'store-maths', name: 'A little more maths', parentId: null },
  ],
  bookmarks: Object.fromEntries(entries.map(c => [c.id, [c.name === 'Computerphile' ? 'store-tech' : ['3Blue1Brown', 'Numberphile'].includes(c.name) ? 'store-maths' : 'store-science']])),
};
async function fonts(page) { await page.waitForFunction(() => Array.from(document.fonts).some(f => f.family === 'atlas-feather' && f.status === 'loaded')); }
async function capture(page, name) { await fonts(page); await page.screenshot({ path: path.join(out, 'sources', name) }); }
function poster({ number, kicker, headline, description, screen }) {
  const src = fs.readFileSync(path.join(out, 'sources', screen)).toString('base64');
  const icon = fs.readFileSync(path.join(out, 'app-icon-512.png')).toString('base64');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
    *{box-sizing:border-box}html,body{margin:0;width:1080px;height:1920px;overflow:hidden}body{font-family:'Segoe UI',Arial,sans-serif;color:#202124;background:#fff;position:relative}
    .wash{position:absolute;left:-170px;top:760px;width:1430px;height:1430px;border-radius:50%;background:radial-gradient(circle at 50% 40%,#ffe5e8 0%,#fff5f6 45%,#fff 72%)}
    .ring{position:absolute;border:2px solid #f4c6cc;border-radius:50%;width:1300px;height:1300px;left:-110px;top:810px}.ring.two{width:1460px;height:1460px;left:-190px;top:730px;border-color:#fae2e5}
    header{position:absolute;left:76px;right:76px;top:62px;display:flex;align-items:center;gap:17px}.logo{width:56px;height:56px;border-radius:15px}.brand{font-size:31px;font-weight:650;letter-spacing:-.8px}.step{margin-left:auto;font-size:22px;color:#8b4c54;letter-spacing:4px}
    .copy{position:absolute;left:76px;right:76px;top:165px}.kicker{font-size:20px;font-weight:700;letter-spacing:3px;color:#c21822;margin:0 0 20px}.headline{font-size:78px;line-height:1.08;letter-spacing:-3.5px;font-weight:700;margin:0 0 20px}.headline span{color:#c21822}.description{font-size:29px;line-height:1.42;color:#62656c;margin:0;max-width:900px}
    .phone{position:absolute;left:188px;top:530px;width:704px;padding:11px;border-radius:53px;background:linear-gradient(140deg,#6b6464,#1f1b1b 35%,#776b6b 75%,#332b2b);box-shadow:0 40px 80px #8f2e3026,0 8px 22px #7b23231a}
    .glass{border-radius:42px;overflow:hidden;background:white;line-height:0;border:1px solid #ddd}.screen{width:680px;height:1360px;display:block;object-fit:fill}
  </style></head><body><div class="wash"></div><div class="ring"></div><div class="ring two"></div><header><img class="logo" src="data:image/png;base64,${icon}"><div class="brand">Channel Atlas</div><div class="step">${number} / 03</div></header><section class="copy"><p class="kicker">${kicker}</p><h1 class="headline">${headline}</h1><p class="description">${description}</p></section><div class="phone"><div class="glass"><img class="screen" src="data:image/png;base64,${src}"></div></div></body></html>`;
}
(async () => {
  fs.mkdirSync(path.join(out, 'sources'), { recursive: true });
  fs.mkdirSync(path.join(out, 'phone-screenshots'), { recursive: true });
  // Dimensional/format conversion only: generated artwork itself is not redrawn.
  await sharp(path.join(out, 'sources/app-icon-master.png')).resize(512, 512).ensureAlpha().png().toFile(path.join(out, 'app-icon-512.png'));
  await sharp(path.join(out, 'sources/app-icon-master.png')).resize(1024, 1024).ensureAlpha().png().toFile(path.join(out, 'app-icon-1024.png'));
  await sharp(path.join(out, 'sources/feature-graphic-master.png')).resize(1024, 500, { fit: 'cover' }).flatten({ background: '#ffffff' }).removeAlpha().png().toFile(path.join(out, 'feature-graphic-1024x500.png'));
  const browser = await chromium.launch({ headless: true, channel: process.env.BROWSER_CHANNEL || 'msedge' });
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 3, reducedMotion: 'reduce' });
    await context.addInitScript(value => { localStorage.setItem('channel-atlas.auth.guest.v1', '1'); localStorage.setItem('channel-atlas.library.v1', JSON.stringify(value)); }, library);
    const page = await context.newPage();
    await page.goto(base); await page.getByText('Find your next rabbit hole.', { exact: true }).waitFor(); await fonts(page);
    await page.getByRole('button', { name: 'Open Sciences, 76 channels', exact: true }).click();
    await page.getByRole('button', { name: 'Open Maths, 7 channels', exact: true }).waitFor();
    await capture(page, '01-browse.png');
    await page.getByRole('textbox', { name: 'Search channels and topics' }).fill('physics');
    await page.getByRole('button', { name: 'This folder & subfolders', exact: true }).click();
    await page.getByRole('link', { name: /on YouTube$/ }).first().waitFor();
    await page.getByRole('textbox', { name: 'Search channels and topics' }).scrollIntoViewIfNeeded();
    const scroller = await page.getByRole('textbox', { name: 'Search channels and topics' }).evaluateHandle(el => { let p = el.parentElement; while(p && !(p.scrollHeight > p.clientHeight && ['auto','scroll'].includes(getComputedStyle(p).overflowY))) p = p.parentElement; return p; });
    const searchPosition = await page.getByRole('textbox', { name: 'Search channels and topics' }).evaluate(el => el.parentElement.getBoundingClientRect().top);
    await scroller.evaluate((el, searchTop) => { if(el) el.scrollTop += searchTop - el.getBoundingClientRect().top - 20; }, searchPosition);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await capture(page, '02-discover.png');
    await page.getByRole('tab', { name: /My library/ }).click();
    await page.getByRole('button', { name: 'Open Science & discovery, 2 channels', exact: true }).waitFor();
    await capture(page, '03-organize.png');
    await context.close();
    const marketing = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
    const panels = [
      { number: '01', kicker: 'A MAP FOR YOUR CURIOSITY', headline: 'Explore a world<br>of <span>channels.</span>', description: 'Follow topics through thoughtfully organized folders.', screen: '01-browse.png', file: '01-explore-1080x1920.png' },
      { number: '02', kicker: 'LESS SCROLLING. MORE DISCOVERY.', headline: 'Find your next<br><span>rabbit hole.</span>', description: 'Search the whole map, or dive into one topic.', screen: '02-discover.png', file: '02-discover-1080x1920.png' },
      { number: '03', kicker: 'KEEP WHAT YOU LOVE', headline: 'Your favorites.<br><span>Your folders.</span>', description: 'Bookmark great channels. Make them feel at home.', screen: '03-organize.png', file: '03-organize-1080x1920.png' },
    ];
    for(const panel of panels) { const html = poster(panel); fs.writeFileSync(path.join(out, 'sources', `poster-${panel.number}.html`), html); await marketing.setContent(html); await marketing.evaluate(() => document.fonts.ready); await marketing.screenshot({ path: path.join(out, 'phone-screenshots', panel.file) }); }
    await marketing.close();
  } finally { await browser.close(); }
  const files = ['app-icon-512.png','app-icon-1024.png','feature-graphic-1024x500.png',...fs.readdirSync(path.join(out,'phone-screenshots')).filter(f=>f.endsWith('.png')).map(f=>'phone-screenshots/'+f)];
  const metadata = [];
  for(const file of files) { const full = path.join(out,file); const m = await sharp(full).metadata(); metadata.push({file,width:m.width,height:m.height,channels:m.channels,bytes:fs.statSync(full).size}); }
  fs.writeFileSync(path.join(out,'asset-manifest.json'),JSON.stringify(metadata,null,2)); console.log(JSON.stringify(metadata,null,2));
})().catch(error => { console.error(error); process.exitCode = 1; });
