class FairGallery extends HTMLElement {
  connectedCallback() {
    const dialog = this.querySelector('dialog');
    const frames = Array.from(
      this.querySelectorAll<HTMLButtonElement>('[data-photo]'),
    );
    const img = this.querySelector<HTMLImageElement>('[data-full]');
    const caption = this.querySelector<HTMLElement>('[data-caption]');
    const counter = this.querySelector<HTMLElement>('[data-counter]');
    if (!dialog || !img || !caption || !counter || !frames.length) return;
    let active = 0;
    let swipeStart: number | undefined;
    let opener: HTMLButtonElement | undefined;
    const showAll = this.querySelector<HTMLButtonElement>('[data-show-all]');
    showAll?.addEventListener('click', () => {
      const expand = showAll.getAttribute('aria-expanded') !== 'true';
      for (const frame of frames.slice(5)) frame.hidden = !expand;
      showAll.setAttribute('aria-expanded', String(expand));
      showAll.textContent = expand
        ? 'Свернуть фотографии'
        : `Все фотографии (${frames.length})`;
    });

    function display(index: number) {
      active = (index + frames.length) % frames.length;
      const preview = frames[active].querySelector('img');
      if (!preview) return;
      img!.src = preview.src;
      img!.alt = preview.alt;
      caption!.textContent = preview.alt;
      counter!.textContent = active + 1 + ' / ' + frames.length;
    }

    frames.forEach((frame, index) =>
      frame.addEventListener('click', () => {
        opener = frame;
        display(index);
        dialog.showModal();
      }),
    );
    dialog.addEventListener('close', () => opener?.focus());
    this.querySelector('[data-close]')?.addEventListener('click', () =>
      dialog.close(),
    );
    this.querySelector('[data-previous]')?.addEventListener('click', () =>
      display(active - 1),
    );
    this.querySelector('[data-next]')?.addEventListener('click', () =>
      display(active + 1),
    );
    for (const button of dialog.querySelectorAll<HTMLButtonElement>(
      '.gallery-nav button',
    )) {
      button.disabled = frames.length < 2;
    }
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        display(active + (event.key === 'ArrowLeft' ? -1 : 1));
      }
    });
    img.addEventListener(
      'touchstart',
      (event) => {
        swipeStart = event.changedTouches[0]?.clientX;
      },
      { passive: true },
    );
    img.addEventListener(
      'touchend',
      (event) => {
        const end = event.changedTouches[0]?.clientX;
        if (
          swipeStart !== undefined &&
          end !== undefined &&
          Math.abs(end - swipeStart) > 45
        ) {
          display(active + (end < swipeStart ? 1 : -1));
        }
        swipeStart = undefined;
      },
      { passive: true },
    );
  }
}
customElements.define('fair-gallery', FairGallery);
