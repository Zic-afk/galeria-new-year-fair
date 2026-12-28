import { sitePath } from '../../utils/site-path';
import { queryPoint } from '../search/query';
import type { Category, Shop } from '../../types/fair';

class FairMap extends HTMLElement {
  connectedCallback() {
    const viewport = this.querySelector<HTMLElement>('[data-viewport]');
    const svg = this.querySelector<SVGSVGElement>('svg');
    const form = this.querySelector<HTMLFormElement>('form');
    const input = this.querySelector<HTMLInputElement>('[name=point]');
    const title = this.querySelector<HTMLElement>('[data-detail-title]');
    const copy = this.querySelector<HTMLElement>('[data-detail-copy]');
    const link = this.querySelector<HTMLAnchorElement>('[data-detail-link]');
    const status = this.querySelector<HTMLElement>('[data-map-status]');
    if (
      !viewport ||
      !svg ||
      !form ||
      !input ||
      !title ||
      !copy ||
      !link ||
      !status
    )
      return;
    // The full-size plan is below the fold on the home page. Load it shortly
    // before it is visible; the vector schematic remains usable meanwhile.
    const background = svg.querySelector<SVGImageElement>('image[data-src]');
    if (background) {
      const loadBackground = () => {
        const source = background.getAttribute('data-src');
        if (!source) return;
        background.addEventListener(
          'load',
          () => {
            svg.classList.add('has-map-background');
          },
          { once: true },
        );
        background.setAttribute('href', source);
        background.removeAttribute('data-src');
      };
      if ('IntersectionObserver' in window) {
        const observer = new IntersectionObserver(
          (entries) => {
            if (entries.some((entry) => entry.isIntersecting)) {
              observer.disconnect();
              loadBackground();
            }
          },
          { rootMargin: '400px' },
        );
        observer.observe(viewport);
      } else {
        loadBackground();
      }
    }
    const elements = new Map(
      Array.from(
        this.querySelectorAll<SVGGElement>('[data-point]'),
        (marker) => [Number(marker.dataset.point), marker],
      ),
    );
    const allShops: Shop[] = JSON.parse(this.dataset.shops ?? '[]');
    const shops = new Map(allShops.map((shop) => [shop.id, shop]));
    const categories: Category[] = JSON.parse(this.dataset.categories ?? '[]');
    let search:
      Promise<ReturnType<typeof import('../search').createSearch>> | undefined;
    let active: SVGGElement | undefined;
    let zoom = 1;
    let version = 0;
    let drag:
      | { id: number; x: number; y: number; left: number; top: number }
      | undefined;

    function center(marker: SVGGElement) {
      const area = viewport!.getBoundingClientRect();
      const bounds = marker.getBoundingClientRect();
      viewport!.scrollBy(
        bounds.x + bounds.width / 2 - area.x - area.width / 2,
        bounds.y + bounds.height / 2 - area.y - area.height / 2,
      );
    }

    function choose(id: number, move = false) {
      const marker = elements.get(id);
      if (!marker) return;
      active?.setAttribute('aria-pressed', 'false');
      active = marker;
      marker.setAttribute('aria-pressed', 'true');
      // An overview fits the whole plan. Enlarge on narrow screens so the
      // selected number and neighbouring points are readable.
      const narrow = viewport!.clientWidth < 640;
      const readableScale = Math.min(4, 1050 / viewport!.clientWidth);
      if (narrow && zoom < readableScale) {
        scale(readableScale);
        move = true;
      }
      if (move) center(marker);
      const shop = shops.get(id);
      title!.textContent = 'Точка № ' + id + (shop ? '. ' + shop.name : '');
      const details = marker
        .closest('fair-map')
        ?.querySelector<HTMLTemplateElement>('[data-shop-detail="' + id + '"]');
      copy!.textContent =
        details?.content.textContent?.trim() ||
        'Информация о продавце пока недоступна.';
      link!.hidden = !shop;
      if (shop) link!.href = sitePath(`/shops/${shop.slug}/`);
      else link!.removeAttribute('href');
      status!.textContent = 'Выбрана точка № ' + id;
    }

    function scale(
      requested: number,
      x = viewport!.clientWidth / 2,
      y = viewport!.clientHeight / 2,
    ) {
      const oldWidth = svg!.getBoundingClientRect().width;
      const offsetX = viewport!.scrollLeft + x;
      const offsetY = viewport!.scrollTop + y;
      const maximum = viewport!.clientWidth < 640 ? 4 : 3;
      zoom = Math.min(maximum, Math.max(1, requested));
      svg!.style.setProperty('--map-scale', String(zoom));
      const ratio = oldWidth
        ? svg!.getBoundingClientRect().width / oldWidth
        : 1;
      viewport!.scrollLeft = offsetX * ratio - x;
      viewport!.scrollTop = offsetY * ratio - y;
    }

    function mark(ids: Set<number>) {
      for (const [id, marker] of elements)
        marker.classList.toggle('is-match', ids.has(id));
    }

    async function find(value: string) {
      const currentVersion = ++version;
      if (!value.trim()) {
        mark(new Set());
        status!.textContent = '';
        return;
      }
      const number = queryPoint(value);
      if (number !== undefined) {
        mark(new Set());
        if (elements.has(number)) choose(number, true);
        else status!.textContent = 'Введите номер точки от 1 до 74.';
        return;
      }
      if (!allShops.length) {
        status!.textContent = 'На карте пока доступен только поиск по номеру.';
        return;
      }
      search ??= import('../search').then(({ createSearch }) =>
        createSearch(allShops, categories),
      );
      const results = (await search)(value);
      if (currentVersion !== version) return;
      mark(new Set(results.map(({ shop }) => shop.id)));
      if (results.length) choose(results[0].shop.id, true);
      status!.textContent = results.length
        ? 'Найдено точек: ' + results.length
        : 'На карте ничего не найдено.';
    }

    for (const [id, marker] of elements) {
      marker.addEventListener('click', () => choose(id));
      marker.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          choose(id);
        }
      });
    }
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      void find(input.value);
    });
    input.addEventListener('input', () => {
      if (!input.value.trim()) void find('');
    });

    for (const button of this.querySelectorAll<HTMLButtonElement>(
      '[data-zoom]',
    )) {
      button.addEventListener('click', () => {
        if (button.dataset.zoom === 'reset') {
          scale(1);
          viewport.scrollTo(0, 0);
        } else {
          const increase = button.dataset.zoom === 'in';
          const firstMobileZoom =
            increase && zoom === 1 && viewport.clientWidth < 640;
          scale(
            firstMobileZoom
              ? Math.min(4, 1050 / viewport.clientWidth)
              : zoom * (increase ? 1.3 : 1 / 1.3),
          );
        }
      });
    }

    viewport.addEventListener('keydown', (event) => {
      const offsets: Record<string, number[]> = {
        ArrowLeft: [-70, 0],
        ArrowRight: [70, 0],
        ArrowUp: [0, -70],
        ArrowDown: [0, 70],
      };
      const offset = offsets[event.key];
      if (offset) {
        event.preventDefault();
        viewport.scrollBy(offset[0], offset[1]);
      } else if (['+', '=', '-', '0'].includes(event.key)) {
        event.preventDefault();
        scale(
          event.key === '0' ? 1 : zoom * (event.key === '-' ? 1 / 1.3 : 1.3),
        );
        if (event.key === '0') viewport.scrollTo(0, 0);
      }
    });

    viewport.addEventListener('pointerdown', (event) => {
      if (
        event.pointerType !== 'mouse' ||
        event.button !== 0 ||
        !(event.target instanceof Element) ||
        !svg.contains(event.target) ||
        event.target.closest('[data-point]')
      )
        return;
      drag = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        left: viewport.scrollLeft,
        top: viewport.scrollTop,
      };
      viewport.setPointerCapture(event.pointerId);
      viewport.classList.add('is-dragging');
    });
    viewport.addEventListener('pointermove', (event) => {
      if (drag?.id !== event.pointerId) return;
      viewport.scrollLeft = drag.left - (event.clientX - drag.x);
      viewport.scrollTop = drag.top - (event.clientY - drag.y);
    });
    viewport.addEventListener('lostpointercapture', () => {
      drag = undefined;
      viewport.classList.remove('is-dragging');
    });

    let pinchDistance = 0;
    viewport.addEventListener(
      'touchmove',
      (event) => {
        if (event.touches.length !== 2) return;
        if (event.cancelable) event.preventDefault();
        const [first, second] = Array.from(event.touches);
        const distance = Math.hypot(
          first.clientX - second.clientX,
          first.clientY - second.clientY,
        );
        const bounds = viewport.getBoundingClientRect();
        if (pinchDistance && distance) {
          scale(
            (zoom * distance) / pinchDistance,
            (first.clientX + second.clientX) / 2 - bounds.x,
            (first.clientY + second.clientY) / 2 - bounds.y,
          );
        }
        pinchDistance = distance;
      },
      { passive: false },
    );
    for (const event of ['touchend', 'touchcancel'])
      viewport.addEventListener(event, () => {
        pinchDistance = 0;
      });

    const params = new URLSearchParams(location.search);
    const point = params.get('point');
    if (point && /^\d{1,2}$/.test(point) && elements.has(Number(point))) {
      input.value = point;
      requestAnimationFrame(() => choose(Number(point), true));
    } else if (params.get('q')) {
      input.value = params.get('q') ?? '';
      void find(input.value);
    }
  }
}
customElements.define('fair-map', FairMap);
