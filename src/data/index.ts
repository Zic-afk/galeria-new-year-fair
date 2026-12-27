import rawFair from './fair.json';
import rawShops from './shops.json';
import rawCategories from './categories.json';
import rawPhotos from './photos.json';
import layout from './map.json';
import {
  validateCategories,
  validateFair,
  validateMap,
  validatePhotos,
  validateShops,
} from './validate';

export { layout };
export const fair = validateFair(rawFair);
export const points = validateMap(layout.points);
export const categories = validateCategories(rawCategories);
export const photos = validatePhotos(rawPhotos);
export const shops = validateShops(rawShops, points, categories).filter(
  (shop) => shop.published,
);
export const categoryName = (id: string) =>
  categories.find((category) => category.id === id)?.name ?? id;

export const searchShops = shops.map(
  ({
    id,
    slug,
    name,
    category,
    shortDescription,
    description,
    products,
    services,
    keywords,
  }) => ({
    id,
    slug,
    name,
    category,
    shortDescription,
    description,
    products,
    services,
    keywords,
    images: [],
    published: true,
  }),
);
