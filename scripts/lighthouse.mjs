import { mkdir, writeFile } from 'node:fs/promises';
import lighthouse from 'lighthouse';
import desktopConfig from 'lighthouse/core/config/desktop-config.js';
import { chromium } from '@playwright/test';

const browser = await chromium.launch({
  args: ['--remote-debugging-port=9222'],
});
try {
  const target = process.env.FAIR_AUDIT_URL ?? 'http://127.0.0.1:4321';
  await mkdir('artifacts/lighthouse', { recursive: true });
  const targets = { performance: 90, accessibility: 95, 'best-practices': 90 };
  for (const [route, name] of [
    ['/', 'home'],
    ['/catalog/', 'catalog'],
    ['/map/', 'map'],
  ]) {
    for (const device of ['mobile', 'desktop']) {
      const { lhr, report } = await lighthouse(
        new URL(route, target).href,
        {
          port: 9222,
          output: 'json',
          onlyCategories: Object.keys(targets),
          logLevel: 'error',
        },
        device === 'desktop' ? desktopConfig : undefined,
      );
      const entries = Object.entries(targets).map(([id, minimum]) => {
        const score = Math.round((lhr.categories[id].score ?? 0) * 100);
        if (score < minimum) process.exitCode = 1;
        return id + '=' + score;
      });
      console.log(name, device, entries.join(' '));
      await writeFile(
        'artifacts/lighthouse/' + name + '-' + device + '.json',
        report,
      );
    }
  }
} finally {
  await browser.close();
}
