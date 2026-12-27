import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { copyFile, mkdir } from 'node:fs/promises';

const fixture = process.argv[2] === 'fixture';
const env = { ...process.env };
delete env.FAIR_TEST_FIXTURES;
if (fixture) {
  env.FAIR_TEST_FIXTURES = '1';
  const { default: sharp } = await import('sharp');
  const target = new URL('../tests/fixtures/public/', import.meta.url);
  await mkdir(new URL('images/fair/', target), { recursive: true });
  await copyFile(
    new URL('../public/favicon.svg', import.meta.url),
    new URL('favicon.svg', target),
  );
  for (const [name, background] of [
    ['first', '#1d3557'],
    ['second', '#912747'],
  ]) {
    await sharp({
      create: { width: 640, height: 480, channels: 3, background },
    })
      .webp()
      .toFile(fileURLToPath(new URL('images/fair/' + name + '.webp', target)));
  }
}

const cli = fileURLToPath(
  new URL('../node_modules/astro/bin/astro.mjs', import.meta.url),
);
const options = { env, stdio: 'inherit' };
const build = spawnSync(process.execPath, [cli, 'build'], options);
if (build.status !== 0) process.exit(build.status ?? 1);
const server = spawn(
  process.execPath,
  [
    cli,
    'preview',
    '--ignore-lock',
    '--host',
    '127.0.0.1',
    '--port',
    fixture ? '4322' : '4321',
  ],
  options,
);
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => server.kill(signal));
server.on('exit', (code) => process.exit(code ?? 0));
