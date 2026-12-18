// Shared reader interactions. The export embeds this module alongside prose-enhance.js.
export function mountReader({ previewScroll, article, toc, notes, notePop, lightbox, mediaScope, wheelCards, stopFollowing = () => {} }) {
  const byId = (id) => document.getElementById(id);
  const anchorId = (id) => 'user-content-' + id;
  const previous = byId('previous-image');
  const next = byId('next-image');
  let openNotes = [];
  let noteOrigin;
  let gallery = [];
  let imageIndex = 0;
  let strips = [];
  /* ---------- 灯箱 ---------- */

  const stage = lightbox.querySelector('.lightbox-stage');
  const large = stage.querySelector('img');
  const badge = lightbox.querySelector('.lb-zoom');
  let scale = 1;
  let fit = 1;
  let x = 0;
  let y = 0;
  let width = 0;
  let height = 0;
  let drag;
  let badgeTimer;

  function applyZoom() {
    large.style.transform = `translate(${x}px,${y}px) scale(${scale})`;
    badge.textContent = `${Math.round(scale * 100)}%`;
    badge.classList.add('show');
    clearTimeout(badgeTimer);
    badgeTimer = setTimeout(() => badge.classList.remove('show'), 900);
  }
  function resetZoom() {
    scale = fit;
    x = (stage.clientWidth - width * scale) / 2;
    y = (stage.clientHeight - height * scale) / 2;
    applyZoom();
  }
  function fitImage() {
    if (!lightbox.open || !large.naturalWidth) return;
    width = Math.min(large.naturalWidth, stage.clientWidth * 0.9, 1280);
    height = (width * large.naturalHeight) / large.naturalWidth;
    large.style.width = `${width}px`;
    fit = Math.min((stage.clientWidth * 0.92) / width, (stage.clientHeight * 0.86) / height, 2);
    resetZoom();
  }
  function zoomAt(cx, cy, factor) {
    if (!width) return;
    const nextScale = Math.min(8, Math.max(0.15, scale * factor));
    x = cx - ((cx - x) * nextScale) / scale;
    y = cy - ((cy - y) * nextScale) / scale;
    scale = nextScale;
    applyZoom();
  }
  large.addEventListener('load', fitImage);
  window.addEventListener('resize', fitImage);
  stage.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      zoomAt(event.clientX, event.clientY, Math.pow(1.0018, -event.deltaY));
    },
    { passive: false },
  );
  stage.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    if (event.target === stage) {
      lightbox.close();
      return;
    }
    drag = { id: event.pointerId, x: event.clientX - x, y: event.clientY - y };
    stage.classList.add('panning');
    stage.setPointerCapture(event.pointerId);
  });
  stage.addEventListener('pointermove', (event) => {
    if (drag?.id !== event.pointerId) return;
    x = event.clientX - drag.x;
    y = event.clientY - drag.y;
    applyZoom();
  });
  stage.addEventListener('lostpointercapture', () => {
    drag = undefined;
    stage.classList.remove('panning');
  });
  stage.addEventListener('dblclick', (event) => {
    if (scale > fit * 1.06) resetZoom();
    else zoomAt(event.clientX, event.clientY, Math.min(3, fit * 2.4) / scale);
  });
  byId('lb-in').onclick = () => zoomAt(stage.clientWidth / 2, stage.clientHeight / 2, 1.25);
  byId('lb-out').onclick = () => zoomAt(stage.clientWidth / 2, stage.clientHeight / 2, 0.8);
  byId('lb-reset').onclick = resetZoom;
  byId('lb-close').onclick = () => lightbox.close();

  function showImage() {
    const picture = gallery[imageIndex];
    large.src = picture.dataset.zoomSrc || picture.src;
    lightbox.classList.toggle('diagram-zoom', picture.dataset.zoomSrc !== undefined);
    large.alt = picture.alt;
    const counter = byId('image-count');
    previous.hidden = next.hidden = counter.hidden = gallery.length < 2;
    counter.textContent = `${imageIndex + 1} / ${gallery.length}`;
    fitImage();
  }
  function moveImage(step) {
    imageIndex = (imageIndex + step + gallery.length) % gallery.length;
    showImage();
  }
  function activate(target) {
    if (target.matches('img[src][role="button"]')) {
      const group = target.dataset.group;
      const scope = mediaScope(
        target,
        target.closest('.lm-player-group, #article, #notes, #note-pop, .article-title'),
      );
      gallery = group
        ? [...scope.querySelectorAll('img[src][role="button"]')].filter(
            (image) =>
              image.dataset.group === group &&
              mediaScope(image, scope) === scope &&
              !image.closest('[hidden]'),
          )
        : [target];
      imageIndex = gallery.indexOf(target);
      lightbox.showModal();
      showImage();
    }
  }

  /* ---------- 旁注浮卡与滚动同步 ---------- */

  function closeNoteCards(from) {
    openNotes.length = from;
    while (notePop.children.length > from) notePop.lastElementChild.remove();
    if (!from && notePop.matches(':popover-open')) notePop.hidePopover();
  }

  function showNoteCard(note, level) {
    closeNoteCards(level);
    const card = document.createElement('section');
    card.className = 'note-pop-card';
    card.dataset.level = level;
    const header = document.createElement('header');
    const number = note.querySelector('.sn-no').cloneNode(true);
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = '×';
    close.setAttribute('aria-label', `关闭旁注 ${number.textContent}`);
    close.onclick = () => closeNoteCards(level);
    header.append(number, close);
    const body = note.querySelector('.sn-body').cloneNode(true);
    for (const node of body.querySelectorAll('[id]')) node.removeAttribute('id');
    card.append(header, body);
    openNotes.push(note);
    notePop.append(card);
    if (!notePop.matches(':popover-open')) notePop.showPopover();

    const left = Math.max(12, Math.min(noteOrigin.left, innerWidth - notePop.offsetWidth - 12));
    const top = Math.max(12, Math.min(noteOrigin.bottom + 8, innerHeight - notePop.offsetHeight - 12));
    Object.assign(notePop.style, { left: `${left}px`, top: `${top}px` });
    notePop.scrollTop = notePop.scrollHeight;
  }

  notePop.addEventListener('click', (event) => {
    const link = event.target.closest('.lm-noteref a');
    const child = link?.hash.slice(1) && notes.querySelector('#' + CSS.escape(link.hash.slice(1)));
    if (!child?.matches('.post-note')) {
      activate(event.target);
      return;
    }
    event.preventDefault();
    const level = Number(link.closest('.note-pop-card').dataset.level) + 1;
    showNoteCard(child, level);
  });
  notePop.addEventListener('beforetoggle', (event) => {
    if (event.newState === 'closed') {
      openNotes = [];
      notePop.replaceChildren();
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && notePop.matches(':popover-open') && openNotes.length > 1) {
      event.preventDefault();
      closeNoteCards(openNotes.length - 1);
    }
  });

  previewScroll.addEventListener(
    'wheel',
    (event) => {
      if (
        !event.cancelable ||
        event.defaultPrevented ||
        event.ctrlKey ||
        event.shiftKey ||
        !event.deltaY ||
        Math.abs(event.deltaX) >= Math.abs(event.deltaY) ||
        notePop.contains(event.target)
      ) {
        return;
      }
      const direction = Math.sign(event.deltaY);
      for (let node = event.target; node && node !== previewScroll; node = node.parentElement) {
        if (!(node instanceof HTMLElement)) continue;
        if (wheelCards.get(node)?.(direction)) {
          event.preventDefault();
          return;
        }
        if (
          !node.matches('pre, .lm-cols, .table-scroll, .lm-math') ||
          !['auto', 'scroll'].includes(getComputedStyle(node).overflowX)
        ) {
          continue;
        }
        const limit = node.scrollWidth - node.clientWidth;
        if (limit < 1 || (direction > 0 ? node.scrollLeft >= limit - 1 : node.scrollLeft <= 0)) continue;
        const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? node.clientWidth : 1;
        node.scrollLeft += event.deltaY * unit;
        event.preventDefault();
        return;
      }
    },
    { passive: false },
  );

  previewScroll.addEventListener('click', (event) => {
    if (notePop.contains(event.target)) return;
    const link = event.target.closest('.lm-noteref a');
    const note = link?.hash.slice(1) && notes.querySelector('#' + CSS.escape(link.hash.slice(1)));
    if (!note?.matches('.post-note')) {
      const anchor = event.target.closest('a[href^="#"]');
      const target = anchor && byId(anchor.getAttribute('href').slice(1));
      if (
        target &&
        previewScroll.contains(target) &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.shiftKey &&
        !event.altKey
      ) {
        event.preventDefault();
        stopFollowing();
        const top =
          previewScroll.scrollTop +
          target.getBoundingClientRect().top -
          previewScroll.getBoundingClientRect().top -
          16;
        const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
        previewScroll.scrollTo({ top, behavior });
        try { history.pushState(null, '', anchor.hash); } catch { location.hash = anchor.hash; }
        return;
      }
      activate(event.target);
      return;
    }
    event.preventDefault();
    noteOrigin = link.getBoundingClientRect();
    showNoteCard(note, 0);
  });

  previewScroll.addEventListener('keydown', (event) => {
    if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('img[role="button"]')) {
      event.preventDefault();
      activate(event.target);
    }
  });

  previous.addEventListener('click', () => moveImage(-1));
  next.addEventListener('click', () => moveImage(1));
  lightbox.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft') moveImage(-1);
    if (event.key === 'ArrowRight') moveImage(1);
  });

  function updateRails() {
    const wide = getComputedStyle(previewScroll.querySelector('.reading')).display === 'grid';
    const details = toc.querySelector('details');
    if (details && details.dataset.wide !== String(wide)) {
      details.dataset.wide = String(wide);
      details.className = wide ? 'post-toc-rail' : 'post-toc-mobile';
      details.open = wide;
      const summary = details.querySelector('summary');
      summary.tabIndex = wide ? -1 : 0;
    }
    for (const layoutStrip of strips) layoutStrip();
    const rail = wide && previewScroll.dataset.ssr === '0';
    notes.classList.toggle('rail', rail);
    let bottom = 0;
    const origin = notes.getBoundingClientRect().top;
    for (const note of notes.querySelectorAll(':scope > .post-note-group')) {
      const ref = byId(anchorId(note.dataset.anchor.replace(/^note-/, 'noteref-')));
      if (!rail || !ref) {
        note.style.top = '';
        continue;
      }
      const top = Math.max(bottom, ref.getBoundingClientRect().top - origin - 4);
      note.style.top = top + 'px';
      bottom = top + note.offsetHeight + 10;
    }
    notes.style.minHeight = rail ? bottom + 'px' : '';
    markHeading();
  }

  function markHeading() {
    const links = [...toc.querySelectorAll('a')];
    let current = links[0];
    const edge = previewScroll.getBoundingClientRect().top + 48;
    for (const link of links) {
      const heading = byId(link.getAttribute('href').slice(1));
      if (heading && heading.getBoundingClientRect().top <= edge) current = link;
    }
    for (const link of links) link.classList.toggle('is-active', link === current);
  }

  const observer = new ResizeObserver(updateRails);
  observer.observe(article);
  observer.observe(previewScroll);
  previewScroll.addEventListener(
    'scroll',
    () => {
      if (notePop.matches(':popover-open')) notePop.hidePopover();
      markHeading();
    },
    { passive: true },
  );
  previewScroll.addEventListener('load', updateRails, true);

  return {
    updateRails,
    setStrips(layouts) {
      strips = layouts;
      updateRails();
    },
  };
}
