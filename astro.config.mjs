import { readFile } from 'node:fs/promises';
import { defineConfig } from 'astro/config';

const fixtures = process.env.FAIR_TEST_FIXTURES === '1';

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
    : {}),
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
              if (match)
                return readFile(
                  new URL(
                    './tests/fixtures/' + match[1] + '.json',
                    import.meta.url,
                  ),
                  'utf8',
                );
            },
          },
        ]
      : [],
  },
});
