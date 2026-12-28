import http from 'node:http';
import { isIP } from 'node:net';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  readFile,
  writeFile,
  mkdir,
  rename,
  link,
  cp,
  mkdtemp,
  rm,
  readdir,
  stat,
} from 'node:fs/promises';
import {
  resolve,
  join,
  extname,
  dirname,
  relative,
  isAbsolute,
  sep,
} from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import sharp from 'sharp';
import {
  validateCategories,
  validateMap,
  validateShops,
  imagePath,
  mapId,
} from '../src/data/validate.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const port = Number(process.env.FAIR_PORT || 8080);
const host = process.env.FAIR_HOST || '127.0.0.1';
const origin = new URL(process.env.FAIR_ORIGIN || 'http://127.0.0.1:' + port);
const secure = origin.protocol === 'https:';
const trustedProxy = process.env.FAIR_TRUSTED_PROXY || '';
if (trustedProxy && !isIP(trustedProxy))
  throw Error('FAIR_TRUSTED_PROXY должен содержать IP-адрес прокси.');
const password = process.env.FAIR_ADMIN_PASSWORD || '';
if (password.length < 12)
  throw Error('Укажите FAIR_ADMIN_PASSWORD (не менее 12 символов).');
if (
  origin.href !== origin.origin + '/' ||
  (!secure &&
    !['http://127.0.0.1:' + port, 'http://localhost:' + port].includes(
      origin.origin,
    ))
)
  throw Error(
    'FAIR_ORIGIN должен быть HTTPS-адресом сайта или локальным HTTP.',
  );
if (!secure && !['127.0.0.1', 'localhost', '::1'].includes(host))
  throw Error(
    'HTTP-админка доступна только на loopback. Для сервера настройте HTTPS.',
  );
const data = resolve(process.env.FAIR_DATA_DIR || join(root, '.fair-data'));
const statePath = join(data, 'state.json');
// Astro moves prerender assets with rename; keep builds on the project filesystem.
const buildRoot = join(
  root,
  '.fair-builds',
  createHash('sha256').update(data).digest('hex').slice(0, 16),
);
const uploadRoot = join(data, 'uploads');
const cli = join(root, 'node_modules/astro/bin/astro.mjs');
const json = async (path) => JSON.parse(await readFile(path, 'utf8'));
const points = validateMap(
  (await json(join(root, 'src/data/map.json'))).points,
);
await mkdir(uploadRoot, { recursive: true });
await mkdir(buildRoot, { recursive: true });
const hash = (value) => createHash('sha256').update(value).digest('hex');
const digest = (value) => createHash('sha256').update(value).digest();
const passwordHash = digest(password);
const sessions = new Map();
const failures = new Map();
const loginWindow = 60000;
setInterval(() => {
  const cutoff = Date.now() - loginWindow;
  for (const [client, attempts] of failures)
    if (attempts.at(-1) <= cutoff) failures.delete(client);
}, loginWindow).unref();
let busy = false;
let current;
let previous;
let state;

