export const CHEVRON_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5.5 15.5 12 9 18.5"/></svg>';
export function buildImageStrips(prose: HTMLElement): Array<() => void> {
  const layouts: Array<() => void> = [];
  const groups = new Map<string, HTMLImageElement[]>();
  prose.querySelectorAll<HTMLImageElement>('img[data-group]').forEach((img) => {
    if (img.closest('.lm-player-group')) return;
    const scope = img.closest('.lm-card, .lm-col');
    if (scope && scope !== prose) return;
    const key = img.dataset.group ?? '';
    if (!key) return;
    const list = groups.get(key) ?? [];
    list.push(img);
    groups.set(key, list);
  });
  for (const [name, images] of groups) {
    if (images.length < 2) continue;
    const first = images[0];
    const anchorBlock = first.closest('p') ?? first;
    const strip = document.createElement('div');
    strip.className = 'imgstrip';
    strip.dataset.group = name;
    const viewport = document.createElement('div');
    viewport.className = 'imgstrip-viewport';
    const track = document.createElement('div');
    track.className = 'imgstrip-track';
    viewport.append(track);
    const prev = document.createElement('button');
    prev.type = 'button';
    prev.className = 'imgstrip-nav prev';
    prev.setAttribute('aria-label', '上一张');
    prev.innerHTML = CHEVRON_SVG.replace('<path d="M9 5.5 15.5 12 9 18.5"', '<path d="M15 5.5 8.5 12l6.5 6.5"');
    const next = document.createElement('button');
    next.type = 'button';
    next.className = 'imgstrip-nav next';
    next.setAttribute('aria-label', '下一张');
    next.innerHTML = CHEVRON_SVG;
    const counter = document.createElement('p');
    counter.className = 'imgstrip-count';
    const caption = document.createElement('p');
    caption.className = 'lm-media-caption imgstrip-caption';
    strip.append(viewport, prev, next, counter);
    const displayed = document.createElement('div');
    displayed.className = 'imgstrip-media';
    displayed.append(strip, caption);
    anchorBlock.after(displayed);
    // 把组内图片挪进轨道，并清掉变空的段落壳
    const shells = new Set<Element>();
    for (const img of images) {
      const shell = img.closest('p');
      track.append(img);
      if (shell && shell !== strip && shell.textContent?.trim() === '' && !shell.querySelector('img, input, a')) shells.add(shell);
    }
    shells.forEach((shell) => shell.remove());
    layouts.push(initStrip(strip, images, prev, next, counter, caption));
  }
  return layouts;
}

function initStrip(
  strip: HTMLElement,
  images: HTMLImageElement[],
  prev: HTMLButtonElement,
  next: HTMLButtonElement,
  counter: HTMLElement,
  caption: HTMLElement,
): () => void {
  const count = images.length;
  let active = 0;
  const scaleOf = (ad: number) => (ad === 0 ? 1.16 : ad === 1 ? 0.88 : ad === 2 ? 0.74 : 0.6);
  const stateOf = (ad: number) => {
    if (ad === 0) return { s: 1.16, o: 1, z: 3, sat: 1 };
    if (ad === 1) return { s: 0.88, o: 0.55, z: 2, sat: 0.72 };
    if (ad === 2) return { s: 0.74, o: 0.28, z: 1, sat: 0.6 };
    return { s: 0.6, o: 0, z: 0, sat: 0.5 };
  };
  const layout = () => {
    const height = Math.min(305, Math.max(1, (strip.clientHeight - 16) / scaleOf(0)));
    const availableWidth = Math.max(1, (strip.clientWidth - 16) / scaleOf(0));
    const widths = images.map((img) => {
      const naturalW = img.naturalWidth || 4;
      const naturalH = img.naturalHeight || 3;
      const naturalWidth = Math.min(height * 1.9, Math.max(height * 0.45, height * naturalW / naturalH));
      const width = img.dataset.width ?? '';
      if (!/^\d+(?:\.\d+)?(?:%|px|rem|em|vw)$/.test(width)) return Math.min(naturalWidth, availableWidth);
      img.style.width = width;
      return Math.min(img.offsetWidth || naturalWidth, availableWidth);
    });
    const offsets = new Array<number>(count).fill(0);
    const dists = new Array<number>(count).fill(0);
    for (const side of [1, -1]) {
      let edge = (widths[active] * scaleOf(0)) / 2;
      const maxAd = side === 1 ? Math.floor(count / 2) : Math.floor((count - 1) / 2);
      for (let ad = 1; ad <= maxAd; ad += 1) {
        const index = (((active + side * ad) % count) + count) % count;
        const half = (widths[index] * scaleOf(ad)) / 2;
        const tuck = half * (ad === 1 ? 0.55 : 0.9);
        const off = edge + half - tuck;
        offsets[index] = side * off;
        dists[index] = side * ad;
        edge = off + half;
      }
    }
    images.forEach((img, index) => {
      const dist = dists[index];
      const state = stateOf(Math.abs(dist));
      img.style.width = `${widths[index]}px`;
      img.style.height = `${height}px`;
      img.style.setProperty('--off', `${offsets[index]}px`);
      img.style.setProperty('--s', String(state.s));
      img.style.setProperty('--o', String(state.o));
      img.style.setProperty('--z', String(state.z));
      img.style.setProperty('--sat', String(state.sat));
      img.classList.toggle('is-center', dist === 0);
      img.onclick = (event) => {
        if (dist === 0) return; // 中间图交给正文灯箱
        event.stopPropagation();
        active = (((active + dist) % count) + count) % count;
        layout();
      };
    });
    counter.textContent = `${active + 1} / ${count}`;
    caption.textContent = images[active].alt;
    caption.hidden = !images[active].alt.trim();
  };
  prev.addEventListener('click', (event) => {
    event.stopPropagation();
    active = (active - 1 + count) % count;
    layout();
  });
  next.addEventListener('click', (event) => {
    event.stopPropagation();
    active = (active + 1) % count;
    layout();
  });
  strip.addEventListener('click', (event) => {
    // 侧图点击已在 img.onclick 处理，导航按钮之外不冒泡到正文灯箱
    if ((event.target as HTMLElement).closest('.imgstrip-nav')) event.stopPropagation();
  });
  images.forEach((img) => {
    if (!img.complete) img.addEventListener('load', layout, { once: true });
  });
  layout();
  return layout;
}

