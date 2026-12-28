const $ = (id) => document.getElementById(id);
const form = $('edit-form');
const field = (name) => form.elements.namedItem(name);
let state,
  chosen = 1,
  keep = [],
  pending = [],
  dirty = false,
  busy = false;
function reportStatus(message, error = false, element = $('status')) {
  element.textContent = message;
  element.classList.toggle('error', error);
}
async function api(endpoint, body) {
  const response = await fetch(
    '/admin/api/' + endpoint,
    body === undefined
      ? {}
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
  );
  const data = await response.json();
  if (!response.ok)
    throw Object.assign(Error(data.error || 'Ошибка сервера.'), {
      status: response.status,
    });
  return data;
}
function loginMode() {
  $('login').hidden = false;
  $('workspace').hidden = true;
  $('logout').hidden = true;
}
function revoke() {
  for (const item of pending) URL.revokeObjectURL(item.url);
  pending = [];
}
function shop() {
  return state.shops.find((item) => item.id === chosen);
}
function photos() {
  const target = $('photos');
  target.replaceChildren();
  for (const [kind, values] of [
    ['saved', keep],
    ['new', pending],
  ]) {
    values.forEach((value, i) => {
      const box = document.createElement('div');
      box.className = 'photo';
      const img = document.createElement('img');
      img.alt = 'Фотография ' + (i + 1);
      img.src =
        kind === 'saved'
          ? '/admin/media?path=' + encodeURIComponent(value)
          : value.url;
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = 'Убрать';
      button.addEventListener('click', () => {
        if (busy) return;
        if (kind === 'saved') keep.splice(i, 1);
        else {
          URL.revokeObjectURL(value.url);
          pending.splice(i, 1);
        }
        dirty = true;
        photos();
      });
      box.append(img, button);
      target.append(box);
    });
  }
}
function renderPoints() {
  const target = $('point-list');
  target.replaceChildren();
  const published = state.shops.filter((s) => s.published).length;
  $('counts').textContent =
    published +
    ' опубликовано · ' +
    (state.shops.length - published) +
    ' черновиков · ' +
    (74 - state.shops.length) +
    ' не заполнено';
  const query = $('point-search')
    .value.trim()
    .toLocaleLowerCase('ru')
    .replace(/ё/g, 'е');
  for (const id of state.points) {
    const s = state.shops.find((item) => item.id === id);
    if (
      query &&
      !String(id).includes(query) &&
      !s?.name.toLocaleLowerCase('ru').replace(/ё/g, 'е').includes(query)
    )
      continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'point';
    button.textContent = String(id);
    button.title = s?.name || 'Не заполнено';
    button.dataset.state = s ? (s.published ? 'published' : 'draft') : 'empty';
    button.setAttribute('aria-pressed', String(id === chosen));
    button.setAttribute(
      'aria-label',
      'Точка № ' + id + (s ? ', ' + s.name : ''),
    );
    button.addEventListener('click', () => {
      if (busy || id === chosen) return;
      if (
        dirty &&
        !confirm('Несохранённые изменения будут потеряны. Продолжить?')
      )
        return;
      chosen = id;
      render();
      if (window.innerWidth <= 720)
        $('point-title').scrollIntoView({ block: 'start' });
    });
    target.append(button);
  }
}
function render() {
  const s = shop();
  revoke();
  keep = [...(s?.images || [])];
  dirty = false;
  form.reset();
  for (const name of ['name', 'shortDescription', 'description'])
    field(name).value = s?.[name] || '';
  field('category').value =
    state.categories.find((c) => c.id === s?.category)?.name || '';
  field('keywords').value = s?.keywords.join(', ') || '';
  field('published').checked = s?.published || false;
  $('point-title').textContent = 'Точка №' + chosen;
  $('point-status').textContent = s
    ? s.published
      ? 'Опубликована'
      : 'Черновик'
    : 'Не заполнена';
  $('map-link').href = '/map/?point=' + chosen;
  $('remove').hidden = !s;
  $('category-options').replaceChildren(
    ...state.categories.map((c) => {
      const el = document.createElement('option');
      el.value = c.name;
      return el;
    }),
  );
  renderPoints();
  photos();
  reportStatus('');
}
async function load() {
  state = await api('state');
  $('login').hidden = true;
  $('workspace').hidden = false;
  $('logout').hidden = false;
  render();
}
function setBusy(value) {
  busy = value;
  for (const el of form.elements) el.disabled = value;
  $('logout').disabled = value;
}
$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const loginForm = e.currentTarget;
  const password = loginForm.elements.password.value;
  const button = loginForm.querySelector('button');
  button.disabled = true;
  reportStatus('Вход…', false, $('login-status'));
  try {
    await api('login', { password });
    loginForm.reset();
    await load();
  } catch (error) {
    reportStatus(error.message, true, $('login-status'));
  } finally {
    button.disabled = false;
  }
});
$('logout').addEventListener('click', async () => {
  if (dirty && !confirm('Выйти без сохранения?')) return;
  try {
    await api('logout', {});
    revoke();
    dirty = false;
    loginMode();
  } catch (error) {
    reportStatus(error.message, true);
  }
});
$('point-search').addEventListener('input', renderPoints);
form.addEventListener('input', () => {
  dirty = true;
});
$('files').addEventListener('change', (e) => {
  const files = Array.from(e.target.files);
  e.target.value = '';
  if (
    keep.length + pending.length + files.length > 8 ||
    files.some((f) => f.size > 8 * 1024 * 1024) ||
    [...pending.map((x) => x.file), ...files].reduce((n, f) => n + f.size, 0) >
      20 * 1024 * 1024
  ) {
    reportStatus('До 8 изображений, 8 МБ на файл и 20 МБ за загрузку.', true);
    return;
  }
  for (const file of files)
    pending.push({ file, url: URL.createObjectURL(file) });
  dirty = true;
  photos();
  reportStatus('');
});
const encode = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (busy) return;
  setBusy(true);
  reportStatus('Сохраняем карточку и пересобираем сайт…');
  try {
    const input = {
      id: chosen,
      revision: state.revision,
      keep,
      uploads: await Promise.all(pending.map((x) => encode(x.file))),
      published: field('published').checked,
      keywords: field('keywords')
        .value.split(/[,;\n]+/)
        .map((x) => x.trim())
        .filter(Boolean),
    };
    for (const name of ['name', 'category', 'shortDescription', 'description'])
      input[name] = field(name).value;
    await api('save', input);
    await load();
    reportStatus(
      shop()?.published
        ? 'Сохранено. Карточка опубликована на сайте.'
        : 'Черновик сохранён.',
    );
  } catch (error) {
    reportStatus(error.message, true);
  } finally {
    setBusy(false);
  }
});
$('remove').addEventListener('click', async () => {
  if (
    busy ||
    !confirm(
      'Удалить карточку точки №' + chosen + '? Номер останется на схеме.',
    )
  )
    return;
  setBusy(true);
  reportStatus('Удаляем карточку…');
  try {
    await api('remove', { id: chosen, revision: state.revision });
    await load();
    reportStatus('Карточка удалена, номер сохранён на карте.');
  } catch (error) {
    reportStatus(error.message, true);
  } finally {
    setBusy(false);
  }
});
window.addEventListener('beforeunload', (event) => {
  if (dirty) {
    event.preventDefault();
    event.returnValue = '';
  }
});
try {
  await load();
} catch (error) {
  loginMode();
  if (error.status !== 401)
    reportStatus(error.message, true, $('login-status'));
}
