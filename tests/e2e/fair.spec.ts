import { expect, test } from '@playwright/test';

test('главная и навигация открывают разделы', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    /Новогодняя\s*ярмарка\s*Галереи/,
  );
  const nav = page.getByRole('navigation', { name: 'Основная навигация' });
  await nav.getByRole('link', { name: 'Каталог', exact: true }).click();
  await expect(page).toHaveURL(/\/catalog\/$/);
  await nav.getByRole('link', { name: 'Карта ярмарки' }).click();
  await expect(page).toHaveURL(/\/map\/$/);
  await expect(page.locator('[data-point]')).toHaveCount(74);
  await nav.getByRole('link', { name: 'Фотографии' }).click();
  await expect(page).toHaveURL(/#photos$/);
  await nav.getByRole('link', { name: 'Как добраться' }).click();
  await expect(
    page.getByRole('link', { name: 'Построить маршрут' }),
  ).toHaveAttribute('href', /59\.927563%2C30\.360613/);
});

test('поиск, фильтрация, товары, услуги и переход к точке', async ({
  page,
}) => {
  await page.goto('/catalog/');
  const search = page.getByRole('searchbox', {
    name: 'Магазин, товар, услуга или номер точки',
  });
  await search.fill('ЕЛКА');
  await expect(page.locator('[data-shop]')).toHaveCount(2);
  await page.getByLabel('Категория').selectOption('decor');
  await expect(page.locator('[data-shop]')).toHaveCount(1);
  await expect(
    page.getByRole('heading', { name: 'Ёлка и звёзды' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Очистить' }).click();
  await search.fill('ёлочные игрушки');
  await expect(page.locator('[data-shop]')).toHaveCount(1);
  await expect(page.locator('[data-matches] li')).toHaveCount(2);
  await search.fill('упаковка подарков');
  await expect(page.locator('[data-matches]')).toContainText(
    'Упаковка подарков',
  );
  await search.fill('17');
  await expect(
    page.getByRole('heading', { name: 'Ёлка и звёзды' }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Показать на карте' }).click();
  await expect(page.locator('[data-point="17"]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('link', { name: 'Открыть страницу магазина' }).click();
  await expect(page).toHaveURL(/\/shops\/17\/$/);
  await expect(
    page.getByRole('heading', { name: 'Ассортимент' }),
  ).toBeVisible();
  await expect(page.getByText('Варежки')).toBeVisible();
});

test('карта поддерживает выбор, поиск, клавиатуру и масштаб', async ({
  page,
}) => {
  await page.goto('/map/');
  const marker = page.locator('[data-point="1"]');
  await marker.focus();
  await page.keyboard.press('Enter');
  await expect(marker).toHaveAttribute('aria-pressed', 'true');
  const search = page.getByRole('searchbox', { name: 'Поиск на карте' });
  await search.fill('74');
  await search.press('Enter');
  await expect(page.locator('[data-point="74"]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(
    page.getByText('Информация о продавце пока недоступна.'),
  ).toBeVisible();
  await search.fill('варежки');
  await search.press('Enter');
  await expect(page.locator('[data-point="17"]')).toHaveClass(/is-match/);
  const svg = page.locator('.floor-plan');
  const initial = (await svg.boundingBox())!.width;
  await page.getByRole('button', { name: 'Увеличить масштаб' }).click();
  await expect
    .poll(async () => (await svg.boundingBox())!.width)
    .toBeGreaterThan(initial);
  await page.getByRole('button', { name: 'Сбросить' }).click();
  await expect
    .poll(async () => (await svg.boundingBox())!.width)
    .toBeCloseTo(initial, 0);
});

test('галерея открывает фотографии, листает и возвращает фокус', async ({
  page,
}) => {
  await page.goto('/#photos');
  const gallery = page.locator('#photos');
  const trigger = gallery.getByRole('button', {
    name: /Первая тестовая фотография/,
  });
  await trigger.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(dialog.getByRole('img')).toHaveAttribute(
    'alt',
    'Вторая тестовая фотография',
  );
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(gallery.locator('[data-photo]')).toHaveCount(2);
});

test('мобильная версия 320 px работает без переполнения и ошибок JS', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 320, height: 700 });
  for (const path of ['/', '/catalog/', '/map/?point=74', '/shops/1/']) {
    await page.goto(path);
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(320);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  }
  await expect(page.getByText('Фотографии пока недоступны')).toBeVisible();
  expect(errors).toEqual([]);
});

test('внутренние ссылки и изображения открываются в обеих сборках', async ({
  page,
  request,
}) => {
  for (const origin of ['http://127.0.0.1:4321', 'http://127.0.0.1:4322']) {
    const checked = new Set<string>();
    const pending = [origin + '/'];
    while (pending.length) {
      const current = pending.pop()!;
      if (checked.has(current)) continue;
      checked.add(current);
      const response = await page.goto(current);
      expect(response?.ok(), current).toBeTruthy();
      const anchors = await page
        .locator('a[href]')
        .evaluateAll((anchors) =>
          anchors.map((anchor) => (anchor as HTMLAnchorElement).href),
        );
      for (const value of anchors) {
        const url = new URL(value);
        if (url.origin !== origin) continue;
        if (url.hash) {
          expect(
            (await request.get(url.origin + url.pathname)).ok(),
          ).toBeTruthy();
          if (url.pathname === new URL(current).pathname) {
            await expect(
              page.locator('[id="' + url.hash.slice(1) + '"]'),
            ).toHaveCount(1);
          }
        }
        pending.push(url.origin + url.pathname);
      }
      const sources = await page
        .locator('img[src]')
        .evaluateAll((images) =>
          images.map((image) => (image as HTMLImageElement).src),
        );
      for (const source of sources)
        expect((await request.get(source)).ok(), source).toBeTruthy();
    }
  }
});

test('в опубликованной сборке отсутствуют страницы неизвестных точек', async ({
  page,
  request,
}) => {
  await page.goto('http://127.0.0.1:4321/catalog/');
  await expect(
    page.getByRole('heading', { name: 'Каталог пока пуст' }),
  ).toBeVisible();
  await expect(page.locator('[data-shop]')).toHaveCount(0);
  expect((await request.get('http://127.0.0.1:4321/shops/1/')).status()).toBe(
    404,
  );
  expect((await request.get('/shops/2/')).status()).toBe(404);
});
