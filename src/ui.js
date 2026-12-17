import { UserError } from './errors.js';

export function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

export function form(markup, submit, action) {
  const node = el('form');
  node.innerHTML = markup;
  for (const input of node.querySelectorAll('input[type=file]')) {
    const label = input.closest('label');
    if (label && !input.hasAttribute('aria-label')) input.setAttribute('aria-label',label.textContent.trim());
    const shell = el('span',null,'file-picker');
    const visible = el('span','Escolher arquivo','file-picker-action');
    const selection = el('span','Nenhum arquivo selecionado','file-picker-value');
    visible.setAttribute('aria-hidden','true');
    selection.setAttribute('aria-hidden','true');
    input.before(shell);
    shell.append(input,visible,selection);
    const refresh = () => {
      const files = input.files;
      selection.textContent = !files.length ? 'Nenhum arquivo selecionado' :
        files.length === 1 ? files[0].name : files.length + ' arquivos selecionados';
    };
    input.addEventListener('change',refresh);
    node.addEventListener('reset',() => queueMicrotask(refresh));
  }
  const button = el('button', submit);
  node.append(button);
  node.addEventListener('submit', event => {
    event.preventDefault();
    void run(button, () => action(Object.fromEntries(new FormData(node)), node));
  });
  return node;
}

export async function run(control, action) {
  if (control.disabled) return;
  const scope = control.closest('#view');
  const view = scope?.firstElementChild;
  control.disabled = true;
  try {
    await action();
  } catch (error) {
    if (scope && scope.firstElementChild !== view) return;
    const message = error instanceof UserError
      ? error.message : 'Não foi possível concluir. Tente novamente.';
    document.getElementById('status').textContent = message;
  } finally {
    control.disabled = false;
  }
}

export function card(title, ...children) {
  const node = el('section', null, 'card');
  node.append(el('h2', title), ...children);
  return node;
}

export function list(rows, empty, render, layout = 'entries') {
  if (!rows.length) return el('p', empty, 'muted');
  const node = el('ul', null, layout);
  for (const row of rows) node.append(render(row));
  return node;
}

export function edit(title, content) {
  const node = el('details');
  node.append(el('summary', title), content);
  return node;
}

export function actionCard(title, action, content) {
  const section = card(title, edit(action, content));
  section.classList.add('action-card');
  return section;
}

export function periodSwitch(options, label, initial, onChange) {
  const group = el('div',null,'segmented');
  group.setAttribute('role','group');
  group.setAttribute('aria-label',label);
  const buttons = new Map(options.map(([value,title]) => {
    const button = el('button',title,'quiet');
    button.type = 'button';
    button.onclick = () => {
      select(value);
      onChange(value);
    };
    group.append(button);
    return [value,button];
  }));
  function select(value) {
    for (const [key,button] of buttons) button.setAttribute('aria-pressed',String(key === value));
  }
  select(initial);
  return {group,select};
}

export function values(node, fields) {
  for (const [name, value] of Object.entries(fields)) {
    const input = node.elements.namedItem(name);
    if (!input) continue;
    if (input.type === 'checkbox') input.checked = Boolean(value);
    else if (input.multiple && Array.isArray(value)) {
      for (const option of input.options) option.selected = value.includes(option.value);
    } else input.value = value ?? '';
  }
  return node;
}

export function required(value) {
  const text = value.trim();
  if (!text) throw new UserError('Preencha os campos obrigatórios.');
  return text;
}

export function checkbox(label, checked, change) {
  const wrapper = el('label', null, 'check');
  const input = el('input');
  input.type = 'checkbox';
  input.checked = checked;
  wrapper.append(input, document.createTextNode(label));
  input.onchange = () => run(input, async () => {
    try {
      await change(input.checked);
    } catch (error) {
      input.checked = !input.checked;
      throw error;
    }
  });
  return wrapper;
}

export function photo(store, bucket, path, alt, className) {
  const wrapper = el('div');
  if (!path) return wrapper;
  const image = el('img', null, className);
  image.alt = alt;
  image.referrerPolicy = 'no-referrer';
  const unavailable = () => wrapper.replaceChildren(el('p', 'Foto indisponível. Atualize a página para tentar novamente.', 'muted'));
  image.onerror = unavailable;
  store.photo(bucket, path).then(url => {
    image.src = url;
    wrapper.replaceChildren(image);
  }).catch(unavailable);
  return wrapper;
}
