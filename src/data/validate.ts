import type {
  Category,
  Contact,
  MapPoint,
  Shop,
  Photo,
  Fair,
} from '../types/fair';

const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const string = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;
const strings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every(string);
const slug = (value: unknown) =>
  string(value) && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
export const mapId = (value: unknown): value is number =>
  typeof value === 'number' &&
  Number.isInteger(value) &&
  value >= 1 &&
  value <= 74;
export const imagePath = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^\/images\/(fair|shops)\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.(webp|avif)$/.test(
    value,
  );

function unique<T>(values: T[], message: string) {
  if (new Set(values).size !== values.length) throw new Error(message);
}

export function contactHref(contact: Contact): string | undefined {
  if (contact.type === 'phone') {
    return /^\+?[\d ()-]+$/.test(contact.value) &&
      /\d{7,15}$/.test(contact.value.replace(/[ ()-]/g, ''))
      ? 'tel:' + contact.value.replace(/[ ()-]/g, '')
      : undefined;
  }
  if (contact.type === 'telegram') {
    const handle = contact.value.replace(/^@/, '');
    return /^[a-zA-Z0-9_]{5,32}$/.test(handle)
      ? 'https://t.me/' + handle
      : undefined;
  }
  if (contact.type === 'website') {
    try {
      const url = new URL(contact.value);
      if (url.protocol === 'https:' && !url.username && !url.password)
        return url.href;
    } catch {
      return undefined;
    }
  }
}

export function validateMap(value: unknown): MapPoint[] {
  if (
    !Array.isArray(value) ||
    value.length !== 74 ||
    !value.every(
      (p) =>
        object(p) &&
        mapId(p.id) &&
        Number.isFinite(p.x) &&
        Number.isFinite(p.y),
    )
  ) {
    throw new Error(
      'Схема должна содержать 74 точки с корректными идентификаторами и координатами.',
    );
  }
  unique(
    value.map((p) => p.id),
    'Номера точек на схеме должны быть уникальными.',
  );
  return value;
}

export function validateCategories(value: unknown): Category[] {
  if (
    !Array.isArray(value) ||
    !value.every((c) => object(c) && slug(c.id) && string(c.name))
  ) {
    throw new Error('Некорректные данные категорий.');
  }
  unique(
    value.map((c) => c.id),
    'Идентификаторы категорий должны быть уникальными.',
  );
  return value;
}

function product(value: unknown) {
  return (
    object(value) &&
    string(value.name) &&
    (value.description === undefined || string(value.description)) &&
    (value.price === undefined ||
      (typeof value.price === 'number' &&
        Number.isFinite(value.price) &&
        value.price >= 0)) &&
    (value.image === undefined || imagePath(value.image)) &&
    (value.keywords === undefined || strings(value.keywords))
  );
}

function contact(value: unknown) {
  return (
    object(value) &&
    string(value.value) &&
    (value.type === 'phone' ||
      value.type === 'telegram' ||
      value.type === 'website') &&
    Boolean(contactHref({ type: value.type, value: value.value }))
  );
}

export function validateShops(
  value: unknown,
  points: MapPoint[],
  categories: Category[],
): Shop[] {
  if (!Array.isArray(value))
    throw new Error('Торговые точки должны быть массивом.');
  const pointIds = new Set(points.map((p) => p.id));
  const categoryIds = new Set(categories.map((c) => c.id));
  for (const [index, shop] of value.entries()) {
    if (
      !object(shop) ||
      !mapId(shop.id) ||
      !pointIds.has(shop.id) ||
      !slug(shop.slug) ||
      !string(shop.name) ||
      !string(shop.category) ||
      !categoryIds.has(shop.category) ||
      !string(shop.shortDescription) ||
      !string(shop.description) ||
      !Array.isArray(shop.images) ||
      !shop.images.every(imagePath) ||
      !Array.isArray(shop.products) ||
      !shop.products.every(product) ||
      !strings(shop.services) ||
      !strings(shop.keywords) ||
      (shop.contacts !== undefined &&
        (!Array.isArray(shop.contacts) || !shop.contacts.every(contact))) ||
      typeof shop.published !== 'boolean'
    ) {
      throw new Error(
        'Некорректная запись магазина в shops.json, позиция ' + (index + 1),
      );
    }
  }
  unique(
    value.map((shop) => shop.id),
    'Номера магазинов должны быть уникальными.',
  );
  unique(
    value.map((shop) => shop.slug),
    'Slug магазинов должны быть уникальными.',
  );
  return value;
}

export function validatePhotos(value: unknown): Photo[] {
  if (
    !Array.isArray(value) ||
    !value.every(
      (photo) => object(photo) && imagePath(photo.path) && string(photo.alt),
    )
  ) {
    throw new Error('Некорректная запись в photos.json.');
  }
  unique(
    value.map((photo) => photo.path),
    'Фотографии должны быть уникальными.',
  );
  return value;
}

export function validateFair(value: unknown): Fair {
  const required = ['name', 'description', 'venue', 'city', 'address', 'metro'];
  const optional = ['dates', 'hours', 'floor'];
  if (
    !object(value) ||
    !required.every((key) => string(value[key])) ||
    !optional.every((key) => value[key] === null || string(value[key])) ||
    typeof value.latitude !== 'number' ||
    !(Math.abs(value.latitude) <= 90) ||
    typeof value.longitude !== 'number' ||
    !(Math.abs(value.longitude) <= 180)
  ) {
    throw new Error('Некорректная информация о ярмарке.');
  }
  return value as unknown as Fair;
}
