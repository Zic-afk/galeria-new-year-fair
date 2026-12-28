import { readFile } from 'node:fs/promises';
import { defineConfig } from 'astro/config';

const fixtures = process.env.FAIR_TEST_FIXTURES === '1';
const contentFile = process.env.FAIR_CONTENT_FILE;
const publicDirectory = process.env.FAIR_PUBLIC_DIR;
const outputDirectory = process.env.FAIR_OUTPUT_DIR;

const pagesUrl = process.env.FAIR_PAGES_URL
  ? new URL(process.env.FAIR_PAGES_URL)
  : undefined;

export default defineConfig({
  site: pagesUrl?.origin,
  base: pagesUrl?.pathname ?? '/',
  trailingSlash: 'always',
  build: { inlineStylesheets: 'never' },
  ...(fixtures
    ? { outDir: './.test-dist', publicDir: './tests/fixtures/public' }
    : {
        ...(publicDirectory ? { publicDir: publicDirectory } : {}),
        ...(outputDirectory ? { outDir: outputDirectory } : {}),
      }),
  vite: {
    build: { assetsInlineLimit: 0 },
    plugins: fixtures
      ? [
          {
            name: 'fair-test-fixtures',
            enforce: 'pre',
            async load(id) {
              const match = id
                .replaceAll('\\', '/')
                .match(/\/src\/data\/(shops|categories|photos)\.json$/);
              if (!match) return;
              const content = await readFile(
                new URL(
                  './tests/fixtures/' + match[1] + '.json',
                  import.meta.url,
                ),
                'utf8',
              );
              if (match[1] !== 'shops') return content;
              const previewShops = await readFile(
                new URL('./tests/fixtures/preview-shops.json', import.meta.url),
                'utf8',
              );
              return JSON.stringify([
                ...JSON.parse(content),
                ...JSON.parse(previewShops),
              ]);
            },
          },
        ]
      : contentFile
        ? [
            {
              name: 'fair-server-content',
              enforce: 'pre',
              async load(id) {
                const match = id
                  .replaceAll('\\', '/')
                  .match(/\/src\/data\/(shops|categories)\.json$/);
                if (match) {
                  const state = JSON.parse(await readFile(contentFile, 'utf8'));
                  return JSON.stringify(state[match[1]]);
                }
              },
            },
          ]
        : [],
  },
});
