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

test('главная показывает до трёх точек и передаёт полный поиск в каталог', async ({
  page,
}) => {
  const day = new Date('2026-12-27T20:59:00Z');
  await page.clock.setFixedTime(day);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const cards = page.locator('[data-cards] [data-shop]');
  const ids = () =>
    cards.evaluateAll((items) =>
      items.map((item) => item.getAttribute('data-shop')),
    );
  await expect(cards).toHaveCount(3);
  const initial = await ids();
  await expect(
    page.getByRole('link', { name: 'Все магазины', exact: true }),
  ).toHaveAttribute('href', '/catalog/');
  await page.reload();
  await expect.poll(ids).toEqual(initial);
  await page.clock.setFixedTime(new Date('2026-12-27T21:00:00Z'));
  await page.reload();
  await expect
    .poll(async () => (await ids()).filter((id) => !initial.includes(id)))
    .toHaveLength(3);
  const today = await ids();

  const search = page.getByRole('searchbox', {
    name: 'Магазин, товар, услуга или номер точки',
  });
  const outsidePreview = ['1', '17', '30', '31', '32', '33'].find(
    (id) => !today.includes(id),
  )!;
  await search.fill(outsidePreview);
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toHaveAttribute('data-shop', outsidePreview);
  await page.getByRole('button', { name: 'Очистить' }).click();
  await expect.poll(ids).toEqual(today);

  await search.fill('леденец');
  await expect(page.locator('fair-catalog').getByRole('status')).toContainText(
    'Найдено магазинов: 4',
  );
  await expect(cards).toHaveCount(3);
  await expect(cards.first()).toHaveAttribute('data-shop', '33');
  await expect(cards.first().locator('[data-matches]')).toContainText(
    'Леденец',
  );
  await page.getByRole('link', { name: 'Все результаты (4)' }).click();
  await expect(page).toHaveURL(/\/catalog\/\?q=/);
  await expect(search).toHaveValue('леденец');
  await expect(cards).toHaveCount(4);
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
  await expect(page.locator('[data-shop]')).toHaveCount(0);
  await expect(
    page.getByRole('heading', { name: 'Каталог пока пуст' }),
  ).toBeVisible();
  await page.goto('http://127.0.0.1:4321/map/?point=20');
  await expect(page.locator('[data-point="20"]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.locator('[data-detail-title]')).toContainText('Точка № 20');
  await expect(page.locator('[data-detail-link]')).toBeHidden();
  expect((await request.get('http://127.0.0.1:4321/shops/20/')).status()).toBe(
    404,
  );
  const plan = page.locator('.floor-plan image.map-background');
  await expect(plan).toHaveCount(1);
  await expect(plan).toHaveAttribute('width', '1280');
  await expect(plan).toHaveAttribute('height', '592');
  const image = new URL((await plan.getAttribute('href'))!, page.url()).href;
  expect((await request.get(image)).ok()).toBeTruthy();
  expect((await request.get('http://127.0.0.1:4321/shops/1/')).status()).toBe(
    404,
  );
  expect((await request.get('/shops/2/')).status()).toBe(404);
});

test('мобильная главная: единый поиск и обзор всей схемы', async ({ page }) => {
  for (const width of [320, 375, 390, 430, 768]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('http://127.0.0.1:4321/');
    const map = page.locator('#fair-map .map-viewport');
    const svg = map.locator('.floor-plan');
    await expect(map.locator('[data-point]')).toHaveCount(74);
    await expect(map.locator('.map-background')).toHaveCount(1);
    const viewport = await map.boundingBox();
    const plan = await svg.boundingBox();
    expect(viewport).not.toBeNull();
    expect(plan).not.toBeNull();
    expect(plan!.width).toBeLessThanOrEqual(viewport!.width + 1);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await expect(
      page.getByRole('searchbox', {
        name: 'Магазин, товар, услуга или номер точки',
      }),
    ).toBeVisible();
    await expect(
      page.getByRole('searchbox', { name: 'Поиск на карте' }),
    ).toHaveCount(0);
    const section = page.locator('#photos');
    const heading = section.getByRole('heading', { name: 'Атмосфера ярмарки' });
    expect(
      Math.abs(
        (await heading.boundingBox())!.x - (await section.boundingBox())!.x,
      ),
    ).toBeLessThan(2);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('http://127.0.0.1:4321/');
  const search = page.getByRole('searchbox', {
    name: 'Магазин, товар, услуга или номер точки',
  });
  await search.fill('74');
  await expect(page.getByRole('heading', { name: 'Точка № 74' })).toBeVisible();
  await page.getByRole('button', { name: 'Найти', exact: true }).click();
  await expect(page).toHaveURL('http://127.0.0.1:4321/');
  await page.getByRole('link', { name: 'Показать точку на карте' }).click();
  await expect(page.locator('[data-point="74"]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(
    page.getByText('Информация о продавце пока недоступна.'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Сбросить масштаб' }).click();
  const map = page.locator('.map-viewport');
  expect((await map.locator('svg').boundingBox())!.width).toBeLessThanOrEqual(
    (await map.boundingBox())!.width + 1,
  );
});

test('каталог показывает номерные точки, галерея раскрывается', async ({
  page,
}) => {
  const origin = 'http://127.0.0.1:4321';
  await page.goto(origin + '/catalog/');
  await expect(page.locator('.point-directory a')).toHaveCount(74);
  await expect(page.getByLabel('Категория')).toBeHidden();
  await page.goto(origin + '/#photos');
  const gallery = page.locator('#photos');
  const total = await gallery.locator('[data-photo]').count();
  if (total > 5) {
    await expect(gallery.locator('[data-photo]:visible')).toHaveCount(5);
    await gallery.getByRole('button', { name: /Все фотографии/ }).click();
    await expect(gallery.locator('[data-photo]:visible')).toHaveCount(total);
    await gallery.getByRole('button', { name: 'Свернуть фотографии' }).click();
    await expect(gallery.locator('[data-photo]:visible')).toHaveCount(5);
  }
});

test('сенсорная карта: касание точки приближает реальную схему', async ({
  browser,
  browserName,
}) => {
  test.skip(browserName === 'firefox', 'Firefox не поддерживает isMobile');
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  try {
    const page = await context.newPage();
    await page.goto('http://127.0.0.1:4321/map/');
    const svg = page.locator('.floor-plan');
    const before = (await svg.boundingBox())!.width;
    await page.locator('[data-point="20"]').tap();
    await expect(page.locator('[data-point="20"]')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect((await svg.boundingBox())!.width).toBeGreaterThan(before * 2);
    await expect(page.locator('[data-detail-title]')).toContainText(
      'Точка № 20',
    );
    await page.getByRole('button', { name: 'Сбросить масштаб' }).tap();
    expect((await svg.boundingBox())!.width).toBeCloseTo(before, 0);
  } finally {
    await context.close();
  }
});

test('главная откладывает загрузку изображения схемы до прокрутки', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('http://127.0.0.1:4321/');
  const hero = page.locator('.hero-photo img');
  await expect(hero).toHaveAttribute('srcset', /720w/);
  const svg = page.locator('#fair-map .floor-plan');
  const plan = svg.locator('.map-background');
  await expect(plan).toHaveAttribute('data-src', /plan\.webp$/);
  expect(await plan.getAttribute('href')).toBeNull();
  await svg.scrollIntoViewIfNeeded();
  await expect(plan).toHaveAttribute('href', /plan\.webp$/);
  await expect(svg).toHaveClass(/has-map-background/);
});