function checked(input) {
  const categories = validateCategories(input.categories);
  const shops = validateShops(input.shops, points, categories);
  return { categories, shops };
}
try {
  state = checked(await json(statePath));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
  state = checked({
    categories: await json(join(root, 'src/data/categories.json')),
    shops: await json(join(root, 'src/data/shops.json')),
  });
}
const fileExists = async (path) => {
  try {
    return (await stat(path)).isFile();
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
};
function inside(base, path) {
  const target = resolve(base, path);
  const rel = relative(base, target);
  if (rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel))
    throw Error('Недопустимый путь.');
  return target;
}
async function runBuild(candidate, uploads) {
  const stage = await mkdtemp(join(buildRoot, 'build-'));
  try {
    const publicDir = join(stage, 'public');
    const outDir = join(stage, 'dist');
    const contentFile = join(stage, 'content.json');
    await cp(join(root, 'public'), publicDir, { recursive: true });
    await writeFile(contentFile, JSON.stringify(candidate), { mode: 0o600 });
    // Only copy images belonging to published cards out of private storage.
    for (const shop of candidate.shops.filter((item) => item.published)) {
      for (const path of [
        ...shop.images,
        ...shop.products.flatMap((p) => (p.image ? [p.image] : [])),
      ]) {
        const source = uploads.get(path) ?? inside(uploadRoot, path.slice(1));
        if (await fileExists(source)) {
          const destination = inside(publicDir, path.slice(1));
          await mkdir(dirname(destination), { recursive: true });
          await cp(source, destination);
        }
      }
    }
    const env = {
      ...process.env,
      FAIR_CONTENT_FILE: contentFile,
      FAIR_PUBLIC_DIR: publicDir,
      FAIR_OUTPUT_DIR: outDir,
    };
    delete env.FAIR_TEST_FIXTURES;
    delete env.FAIR_PAGES_URL;
    delete env.FAIR_ADMIN_PASSWORD;
    await new Promise((ok, fail) => {
      const child = spawn(process.execPath, [cli, 'build'], {
        cwd: root,
        env,
        stdio: 'inherit',
      });
      const timer = setTimeout(() => {
        child.kill();
      }, 120000);
      child.on('error', (e) => {
        clearTimeout(timer);
        fail(e);
      });
      child.on('exit', (code) => {
        clearTimeout(timer);
        if (code === 0) ok();
        else fail(Error('Сборка сайта завершилась ошибкой.'));
      });
    });
    if (!(await fileExists(join(outDir, 'index.html'))))
      throw Error('Нет результата сборки.');
    return { stage, outDir };
  } catch (error) {
    await rm(stage, { recursive: true, force: true });
    throw error;
  }
}
async function commit(candidate, uploads = new Map()) {
  const next = await runBuild(checked(candidate), uploads);
  const temp = join(data, 'state-' + randomBytes(8).toString('hex') + '.tmp');
  const added = [];
  try {
    await writeFile(temp, JSON.stringify(candidate, null, 2) + '\n', {
      mode: 0o600,
      flag: 'wx',
    });
    for (const [path, staged] of uploads) {
      const file = inside(uploadRoot, path.slice(1));
      await mkdir(dirname(file), { recursive: true });
      // Link atomically without replacing a photo from a previous successful save.
      try {
        await link(staged, file);
        added.push(file);
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
      }
    }
    await rename(temp, statePath);
  } catch (error) {
    await Promise.all([
      rm(next.stage, { recursive: true, force: true }).catch(console.error),
      rm(temp, { force: true }).catch(console.error),
      ...added.map((file) => rm(file, { force: true }).catch(console.error)),
    ]);
    throw error;
  }
  state = candidate;
  const old = previous;
  previous = current;
  current = next;
  if (old)
    await rm(old.stage, { recursive: true, force: true }).catch(console.error);
}
await commit(state);
for (const entry of await readdir(buildRoot, { withFileTypes: true })) {
  if (
    entry.isDirectory() &&
    entry.name.startsWith('build-') &&
    join(buildRoot, entry.name) !== current.stage
  )
    await rm(join(buildRoot, entry.name), { recursive: true, force: true });
}
const limit = 29 * 1024 * 1024;
function bad(message, status = 400) {
  return Object.assign(Error(message), { status });
}
async function body(req, max = limit) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json')
    throw bad('Ожидается JSON.', 415);
  if (Number(req.headers['content-length'] || 0) > max)
    throw bad('Слишком большой запрос.', 413);
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > max) throw bad('Слишком большой запрос.', 413);
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value))
      throw Error();
    return value;
  } catch {
    throw bad('Некорректный JSON.');
  }
}
function string(value, max, required = true) {
  if (
    typeof value !== 'string' ||
    value.length > max ||
    (required && !value.trim())
  )
    throw bad('Заполните обязательные поля; проверьте длину текста.');
  return value.trim();
}
function textList(value) {
  if (!Array.isArray(value) || value.length > 60)
    throw bad('До 60 ключевых слов.');
  return [...new Set(value.map((v) => string(v, 100)))];
}
async function stageUpload(id, value, stage, uploads) {
  if (
    typeof value !== 'string' ||
    value.length > 11200000 ||
    !/^([A-Za-z0-9+/]+={0,2})$/.test(value)
  )
    throw bad('Некорректная фотография.');
  const raw = Buffer.from(value, 'base64');
  if (raw.length > 8 * 1024 * 1024) throw bad('Фото не должно превышать 8 МБ.');
  const magic = raw.subarray(0, 12);
  const format =
    (magic[0] === 255 && magic[1] === 216) ||
    magic
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
    (magic.toString('ascii', 0, 4) === 'RIFF' &&
      magic.toString('ascii', 8, 12) === 'WEBP') ||
    (magic.toString('ascii', 4, 8) === 'ftyp' &&
      ['avif', 'avis'].includes(raw.toString('ascii', 8, 12)));
  if (!format) throw bad('Принимаются только JPEG, PNG, WebP и AVIF.');
  let output;
  try {
    output = await sharp(raw, { limitInputPixels: 40000000, failOn: 'error' })
      .autoOrient()
      .resize({
        width: 1600,
        height: 1600,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 84 })
      .toBuffer();
  } catch {
    throw bad('Не удалось прочитать фотографию.');
  }
  const path =
    '/images/shops/' + id + '/' + hash(output).slice(0, 32) + '.webp';
  if (!uploads.has(path)) {
    const file = join(stage, path.split('/').at(-1));
    await writeFile(file, output);
    uploads.set(path, file);
  }
  return path;
}
async function save(input) {
  const id = input.id;
  if (!mapId(id)) throw bad('Номер точки должен быть от 1 до 74.');
  const old = state.shops.find((s) => s.id === id);
  if (
    !Array.isArray(input.keep) ||
    input.keep.some((p) => !old?.images.includes(p)) ||
    new Set(input.keep).size !== input.keep.length
  )
    throw bad('Некорректный список фотографий.');
  if (
    !Array.isArray(input.uploads) ||
    input.uploads.length + input.keep.length > 8 ||
    input.uploads.some((v) => typeof v !== 'string') ||
    input.uploads.reduce((sum, v) => sum + v.length, 0) > 28000000
  )
    throw bad('До 8 фотографий и 20 МБ новых файлов за раз.');
  if (typeof input.published !== 'boolean')
    throw bad('Укажите статус публикации.');
  const categoryName = string(input.category, 80);
  const categories = structuredClone(state.categories);
  let category = categories.find(
    (c) =>
      c.name.toLocaleLowerCase('ru') === categoryName.toLocaleLowerCase('ru'),
  );
  if (!category) {
    category = {
      id: 'cat-' + hash(categoryName.toLocaleLowerCase('ru')).slice(0, 16),
      name: categoryName,
    };
    categories.push(category);
  }
  const shop = {
    ...old,
    id,
    slug: old?.slug || String(id),
    name: string(input.name, 120),
    category: category.id,
    shortDescription:
      string(input.shortDescription, 240, false) ||
      string(input.description, 6000).slice(0, 240),
    description: string(input.description, 6000),
    keywords: textList(input.keywords),
    products: old?.products || [],
    services: old?.services || [],
    images: [...input.keep],
    published: input.published,
  };
  // Validate text before decoding images.
  const candidate = {
    categories,
    shops: [...state.shops.filter((s) => s.id !== id), shop].sort(
      (a, b) => a.id - b.id,
    ),
  };
  checked(candidate);
  const uploads = new Map();
  const stage = input.uploads.length
    ? await mkdtemp(join(uploadRoot, '.pending-'))
    : undefined;
  try {
    for (const image of input.uploads)
      shop.images.push(await stageUpload(id, image, stage, uploads));
    shop.images = [...new Set(shop.images)];
    await commit(candidate, uploads);
  } finally {
    if (stage)
      await rm(stage, { recursive: true, force: true }).catch(console.error);
  }
}
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};
function headers(res, admin = false) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=()',
  );
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; base-uri 'none'; script-src 'self'; style-src 'self'; img-src 'self'" +
      (admin ? ' blob:' : '') +
      "; font-src 'self'; frame-src " +
      (admin ? "'none'" : 'https://yandex.ru') +
      "; frame-ancestors 'none'; object-src 'none'; form-action 'self'; connect-src 'self'",
  );
  res.setHeader('Cache-Control', admin ? 'no-store' : 'no-cache');
}
function send(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(value));
}
function token(req) {
  return req.headers.cookie?.match(
    /(?:^|;\s*)fair_session=([a-f0-9]{64})(?:;|$)/,
  )?.[1];
}
function authenticated(req) {
  const key = token(req);
  return key && (sessions.get(key) || 0) > Date.now();
}
const cookie = (value, age) =>
  'fair_session=' +
  value +
  '; Path=/admin; HttpOnly; SameSite=Strict; Max-Age=' +
  age +
  (secure ? '; Secure' : '');
