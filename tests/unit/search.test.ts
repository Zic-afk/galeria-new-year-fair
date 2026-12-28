import { describe, expect, it } from 'vitest';
import { createSearch, normalize, queryPoint } from '../../src/features/search';
import { validateCategories, validateShops } from '../../src/data/validate';
import map from '../../src/data/map.json';
import rawShops from '../fixtures/shops.json';
import rawCategories from '../fixtures/categories.json';

const categories = validateCategories(rawCategories);
const shops = validateShops(rawShops, map.points, categories).filter(
  (shop) => shop.published,
);
const search = createSearch(shops, categories);

describe('поиск по каталогу', () => {
  it.each([
    ['Ёлка', 1],
    ['елка', 1],
    ['  ЕЛКА  ', 1],
    ['точка 17', 17],
    ['№ 01', 1],
    ['стеклянный   шар', 1],
    ['упаковка подарков', 1],
    ['сувениры', 1],
    ['фарфоровые', 1],
    ['керамика', 1],
    ['открыта', 1],
    ['вареж', 17],
    ['рукавицы', 17],
    ['подарочная упаковка', 1],
  ])('находит %s', (query, id) => {
    expect(search(query)[0]?.shop.id).toBe(id);
  });
  it('отдаёт приоритет точному названию и номеру', () => {
    expect(search('елка').map(({ shop }) => shop.id)).toEqual([1, 17]);
    expect(search('1').map(({ shop }) => shop.id)).toEqual([1]);
  });
  it('объединяет совпавшие товары магазина и возвращает услуги', () => {
    const result = search('ёлочные игрушки');
    expect(result).toHaveLength(1);
    expect(result[0].products).toHaveLength(2);
    expect(search('упаковка подарков')[0].services).toEqual([
      'Упаковка подарков',
    ]);
  });
  it.each(['украшения для ёлки', 'ёлочние игрушки', 'ёлочные игрушкм'])(
    'находит оба товара без лишнего продавца по запросу «%s»',
    (query) => {
      const results = search(query);
      expect(results.map(({ shop }) => shop.id)).toEqual([1]);
      expect(results[0].products).toHaveLength(2);
    },
  );
  it.each(['ёлочные игрушки', 'ёлочние игрушки', 'ёлочные игрушкм'])(
    'не объединяет разные позиции продавца по запросу «%s»',
    (query) => {
      const unrelatedShop = {
        ...shops[1],
        name: 'Праздничная лавка',
        shortDescription: 'Подарки для всей семьи',
        description: 'Подарки для всей семьи',
        keywords: [],
        products: [{ name: 'Ёлочные гирлянды' }, { name: 'Мягкие игрушки' }],
        services: ['Ремонт игрушек'],
      };
      const find = createSearch([shops[0], unrelatedShop], categories);
      const results = find(query);
      expect(results.map(({ shop }) => shop.id)).toEqual([1]);
      expect(results[0].products).toHaveLength(2);
    },
  );
  it('сочетает категории с запросом', () => {
    expect(search('елка', 'decor').map(({ shop }) => shop.id)).toEqual([17]);
    expect(search('17', 'souvenirs')).toEqual([]);
  });
  it('обрабатывает пустые и некорректные запросы и отсутствие данных', () => {
    expect(normalize('  ЁЛКА  И СНЕГ ')).toBe('елка и снег');
    expect(queryPoint('точка 1.5')).toBeUndefined();
    expect(search('  ')).toHaveLength(2);
    expect(search('800')).toEqual([]);
    expect(search('ксюпдп')).toEqual([]);
    expect(createSearch([], [])('1')).toEqual([]);
  });
});

describe('ключевые слова администратора', () => {
  const keywordShops = [
    {
      ...shops[0],
      id: 20,
      name: 'Мастерская',
      shortDescription: 'Ручная работа',
      description: 'Деревянные изделия',
      keywords: ['Новогодние игрушки', 'шоколад', 'сувениры'],
      products: [],
      services: [],
    },
    {
      ...shops[1],
      id: 21,
      name: 'Текстиль',
      shortDescription: 'Тёплые вещи',
      description: 'Шапки и шарфы',
      keywords: ['шапки', 'аксессуары'],
      products: [],
      services: [],
    },
    { ...shops[0], id: 22, published: false, keywords: ['шоколад'] },
  ];
  const find = createSearch(keywordShops, categories);
  it.each([
    'ШОКОЛАД',
    'шоколадом',
    'шокалад',
    'новогодние, игрушки',
    'игрушка',
    'деревянные сувениры',
    'сувениры деревянные',
    'точка № 20',
  ])('находит ключевое слово или сочетание: %s', (query) => {
    expect(find(query).map((x) => x.shop.id)).toEqual([20]);
  });
  it('не показывает черновики или продавца с частичным совпадением', () => {
    expect(find('шоколад шапки')).toEqual([]);
    expect(find('22')).toEqual([]);
    expect(find('шапки').map((x) => x.shop.id)).toEqual([21]);
  });
});
