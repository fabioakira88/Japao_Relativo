// Run with Playwright installed. All POSTs are intercepted, including in --live mode.
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium, webkit} = require('playwright');

const live = process.argv.includes('--live');
const url = 'https://japaorelativo.com/encomendas/';
const endpoint = 'https://formsubmit.co/ajax/k0smos@muse.ai';
const directory = path.resolve(__dirname, '../SITE/encomendas');
const fields = {
  Nome: 'Teste JR', 'E-mail': 'teste@example.com', WhatsApp: '(11) 99999-0000',
  Produto: 'Teste técnico – não comprar\nhttps://example.com/?a=1&b=2',
  Cidade: 'São Paulo', Estado: 'SP', Observações: 'Azul + branco'
};

async function test(browser, width, height) {
  const mobile = width < 1000;
  const context = await browser.newContext({
    viewport: {width, height}, isMobile: mobile, hasTouch: mobile,
    reducedMotion: 'reduce', serviceWorkers: 'block'
  });
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  const errors = [];
  const requests = [];
  page.on('pageerror', err => errors.push(err.message));
  let respond;
  await context.route('**/*', async route => {
    const req = route.request();
    if (req.method() === 'POST') {
      assert.equal(req.url(), endpoint);
      requests.push(Object.fromEntries(new URLSearchParams(req.postData())));
      return respond(route);
    }
    if (req.method() !== 'GET' || !req.url().startsWith(url)) return route.abort();
    if (live) return route.continue();
    const name = path.basename(new URL(req.url()).pathname) || 'index.html';
    return route.fulfill({path: path.join(directory, name === 'encomendas' ? 'index.html' : name)});
  });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {value: undefined});
    const later = window.setTimeout;
    window.setTimeout = (fn, ms, ...args) => later(fn, ms === 20000 ? 800 : ms, ...args);
  });
  await page.goto(url);
  const field = name => page.locator('[name="' + name + '"]');
  const submit = page.locator('[type=submit]');
  const status = page.locator('.feedback');
  const feedback = async text => status.filter({hasText: text}).waitFor();
  const fill = async () => {
    await page.locator('.category').first().click();
    for (const [name, value] of Object.entries(fields)) {
      if (name === 'Estado') await field(name).selectOption(value);
      else await field(name).fill(value);
    }
  };
  const fit = async () => assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await fit();
  assert((await field('Estado').boundingBox()).height >= 44);
  assert.equal(await page.locator('form').getAttribute('action'), endpoint);
  await submit.click();
  assert(await field('Nome').evaluate(el => el.validity.valueMissing));
  await fill();
  await page.locator('#choice button').click();
  assert(await page.locator('#choice').isHidden());
  await page.locator('.category').first().click();
  for (const [name, invalid] of [['Nome','  '], ['Produto','  '], ['WhatsApp','abc123'], ['WhatsApp','00000000000'], ['E-mail','invalido'], ['E-mail','user@local']]) {
    await field(name).fill(invalid);
    await submit.click();
    assert(await field(name).evaluate(el => !el.validity.valid), name);
    await field(name).fill(fields[name]);
  }
  await field('_honey').evaluate(el => el.value = 'robo');
  await submit.click();
  await field('_honey').evaluate(el => el.value = '');
  assert.equal(requests.length, 0);
  await page.locator('#copy').click();
  const copied = await page.locator('#manual textarea').inputValue();
  assert(copied.includes('Categoria: Pokémon e colecionáveis') && copied.includes(fields.Produto));
  assert(!copied.includes('_honey'));
  const json = (data, status = 200) => route => route.fulfill({
    status, json: data, headers: {'Access-Control-Allow-Origin': '*'}
  });
  const failures = [
    [json({success:'false',message:'This form needs Activation.'}), 'aguarda ativação'],
    [json({success:false}), 'Não foi possível'],
    [json({}), 'Não foi possível'],
    [json({success:true}, 503), 'não aceitou'],
    [json({}, 429), 'Muitas tentativas'],
    [route => route.fulfill({body:'<html>', headers:{'Access-Control-Allow-Origin':'*'}}), 'Não foi possível'],
    [route => route.abort(), 'Não foi possível'],
    [async route => { await new Promise(r => setTimeout(r, 1200)); await json({success:true})(route); }, 'Não foi possível']
  ];
  const resetCooldown = () => page.evaluate(() => {
    localStorage.removeItem('jr:encomendas:recentes');
    recent = {};
  });
  for (const [reply, message] of failures) {
    respond = reply;
    const count = requests.length;
    await submit.click();
    await feedback(message);
    assert.equal(requests.length, count + 1);
    assert(await submit.isEnabled());
    assert.equal(await field('Produto').inputValue(), fields.Produto);
    assert(!await status.evaluate(el => el.textContent.includes('Pedido enviado')));
    await submit.click();
    await feedback('Aguarde');
    assert.equal(requests.length, count + 1);
    await resetCooldown();
  }
  let release;
  const gate = new Promise(resolve => {release = resolve;});
  respond = async route => { await gate; await json({success: mobile ? 'true' : true})(route); };
  await submit.click();
  await feedback('Enviando pedido');
  assert(await submit.isDisabled());
  await page.evaluate(() => document.querySelector('form').requestSubmit());
  assert(await field('Nome').isDisabled());
  release();
  await feedback('Pedido enviado!');
  assert.equal(requests.length, failures.length + 1);
  const payload = requests.at(-1);
  for (const [name, value] of Object.entries(fields)) assert.equal(payload[name === 'E-mail' ? 'email' : name], value);
  assert.equal(payload.Categoria, 'Pokémon e colecionáveis');
  assert.equal(payload._url, url);
  assert.equal(payload._honey, '');
  assert.equal(await field('Nome').inputValue(), '');
  assert(await page.locator('#choice').isHidden());
  assert(!await page.evaluate(() => JSON.stringify(localStorage).includes('teste@example.com')));
  await fit();
  await page.reload();
  await fill();
  await submit.click();
  await feedback('já enviou');
  assert.equal(requests.length, failures.length + 1);
  await fit();
  assert.deepEqual(errors, []);
  if (process.env.QA_DIR) await page.locator('form').screenshot({path:path.join(process.env.QA_DIR, browser.browserType().name() + width + '.png')});
  console.log(browser.browserType().name(), width, height, live ? 'public' : 'local', 'OK');
  await context.close();
}

(async () => {
  const safari = process.argv.includes('--webkit');
  const browser = safari ? await webkit.launch() : await chromium.launch({channel:'chrome'});
  try {
    for (const [width, height] of [[1366,900],[768,1024],[390,844],[360,800]]) await test(browser, width, height);
  } finally {
    await browser.close();
  }
})().catch(err => { console.error(err); process.exitCode = 1; });