async function file(req, res, path, status = 200) {
  const content = await readFile(path);
  res.writeHead(status, {
    'Content-Type': mime[extname(path)] || 'application/octet-stream',
    'Content-Length': content.length,
  });
  res.end(req.method === 'HEAD' ? undefined : content);
}
const server = http.createServer(async (req, res) => {
  const raw = req.url || '/';
  try {
    const url = new URL(raw, origin);
    if (url.origin !== origin.origin) throw bad('Некорректный адрес.');
    const path = decodeURIComponent(url.pathname);
    if (
      path.includes('\\') ||
      path.includes('\0') ||
      path.split('/').includes('..')
    )
      throw bad('Некорректный путь.');
    const admin = path === '/admin' || path.startsWith('/admin/');
    headers(res, admin);
    if (admin) {
      if (path === '/admin') {
        res.writeHead(308, { Location: '/admin/' });
        return res.end();
      }
      if (
        req.method === 'GET' &&
        ['/admin/', '/admin/app.js', '/admin/style.css'].includes(path)
      )
        return await file(
          req,
          res,
          join(
            root,
            'admin',
            path === '/admin/' ? 'index.html' : path.split('/').pop(),
          ),
        );
      if (req.method === 'POST' && req.headers.origin !== origin.origin)
        throw bad('Запрос с другого источника запрещён.', 403);
      if (req.method === 'POST' && path === '/admin/api/login') {
        const input = await body(req, 4096);
        const peer = req.socket.remoteAddress;
        const forwarded = req.headers['x-real-ip'];
        const client =
          peer === trustedProxy &&
          typeof forwarded === 'string' &&
          isIP(forwarded)
            ? forwarded
            : peer;
        const now = Date.now();
        const attempts = (failures.get(client) ?? []).filter(
          (time) => now - time < loginWindow,
        );
        if (attempts.length >= 8)
          throw bad('Слишком много попыток. Повторите через минуту.', 429);
        if (
          typeof input.password !== 'string' ||
          !timingSafeEqual(digest(input.password), passwordHash)
        ) {
          failures.set(client, [...attempts, now]);
          throw bad('Неверный пароль.', 401);
        }
        failures.delete(client);
        for (const [key, expiry] of sessions)
          if (expiry <= Date.now()) sessions.delete(key);
        if (sessions.size >= 100) sessions.delete(sessions.keys().next().value);
        const key = randomBytes(32).toString('hex');
        sessions.set(key, Date.now() + 8 * 3600000);
        res.setHeader('Set-Cookie', cookie(key, 28800));
        return send(res, 200, { ok: true });
      }
      if (!authenticated(req)) throw bad('Войдите в админку.', 401);
      if (req.method === 'POST' && path === '/admin/api/logout') {
        sessions.delete(token(req));
        res.setHeader('Set-Cookie', cookie('', 0));
        return send(res, 200, { ok: true });
      }
      if (req.method === 'GET' && path === '/admin/api/state')
        return send(res, 200, {
          ...state,
          points: points.map((p) => p.id),
          revision: hash(JSON.stringify(state)),
        });
      if (req.method === 'GET' && path === '/admin/media') {
        const path = url.searchParams.get('path');
        if (
          !imagePath(path) ||
          !path.startsWith('/images/shops/') ||
          !state.shops.some((s) => s.images.includes(path))
        )
          throw bad('Фото не найдено.', 404);
        const uploaded = inside(uploadRoot, path.slice(1));
        return await file(
          req,
          res,
          (await fileExists(uploaded))
            ? uploaded
            : inside(join(root, 'public'), path.slice(1)),
        );
      }
      if (
        req.method === 'POST' &&
        ['/admin/api/save', '/admin/api/remove'].includes(path)
      ) {
        if (busy)
          throw bad(
            'Сейчас сохраняется другая карточка. Повторите позже.',
            409,
          );
        busy = true;
        try {
          const input = await body(req);
          if (input.revision !== hash(JSON.stringify(state)))
            throw bad(
              'Данные изменились. Обновите страницу перед сохранением.',
              409,
            );
          if (path.endsWith('/remove')) {
            if (!mapId(input.id)) throw bad('Некорректный номер.');
            await commit({
              ...state,
              shops: state.shops.filter((s) => s.id !== input.id),
            });
          } else await save(input);
          return send(res, 200, {
            ok: true,
            revision: hash(JSON.stringify(state)),
          });
        } finally {
          busy = false;
        }
      }
      throw bad('Адрес не найден.', 404);
    }
    if (!['GET', 'HEAD'].includes(req.method))
      throw bad('Метод не поддерживается.', 405);
    const snapshot = current.outDir;
    let target = inside(snapshot, path.replace(/^\/+/, ''));
    try {
      if ((await stat(target)).isDirectory())
        target = join(target, 'index.html');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    if (await fileExists(target)) {
      if (path.startsWith('/_astro/'))
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      if (path.startsWith('/images/'))
        res.setHeader('Cache-Control', 'public, max-age=3600');
      return await file(req, res, target);
    }
    return await file(req, res, join(snapshot, '404.html'), 404);
  } catch (error) {
    if (!error.status && error.code !== 'ENOENT') console.error(error);
    if (!res.headersSent)
      send(res, error.status || (error.code === 'ENOENT' ? 404 : 500), {
        error: error.status
          ? error.message
          : error.code === 'ENOENT'
            ? 'Файл не найден.'
            : 'Не удалось выполнить операцию. Проверьте журнал сервера.',
      });
    else res.end();
  }
});
server.requestTimeout = 180000;
server.headersTimeout = 15000;
server.listen(port, host, () =>
  console.log(
    'Сайт: ' + origin.origin + ' / Админка: ' + origin.origin + '/admin/',
  ),
);
