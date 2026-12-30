const menu = document.querySelector('#menu');
const toggle = document.querySelector('.toggle');
const dock = document.querySelector('.dock');
const order = document.querySelector('#pedido');
const form = order.querySelector('form');
const choice = form.querySelector('#choice');
const category = choice.querySelector('span');
const copy = form.querySelector('#copy');
const statusLine = form.querySelector('.feedback');
const manual = form.querySelector('#manual');
const phone = form.elements.WhatsApp;
const submit = form.querySelector('[type="submit"]');
const submitText = submit.querySelector('span');
const storageKey = 'jr:encomendas:recentes';
let recent = {};
let sending = false;

function showMenu(open) {
  menu.classList.toggle('open', open);
  toggle.setAttribute('aria-expanded', String(open));
}

toggle.addEventListener('click', () => showMenu(!menu.classList.contains('open')));
document.addEventListener('click', event => {
  if (!toggle.contains(event.target)) showMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menu.classList.contains('open')) {
    showMenu(false);
    toggle.focus();
  }
});
document.querySelector('header').addEventListener('focusout', event => {
  if (!event.currentTarget.contains(event.relatedTarget)) showMenu(false);
});

// Keep the mobile shortcut clear of the form and its controls.
if ('IntersectionObserver' in window) {
  new IntersectionObserver(([entry]) => {
    dock.classList.toggle('hide', entry.isIntersecting);
  }, {rootMargin: '-20px 0px -60px'}).observe(order);
}

function clearFeedback() {
  statusLine.textContent = '';
  manual.hidden = true;
  manual.querySelector('textarea').value = '';
}

function choose(value) {
  if (sending) return;
  category.textContent = value;
  choice.hidden = !value;
  clearFeedback();
}

document.querySelectorAll('.category').forEach(link => {
  link.addEventListener('click', () => choose(link.textContent.trim()));
});
choice.querySelector('button').addEventListener('click', () => {
  choose('');
  form.elements.Nome.focus({preventScroll: true});
});

form.addEventListener('input', event => {
  event.target.setCustomValidity('');
  clearFeedback();
});

function prepareOrder() {
  for (const field of form.querySelectorAll('[required]')) {
    field.setCustomValidity(field.value.trim() ? '' : 'Preencha este campo.');
  }
  const email = form.elements['E-mail'];
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value)) {
    email.setCustomValidity('Informe o e-mail completo, incluindo o domínio.');
  }
  const digits = phone.value.replace(/\D/g, '');
  if (!/^\+?[\d\s().-]+$/.test(phone.value.trim()) || digits.length < 10 || digits.length > 15 || /^(\d)\1+$/.test(digits)) {
    phone.setCustomValidity('Informe o WhatsApp com DDD.');
  }
  if (!form.reportValidity()) return null;

  const data = new URLSearchParams();
  if (category.textContent) data.set('Categoria', category.textContent);
  for (const [key, value] of new FormData(form)) {
    if (key !== '_honey') data.set(key, value.trim());
  }
  return data;
}

function setSending(active) {
  sending = active;
  form.setAttribute('aria-busy', String(active));
  for (const field of form.elements) field.disabled = active;
  submitText.textContent = active ? 'Enviando…' : 'Enviar pedido';
}

// Only short-lived fingerprints are shared between tabs, never the form fields.
async function fingerprint(data) {
  const normalized = new URLSearchParams(data);
  normalized.set('WhatsApp', data.get('WhatsApp').replace(/\D/g, ''));
  normalized.set('E-mail', data.get('E-mail').toLowerCase());
  const bytes = new TextEncoder().encode(normalized.toString());
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

function readRecent() {
  const now = Date.now();
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey));
    recent = {...recent, ...stored};
  } catch { /* Storage may be disabled. Keep the in-memory guard. */ }
  for (const key of Object.keys(recent)) {
    if (!(recent[key] > now)) delete recent[key];
  }
}

function remember(key, seconds) {
  recent[key] = Date.now() + seconds * 1000;
  try {
    localStorage.setItem(storageKey, JSON.stringify(recent));
  } catch { /* The current page still blocks repeats. */ }
}

async function sendOrder(data, key) {
  readRecent();
  if (recent[key]) return 'Você já enviou este pedido nos últimos 10 minutos. Não é preciso reenviar.';
  if (recent.wait) return 'Aguarde ' + Math.ceil((recent.wait - Date.now()) / 1000) + ' s antes de tentar novamente.';

  data.set('email', data.get('E-mail'));
  data.delete('E-mail');
  data.set('_subject', 'Encomenda do Japão | Japão Relativo');
  data.set('_url', 'https://japaorelativo.com/encomendas/');
  data.set('_honey', '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  let cooldown = 5;
  remember('wait', 25);
  try {
    const response = await fetch(form.action, {
      method: 'POST', body: data, headers: {Accept: 'application/json'},
      credentials: 'omit', redirect: 'error', signal: controller.signal
    });
    if (response.status === 429) {
      cooldown = 60;
      return 'Muitas tentativas. Aguarde um minuto antes de tentar de novo.';
    }
    if (!response.ok) return 'O serviço não aceitou o pedido. Tente novamente em instantes ou copie o pedido.';
    const result = await response.json();
    // FormSubmit also returns HTTP 200 with success: "false" for pending activation.
    if (/activat/i.test(result?.message)) {
      return 'O envio pelo site aguarda ativação. Copie o pedido e envie para k0smos@muse.ai.';
    }
    if (result?.success !== true && result?.success !== 'true') {
      return 'Não foi possível confirmar o envio. Revise os dados ou copie o pedido.';
    }
    remember(key, 600);
    form.reset();
    category.textContent = '';
    choice.hidden = true;
    return 'Pedido enviado! Vou verificar a disponibilidade e entrar em contato com o orçamento.';
  } finally {
    clearTimeout(timer);
    remember('wait', cooldown);
  }
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (sending || form.elements._honey.value) return;
  const data = prepareOrder();
  if (!data) return;

  clearFeedback();
  setSending(true);
  statusLine.textContent = 'Enviando pedido…';
  try {
    const key = await fingerprint(data);
    const send = () => sendOrder(data, key);
    statusLine.textContent = navigator.locks
      ? await navigator.locks.request(storageKey, send)
      : await send();
  } catch {
    statusLine.textContent = 'Não foi possível confirmar o envio. Verifique sua conexão e aguarde antes de tentar novamente.';
  } finally {
    setSending(false);
    statusLine.focus();
  }
});

form.querySelector('#help').textContent = 'O FormSubmit encaminha seus dados para que eu possa responder ao pedido. Aguarde a confirmação aqui na página.';
submit.disabled = false;
copy.hidden = false;
copy.addEventListener('click', async () => {
  const data = prepareOrder();
  if (!data) return;
  clearFeedback();
  const lines = ['Olá! Gostaria de um orçamento para uma encomenda do Japão.', ''];
  for (const [key, value] of data) lines.push(key + ': ' + (value || '—'));
  const body = lines.join('\n').replace(/\r?\n/g, '\r\n');
  try {
    await navigator.clipboard.writeText(body);
    statusLine.textContent = 'Pedido copiado. Cole a mensagem e envie para k0smos@muse.ai.';
  } catch {
    manual.hidden = false;
    const text = manual.querySelector('textarea');
    text.value = body;
    text.focus();
    text.select();
  }
});
