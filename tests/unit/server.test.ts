import { afterAll, beforeAll, expect, it } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';

let child: ChildProcess | undefined;
let directory: string;
let origin: string;
const password = 'testing-only-fair-123456';
let cookie = '';
async function get(path: string) {
  return fetch(origin + path, { headers: { cookie } });
}
async function post(path: string, payload: unknown, from = origin) {
  return fetch(origin + path, {
    method: 'POST',
    headers: { origin: from, cookie, 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
}
async function boot() {
  child = spawn(process.execPath, ['scripts/server.mjs'], {
    env: {
      ...process.env,
      FAIR_DATA_DIR: directory,
      FAIR_PORT: new URL(origin).port,
      FAIR_HOST: '127.0.0.1',
      FAIR_ORIGIN: origin,
      FAIR_ADMIN_PASSWORD: password,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(Error(logs)), 45000);
    child!.stdout!.on('data', (data) => {
      logs += data;
      if (logs.includes('Сайт: ')) {
        clearTimeout(timer);
        resolve();
      }
    });
    child!.stderr!.on('data', (data) => {
      logs += data;
    });
    child!.once('exit', (code) => {
      clearTimeout(timer);
      reject(Error('Server exit ' + code + ' ' + logs));
    });
  });
}
async function stop() {
  if (child && child.exitCode === null) {
    const exited = new Promise((resolve) => child!.once('exit', resolve));
    child.kill();
    await exited;
  }
}
beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), 'fair-server-test-'));
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw Error('port');
  origin = 'http://127.0.0.1:' + address.port;
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  await boot();
}, 50000);
afterAll(async () => {
  await stop();
  if (directory) await rm(directory, { recursive: true, force: true });
}, 20000);

it('защищает админку, сохраняет фото и черновики, публикует и восстанавливает данные после перезапуска', async () => {
  expect((await get('/admin/api/state')).status).toBe(401);
  expect(
    (await post('/admin/api/login', { password }, 'https://other.invalid'))
      .status,
  ).toBe(403);
  expect((await post('/admin/api/login', { password: 'wrong' })).status).toBe(
    401,
  );
  const login = await post('/admin/api/login', { password });
  expect(login.status).toBe(200);
  cookie = login.headers.get('set-cookie')!.split(';')[0];
  expect(login.headers.get('set-cookie')).toContain('HttpOnly');
  let state = await (await get('/admin/api/state')).json();
  expect(state.points).toHaveLength(74);
  expect(state.shops).toHaveLength(0);
  const photo = (
    await sharp({
      create: { width: 100, height: 100, channels: 3, background: '#124b32' },
    })
      .png()
      .toBuffer()
  ).toString('base64');
  const payload = {
    id: 20,
    revision: state.revision,
    name: 'Тестовая мастерская',
    category: 'Сувениры',
    shortDescription: 'Тестовый текст',
    description: 'Изделия из дерева',
    keywords: ['деревянные игрушки', 'ручная работа'],
    published: false,
    keep: [],
    uploads: [photo],
  };
  expect(
    (
      await post('/admin/api/save', {
        ...payload,
        uploads: [Buffer.from('not an image').toString('base64')],
      })
    ).status,
  ).toBe(400);
  const draft = await post('/admin/api/save', payload);
  expect(draft.status, await draft.text()).toBe(200);
  state = await (await get('/admin/api/state')).json();
  const path = state.shops[0].images[0];
  expect((await get('/shops/20/')).status).toBe(404);
  expect((await get(path)).status).toBe(404);
  expect(
    (await get('/admin/media?path=' + encodeURIComponent(path))).status,
  ).toBe(200);
  const publish = await post('/admin/api/save', {
    ...payload,
    revision: state.revision,
    published: true,
    keep: [path],
    uploads: [],
  });
  expect(publish.status, await publish.text()).toBe(200);
  const detail = await get('/shops/20/');
  expect(detail.status).toBe(200);
  expect(await detail.text()).toContain('Тестовая мастерская');
  expect((await get(path)).status).toBe(200);
  expect(await (await get('/catalog/')).text()).toContain('деревянные игрушки');
  expect((await post('/admin/api/save', payload)).status).toBe(409);
  await stop();
  await boot();
  expect((await get('/shops/20/')).status).toBe(200);
  expect((await get(path)).status).toBe(200);
  expect((await get('/admin/api/state')).status).toBe(401);
  const second = await post('/admin/api/login', { password });
  cookie = second.headers.get('set-cookie')!.split(';')[0];
  state = await (await get('/admin/api/state')).json();
  const removal = await post('/admin/api/remove', {
    id: 20,
    revision: state.revision,
  });
  expect(removal.status, await removal.text()).toBe(200);
  expect((await get('/shops/20/')).status).toBe(404);
  expect((await get(path)).status).toBe(404);
  expect(await (await get('/map/')).text()).toContain('data-point="20"');
}, 90000);
