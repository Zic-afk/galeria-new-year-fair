import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const existing = (path: string) =>
  existsSync(
    resolve(
      process.env.FAIR_TEST_FIXTURES === '1'
        ? 'tests/fixtures/public'
        : 'public',
      path.slice(1),
    ),
  );

export function media(path: string) {
  if (!existing(path)) return undefined;
  const original = path.match(/-w([0-9]+)\.(webp|avif)$/);
  if (!original) return { path };
  const fullWidth = Number(original[1]);
  const variants = [480, 960].flatMap((width) => {
    const variant = path.replace(/-w[0-9]+\.(webp|avif)$/, '-' + width + '.$1');
    return width < fullWidth && existing(variant)
      ? [variant + ' ' + width + 'w']
      : [];
  });
  return {
    path,
    srcset: variants.length
      ? [...variants, path + ' ' + fullWidth + 'w'].join(', ')
      : undefined,
  };
}
