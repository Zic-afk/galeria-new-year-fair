import Fuse from 'fuse.js';
import synonyms from '../../data/synonyms.json';
import type { Category, Product, Shop } from '../../types/fair';
import { normalize, queryPoint } from './query';

export { normalize, queryPoint };
const stop = new Set(['и', 'в', 'на', 'для', 'с', 'из', 'по', 'к', 'у', 'от']);
const words = (value: string) => value.match(/[\p{L}\p{N}]+/gu) ?? [];
const phrase = (value: string) => words(normalize(value)).join(' ');
const tokens = (value: string) => {
  const all = words(phrase(value));
  const content = all.filter((word) => !stop.has(word));
  return content.length ? [...new Set(content)] : all;
};
// Light Russian ending normalization; preserve short words and avoid generic
// matches caused by comparing a query to an entire long description.
function stem(word: string) {
  if (!/^[а-я]{5,}$/u.test(word)) return word;
  const endings =
    /(?:иями|ами|ями|ыми|ими|ого|его|ому|ему|иях|ах|ях|ые|ие|ый|ий|ая|яя|ое|ее|ую|юю|ых|их|ов|ев|ам|ям|ом|ем|ой|ей|ью|ия|иям|а|я|ы|и|у|ю|е|о|ь)$/u;
  const result = word.replace(endings, '');
  return result.length >= 4 ? result : word;
}
function tokenScore(query: string, word: string) {
  if (query === word) return 0;
  if (query.length >= 2 && word.startsWith(query)) return 0.25;
  if (query.length >= 4 && stem(query) === stem(word)) return 0.2;
  if (
    query.length < 4 ||
    Math.abs(word.length - query.length) > 2 ||
    /^\d+$/.test(query)
  )
    return Infinity;
  const result = Fuse.match(query, word, {
    threshold: query.length <= 5 ? 0.25 : 0.3,
    ignoreLocation: true,
    minMatchCharLength: 2,
  });
  return result.isMatch ? 0.8 + (result.score ?? 1) : Infinity;
}
interface Entry {
  shop: Shop;
  fields: string[];
  name: string;
  keywords: string[];
  product?: Product;
  service?: string;
  aggregate?: boolean;
}
export interface ShopMatch {
  shop: Shop;
  products: Product[];
  services: string[];
}

export function createSearch(shops: Shop[], categories: Category[]) {
  const names = new Map(categories.map(({ id, name }) => [id, name]));
  const entries = shops
    .flatMap<Entry>((shop) => {
      const base: Entry = {
        shop,
        name: phrase(shop.name),
        keywords: shop.keywords.map(phrase),
        fields: [
          shop.name,
          names.get(shop.category) ?? shop.category,
          shop.shortDescription,
          shop.description,
          ...shop.keywords,
        ].map(phrase),
      };
      const products: Entry[] = shop.products.map((product) => ({
        shop,
        product,
        name: phrase(product.name),
        keywords: (product.keywords ?? []).map(phrase),
        fields: [
          product.name,
          product.description ?? '',
          ...(product.keywords ?? []),
        ].map(phrase),
      }));
      const services: Entry[] = shop.services.map((service) => ({
        shop,
        service,
        name: phrase(service),
        keywords: [],
        fields: [phrase(service)],
      }));
      return [
        base,
        ...products,
        ...services,
        {
          shop,
          aggregate: true,
          name: base.name,
          keywords: [],
          fields: [base, ...products, ...services].flatMap(
            (entry) => entry.fields,
          ),
        },
      ];
    })
    .map((entry) => ({
      ...entry,
      vocabulary: [...new Set(entry.fields.flatMap(words))],
    }));
  const aliases = synonyms.map((group) => group.map(phrase));
  const cleanMatch = (shop: Shop): ShopMatch => ({
    shop,
    products: [],
    services: [],
  });
  return (value: string, category = ''): ShopMatch[] => {
    const number = queryPoint(value);
    const query = phrase(value);
    const eligible = (shop: Shop) =>
      shop.published && (!category || shop.category === category);
    if (!query)
      return normalize(value) ? [] : shops.filter(eligible).map(cleanMatch);
    if (number !== undefined)
      return shops
        .filter((shop) => eligible(shop) && shop.id === number)
        .map(cleanMatch);
    const alternatives = new Set([
      query,
      ...aliases.filter((group) => group.includes(query)).flat(),
    ]);
    const scores = new Map<Entry, number>();
    for (const term of alternatives) {
      const queryTokens = tokens(term);
      const penalty = term === query ? 0 : 0.15;
      for (const entry of entries) {
        if (!eligible(entry.shop)) continue;
        let score = Infinity;
        if (!entry.aggregate) {
          if (entry.name === term)
            score = entry.product || entry.service ? 0.05 : 0;
          else if (entry.keywords.includes(term)) score = 0.12;
          else if ((' ' + entry.name + ' ').includes(' ' + term + ' '))
            score = 0.25;
          else if (
            entry.fields.some((field) =>
              (' ' + field + ' ').includes(' ' + term + ' '),
            )
          )
            score = 0.4;
        }
        // Every meaningful search token must match, even across keyword fields.
        if (score === Infinity && queryTokens.length) {
          const costs = queryTokens.map((token) =>
            Math.min(
              ...entry.vocabulary.map((word) => tokenScore(token, word)),
            ),
          );
          const precise = costs.every((cost) => cost <= 0.25);
          const oneField =
            !entry.aggregate &&
            entry.fields.some((field) =>
              queryTokens.every((token) =>
                words(field).some((word) =>
                  Number.isFinite(tokenScore(token, word)),
                ),
              ),
            );
          if (costs.every(Number.isFinite) && (precise || oneField))
            score =
              0.55 +
              costs.reduce((a, b) => a + b, 0) / costs.length +
              (entry.aggregate ? 0.35 : 0);
        }
        if (score + penalty < (scores.get(entry) ?? Infinity))
          scores.set(entry, score + penalty);
      }
    }
    const grouped = new Map<number, ShopMatch>();
    for (const [entry] of [...scores].sort(
      ([a, first], [b, second]) => first - second || a.shop.id - b.shop.id,
    )) {
      const match = grouped.get(entry.shop.id) ?? cleanMatch(entry.shop);
      if (entry.product) match.products.push(entry.product);
      if (entry.service) match.services.push(entry.service);
      grouped.set(entry.shop.id, match);
    }
    return [...grouped.values()];
  };
}
