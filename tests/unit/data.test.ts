import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { categories, layout, points, shops } from '../../src/data';
import {
  contactHref,
  imagePath,
  validateFair,
  validateMap,
  validatePhotos,
  validateShops,
} from '../../src/data/validate';
import rawShops from '../fixtures/shops.json';
import rawCategories from '../fixtures/categories.json';

describe('данные и исходная схема', () => {
  it('сохраняет все 74 номера и координаты, контуры и ориентиры', () => {
    const original = readFileSync(
      new URL('../../yarmarka-galereya.html', import.meta.url),
      'utf8',
    );
    const coordinates = original.match(/const P='([^']+)'/)?.[1].split(' ');
    expect(points.map(({ x, y }) => x + ',' + y)).toEqual(coordinates);
    expect(points.map(({ id }) => id)).toEqual(
      Array.from({ length: 74 }, (_, index) => index + 1),
    );
    expect(layout.viewBox).toBe(original.match(/viewBox="([^"]+)"/)?.[1]);
    expect(layout.islands).toEqual(
      JSON.parse(original.match(/let svg=(.+?)\.map/)![1]),
    );
    expect(layout.lift).toEqual([586, 135, 98, 58]);
    for (const { x, y, label } of layout.landmarks) {
      expect(original).toContain(
        '<text x="' + x + '" y="' + y + '">' + label + '</text>',
      );
    }
  });
  it('отклоняет отсутствие координат, дубликаты и недопустимые номера', () => {
    expect(() => validateMap(points.slice(1))).toThrow();
    expect(() => validateMap([points[1], ...points.slice(1)])).toThrow();
    expect(() =>
      validateMap([{ ...points[0], id: 75 }, ...points.slice(1)]),
    ).toThrow();
    expect(() =>
      validateShops([{ ...rawShops[0], id: 0 }], points, rawCategories),
    ).toThrow();
    expect(() =>
      validateShops(
        [{ ...rawShops[0], id: 3 }],
        points.slice(3),
        rawCategories,
      ),
    ).toThrow();
  });
  it('проверяет обязательные поля, slug и цены', () => {
    expect(validateShops(rawShops, points, rawCategories)).toHaveLength(3);
    expect(() =>
      validateShops([rawShops[0], rawShops[0]], points, rawCategories),
    ).toThrow();
    expect(() =>
      validateShops(
        [rawShops[0], { ...rawShops[1], slug: '1' }],
        points,
        rawCategories,
      ),
    ).toThrow();
    expect(() =>
      validateShops([{ ...rawShops[0], name: '' }], points, rawCategories),
    ).toThrow();
    expect(() =>
      validateShops(
        [{ ...rawShops[0], products: [{ name: 'Товар', price: -1 }] }],
        points,
        rawCategories,
      ),
    ).toThrow();
    expect(() => validateShops(rawShops, points, [])).toThrow();
    expect(() => validateFair({ latitude: 200 })).toThrow();
    expect(() =>
      validatePhotos([{ path: '../test.webp', alt: 'Фото' }]),
    ).toThrow();
    expect(validateShops(shops, points, categories)).toEqual(shops);
  });
  it('разрешает только локальные фотографии и безопасные контакты', () => {
    expect(imagePath('/images/shops/1/cover.webp')).toBe(true);
    expect(imagePath('/images/shops/../cover.webp')).toBe(false);
    expect(
      contactHref({ type: 'website', value: 'javascript:1' }),
    ).toBeUndefined();
    expect(contactHref({ type: 'phone', value: '+7 (999) 111-22-33' })).toBe(
      'tel:+79991112233',
    );
    expect(
      contactHref({ type: 'telegram', value: 'https://other.example' }),
    ).toBeUndefined();
  });
});
