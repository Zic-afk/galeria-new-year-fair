import { mkdir, readdir } from 'node:fs/promises';
import { basename, extname, resolve } from 'node:path';
import sharp from 'sharp';

const [input, collection, shop] = process.argv.slice(2);
if (
  !input ||
  !['fair', 'shops'].includes(collection) ||
  (collection === 'shops' &&
    !/^(?:[1-9]|[1-6][0-9]|7[0-4])$/.test(shop ?? '')) ||
  (collection === 'fair' && shop !== undefined)
) {
  throw new Error(
    'npm run images:import -- <папка> fair | <папка> shops <номер точки>',
  );
}

const directory = ['images', collection, ...(shop ? [shop] : [])].join('/');
const destination = resolve('public', directory);
const files = (await readdir(input, { withFileTypes: true }))
  .filter(
    (entry) =>
      entry.isFile() && /\.(avif|webp|jpe?g|png|tiff?)$/i.test(entry.name),
  )
  .sort((first, second) =>
    first.name.localeCompare(second.name, 'ru', { numeric: true }),
  );
if (!files.length)
  throw new Error('В указанной папке нет поддерживаемых фотографий.');

await mkdir(destination, { recursive: true });
const stems = files.map(({ name }, index) => {
  const stem = basename(name, extname(name))
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return String(index + 1).padStart(2, '0') + (stem ? '-' + stem : '');
});
const output = [];
for (const [index, file] of files.entries()) {
  const source = sharp(resolve(input, file.name)).autoOrient();
  const { width, height, orientation } = await source.metadata();
  const sourceWidth = ((orientation ?? 1) >= 5 ? height : width) ?? 0;
  if (!sourceWidth)
    throw new Error('Не удалось определить размер: ' + file.name);
  for (const size of [480, 720, 960].filter((size) => size < sourceWidth)) {
    await source
      .clone()
      .resize({ width: size, withoutEnlargement: true })
      .webp({ quality: size === 480 ? 69 : 72, effort: 6 })
      .toFile(resolve(destination, stems[index] + '-' + size + '.webp'));
  }
  const filename = stems[index] + '-w' + Math.min(sourceWidth, 1600) + '.webp';
  await source
    .resize({ width: 1600, withoutEnlargement: true })
    .webp({ quality: 84 })
    .toFile(resolve(destination, filename));
  output.push('/' + directory + '/' + filename);
}
console.log(JSON.stringify(output, null, 2));
