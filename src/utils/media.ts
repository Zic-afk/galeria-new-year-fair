import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { sitePath } from './site-path';

const existing = (path: string) =>
  existsSync(
    resolve(
      process.env.FAIR_TEST_FIXTURES === '1'
        ? 'tests/fixtures/public'
        : (process.env.FAIR_PUBLIC_DIR ?? 'public'),
      path.slice(1),
    ),
  );

export function media(path: string) {
  if (!existing(path)) return undefined;
  const src = sitePath(path);
  const original = path.match(/-w([0-9]+)\.(webp|avif)$/);
  if (!original) return { path: src };
  const fullWidth = Number(original[1]);
  const variants = [480, 720, 960].flatMap((width) => {
    const variant = path.replace(/-w[0-9]+\.(webp|avif)$/, '-' + width + '.$1');
    return width < fullWidth && existing(variant)
      ? [sitePath(variant) + ' ' + width + 'w']
      : [];
  });
  return {
    path: src,
    srcset: variants.length
      ? [...variants, src + ' ' + fullWidth + 'w'].join(', ')
      : undefined,
  };
}
