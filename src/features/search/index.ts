import Fuse from 'fuse.js';
import synonyms from '../../data/synonyms.json';
import type { Category, Product, Shop } from '../../types/fair';

import { normalize, queryPoint } from './query';

export { normalize, queryPoint };
const normalizeList = (values: string[]) => values.map(normalize);
const words = (value: string) => value.match(/[\p{L}\p{N}]+/gu) ?? [];

const fuzzyOptions = {
  threshold: 0.32,
  ignoreLocation: true,
  minMatchCharLength: 2,
};

function matchesPhrase(tokens: string[], field: string) {
  const fieldWords = words(field);
  return tokens.every((token) =>
    fieldWords.some(
      (word) =>
        word.startsWith(token) ||
        (token.length >= 3 && Fuse.match(token, word, fuzzyOptions).isMatch),
    ),
  );
}

interface Entry {
  shop: Shop;
  fields: string[];
  name: string;
  product?: Product;
  service?: string;
}
export interface ShopMatch {
  shop: Shop;
  products: Product[];
  services: string[];
}

export function createSearch(shops: Shop[], categories: Category[]) {
  const names = new Map(categories.map(({ id, name }) => [id, name]));
  const entries = shops.flatMap<Entry>((shop) => [
    {
      shop,
      name: normalize(shop.name),
      fields: normalizeList([
        shop.name,
        names.get(shop.category) ?? shop.category,
        shop.shortDescription,
        shop.description,
        ...shop.keywords,
      ]),
    },
    ...shop.products.map((product) => ({
      shop,
      product,
      name: normalize(product.name),
      fields: normalizeList([
        product.name,
        product.description ?? '',
        ...(product.keywords ?? []),
      ]),
    })),
    ...shop.services.map((service) => ({
      shop,
      service,
      name: normalize(service),
      fields: [normalize(service)],
    })),
  ]);
  const fuse = new Fuse(entries, {
    ...fuzzyOptions,
    keys: ['fields'],
    includeScore: true,
    includeMatches: true,
  });
  const cleanMatch = (shop: Shop): ShopMatch => ({
    shop,
    products: [],
    services: [],
  });
  const aliases = synonyms.map(normalizeList);

  return (value: string, category = ''): ShopMatch[] => {
    const query = normalize(value);
    const eligible = (shop: Shop) => !category || shop.category === category;
    if (!query) return shops.filter(eligible).map(cleanMatch);
    const number = queryPoint(query);
    if (number !== undefined)
      return shops
        .filter((shop) => shop.id === number && eligible(shop))
        .map(cleanMatch);

    const alternatives = new Set([
      query,
      ...(aliases.find((group) => group.includes(query)) ?? []),
    ]);
    const scores = new Map<Entry, number>();
    function rank(entry: Entry, score: number) {
      if (eligible(entry.shop) && score < (scores.get(entry) ?? Infinity))
        scores.set(entry, score);
    }
    for (const term of alternatives) {
      const penalty = term === query ? 0 : 0.15;
      const tokens = words(term);
      for (const entry of entries) {
        if (entry.name === term)
          rank(entry, penalty + (entry.product || entry.service ? 0.05 : 0));
        else if (entry.fields.includes(term)) rank(entry, 0.18 + penalty);
        else if (entry.name.startsWith(term)) rank(entry, 0.25 + penalty);
        else if (entry.fields.some((field) => field.includes(term)))
          rank(entry, 0.45 + penalty);
        else if (
          tokens.length > 1 &&
          tokens.every((token) =>
            entry.fields.some((field) =>
              words(field).some((word) => word.startsWith(token)),
            ),
          )
        )
          rank(entry, 0.65 + penalty);
      }
      if (term.length >= 3) {
        for (const { item, score, matches } of fuse.search(term)) {
          // A fuzzy phrase must have evidence for every word in one matching field.
          if (
            tokens.length > 1 &&
            !matches?.some(({ value }) => value && matchesPhrase(tokens, value))
          )
            continue;
          rank(item, 1 + penalty + (score ?? 1));
        }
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
