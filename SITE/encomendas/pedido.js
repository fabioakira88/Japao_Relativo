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
  const digits = phone.value.replace(/\D/g, '');
  if (phone.value && (!/^\+?[\d\s().-]+$/.test(phone.value.trim()) || digits.length < 10 || digits.length > 15)) {
    phone.setCustomValidity('Informe o WhatsApp com DDD.');
  }
  if (!form.reportValidity()) return null;

  const lines = ['Olá! Gostaria de um orçamento para uma encomenda do Japão.', ''];
  if (category.textContent) lines.push('Categoria: ' + category.textContent);
  for (const [key, value] of new FormData(form)) {
    lines.push(key + ': ' + (value.trim() || '—'));
  }
  return lines.join('\n').replace(/\r?\n/g, '\r\n');
}

form.addEventListener('submit', event => {
  event.preventDefault();
  const body = prepareOrder();
  if (!body) return;
  const subject = encodeURIComponent('Encomenda do Japão | Japão Relativo');
  statusLine.textContent = 'Se o e-mail não abrir ou o texto ficar incompleto, copie o pedido e envie para k0smos@muse.ai.';
  window.location.href = form.action + '?subject=' + subject + '&body=' + encodeURIComponent(body);
});

copy.hidden = false;
copy.addEventListener('click', async () => {
  const body = prepareOrder();
  if (!body) return;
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
