import { sitePath } from '../../utils/site-path';
import { queryPoint } from '../search/query';
import type { Category, Shop } from '../../types/fair';

class FairCatalog extends HTMLElement {
  connectedCallback() {
    const form = this.querySelector('form');
    const query = this.querySelector<HTMLInputElement>('[name=q]');
    const filter = this.querySelector<HTMLSelectElement>('[name=category]');
    const cards = this.querySelector<HTMLElement>('[data-cards]');
    const status = this.querySelector<HTMLElement>('[data-status]');
    const empty = this.querySelector<HTMLElement>('[data-empty]');
    const emptyTitle = this.querySelector<HTMLElement>('[data-empty-title]');
    const emptyText = this.querySelector<HTMLElement>('[data-empty-text]');
    const mapLink = this.querySelector<HTMLAnchorElement>('[data-map-search]');
    const mapLabel = this.querySelector<HTMLElement>('[data-map-link-label]');
    const reset = this.querySelector<HTMLButtonElement>('[type=reset]');
    const directory = this.querySelector<HTMLElement>('[data-point-directory]');
    if (
      !form ||
      !query ||
      !filter ||
      !cards ||
      !status ||
      !empty ||
      !emptyTitle ||
      !emptyText ||
      !mapLink
    )
      return;
    const shops: Shop[] = JSON.parse(this.dataset.shops ?? '[]');
    const categories: Category[] = JSON.parse(this.dataset.categories ?? '[]');
    const shopCards = new Map(
      Array.from(cards.querySelectorAll<HTMLElement>('[data-shop]'), (card) => [
        Number(card.dataset.shop),
        card,
      ]),
    );
    let search:
      Promise<ReturnType<typeof import('../search').createSearch>> | undefined;
    let version = 0;

    async function update() {
      const currentVersion = ++version;
      const term = query!.value.trim();
      const category = filter!.value;
      const point = queryPoint(term);
      const isMapPoint = point !== undefined && point >= 1 && point <= 74;
      if (reset) reset.hidden = !term && !category;
      if (directory) directory.hidden = Boolean(term || category);
      let results = shops
        .filter((shop) => !category || shop.category === category)
        .map((shop) => ({
          shop,
          products: [] as Shop['products'],
          services: [] as string[],
        }));
      if (point !== undefined)
        results = results.filter(({ shop }) => shop.id === point);
      else if (term && shops.length) {
        search ??= import('../search').then(({ createSearch }) =>
          createSearch(shops, categories),
        );
        results = (await search)(term, category);
      }
      if (currentVersion !== version) return;

      const orderedCards = results.flatMap(({ shop, products, services }) => {
        const card = shopCards.get(shop.id);
        if (!card) return [];
        const matches = card.querySelector<HTMLElement>('[data-matches]');
        const overview = card.querySelector<HTMLElement>('[data-overview]');
        const names = [...products.map((product) => product.name), ...services];
        if (matches) {
          matches.replaceChildren(
            ...[...new Set(names)].map((name) => {
              const item = document.createElement('li');
              item.textContent = name;
              return item;
            }),
          );
          matches.hidden = names.length === 0;
        }
        if (overview) overview.hidden = names.length > 0;
        return [card];
      });
      cards!.replaceChildren(...orderedCards);
      empty!.hidden = results.length > 0;
      status!.textContent =
        term || category
          ? 'Найдено магазинов: ' + results.length
          : shops.length
            ? 'Магазинов в каталоге: ' + shops.length
            : 'Данные о продавцах пока недоступны';
      emptyTitle!.textContent = isMapPoint
        ? 'Точка № ' + point
        : term || category
          ? shops.length
            ? 'Ничего не найдено'
            : 'Каталог пополняется'
          : 'Каталог пока пуст';
      emptyText!.textContent = isMapPoint
        ? shops.some((shop) => shop.id === point)
          ? 'Точка есть на карте. Сбросьте фильтр, чтобы посмотреть данные.'
          : 'Информация о продавце пока недоступна. Покажем расположение на схеме.'
        : term || category
          ? shops.length
            ? 'Попробуйте изменить запрос или сбросить фильтр.'
            : 'Поиск по товарам и услугам заработает после наполнения каталога. Сейчас можно найти точку по номеру.'
          : 'Расположение всех торговых точек уже доступно на схеме.';
      mapLink!.href = isMapPoint
        ? sitePath(`/map/?point=${point}`)
        : sitePath('/map/');
      if (mapLabel)
        mapLabel.textContent = isMapPoint
          ? 'Показать точку на карте'
          : 'Открыть карту';
    }

    const params = new URLSearchParams(location.search);
    if (params.get('q')) query.value = params.get('q') ?? '';
    if (categories.some(({ id }) => id === params.get('category')))
      filter.value = params.get('category') ?? '';
    query.addEventListener(
      'focus',
      () => {
        if (shops.length)
          search ??= import('../search').then(({ createSearch }) =>
            createSearch(shops, categories),
          );
      },
      { once: true },
    );
    query.addEventListener('input', () => void update());
    filter.addEventListener('change', () => void update());
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      void update();
    });
    form.addEventListener('reset', () => {
      queueMicrotask(() => void update());
    });
    if (query.value || filter.value) void update();
  }
}
customElements.define('fair-catalog', FairCatalog);
