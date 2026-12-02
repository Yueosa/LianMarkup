import { enhanceCards } from './cards.js';
import { buildImageStrips } from './image-strips.ts';
import './style.css';
import './yukilog.css';
import exampleSource from '../examples/first-post.ly?raw';
import { enhance, fragment, loadParser } from './render.js';

const byId = (id) => document.getElementById(id);
const source = byId('source');
const draftKey = 'lianmarkup-editor:draft';
const draftWarning = byId('draft-warning');
const autosave = byId('autosave');
const saveState = byId('save-state');
const preferenceKey = draftKey + ':autosave';
let enabled = true;
let typingTimer;
let saveTimer;
const deleteDraft = byId('delete-draft');
try {
  enabled = localStorage.getItem(preferenceKey) !== 'off';
  const draft = localStorage.getItem(draftKey);
  if (draft !== null) source.value = draft;
  saveState.textContent = draft !== null ? '已保存' : '未保存';
} catch {
  draftWarning.hidden = false;
}
autosave.setAttribute('aria-pressed', String(enabled));
function saveDraft() {
  clearTimeout(typingTimer);
  clearTimeout(saveTimer);
  saveTimer = undefined;
  saveState.textContent = '未保存';
  try {
    localStorage.setItem(draftKey, source.value);
    saveState.textContent = '已保存';
    draftWarning.hidden = true;
  } catch {
    draftWarning.hidden = false;
  }
}

autosave.onclick = () => {
  enabled = !enabled;
  autosave.setAttribute('aria-pressed', String(enabled));
  try {
    localStorage.setItem(preferenceKey, enabled ? 'on' : 'off');
  } catch {
    draftWarning.hidden = false;
  }
  if (enabled) saveDraft();
  else clearTimeout(saveTimer);
  if (!enabled) saveTimer = undefined;
};
function resetDelete() {
  deleteDraft.classList.remove('confirm-delete');
  deleteDraft.textContent = '删除草稿';
}
deleteDraft.addEventListener('blur', resetDelete);
deleteDraft.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') resetDelete();
});
deleteDraft.onclick = () => {
  if (!deleteDraft.classList.contains('confirm-delete')) {
    deleteDraft.focus();
    deleteDraft.classList.add('confirm-delete');
    deleteDraft.textContent = '确定删除';
    return;
  }
  resetDelete();
  try {
    localStorage.removeItem(draftKey);
    clearTimeout(typingTimer);
    clearTimeout(saveTimer);
    saveTimer = undefined;
    source.value = '';
    clearTimeout(timer);
    if (!showExamples) render();
    draftWarning.hidden = true;
    saveState.textContent = '未保存';
    source.focus();
  } catch {
    draftWarning.hidden = false;
    saveState.textContent = '未保存';
  }
};

const workspace = byId('workspace');
const article = byId('article');
const notes = byId('notes');
const toc = byId('toc');
const notePop = byId('note-pop');
const status = byId('status');
const exampleButtons = [byId('examples'), byId('examples-mobile')];
const previewScroll = byId('preview-scroll');
const lightbox = byId('lightbox');
const previous = byId('previous-image');
const next = byId('next-image');
let parse;
let timer;
let mode = 'edit';
let showExamples = false;
let exampleDocument;
let lastSource;
let cardEffects;
let gallery = [];
let imageIndex = 0;

function setMode(view) {
  mode = view;
  workspace.dataset.view = showExamples ? 'examples' : mode;
  byId('edit').setAttribute('aria-pressed', String(!showExamples && mode === 'edit'));
  byId('preview').setAttribute('aria-pressed', String(!showExamples && mode === 'preview'));
  for (const button of exampleButtons) {
    button.setAttribute('aria-pressed', String(showExamples));
  }
  byId('preview-label').textContent = showExamples ? '语法示例' : '实时预览';
}

function render() {
  if (!parse) return;
  try {
    const doc = showExamples ? (exampleDocument ??= parse(exampleSource)) : parse(source.value);
    if (!showExamples) lastSource = source.value;
    cardEffects?.abort();
    cardEffects = new AbortController();
    article.replaceChildren(fragment(doc.html));
    notePop.hidePopover();
    toc.parentElement.querySelector(':scope > .article-title')?.remove();
    const title = article.querySelector(':scope > h1:first-child');
    if (title) {
      title.classList.add('article-title');
      toc.before(title);
    }
    let headingNumber = 0;
    for (const heading of article.querySelectorAll('h2[id]')) {
      const number = document.createElement('span');
      number.className = 'h-no';
      number.textContent = String(++headingNumber).padStart(2, '0');
      heading.prepend(number);
    }
    toc.replaceChildren();
    const links = tocList(doc.toc);
    toc.hidden = links.childElementCount < 2;
    if (!toc.hidden) {
      const details = document.createElement('details');
      details.className = 'post-toc-mobile';
      const summary = document.createElement('summary');
      summary.textContent = `目录 · ${links.childElementCount} 节`;
      details.append(summary, links);
      toc.append(details);
    }
    notes.replaceChildren();
    if (doc.notes.length) {
      const kicker = document.createElement('p');
      kicker.className = 'rail-kicker post-notes-kicker';
      kicker.textContent = 'Notes · 旁注';
      notes.append(kicker);
      for (const note of doc.notes) {
        const item = document.createElement('div');
        item.className = 'post-note';
        item.id = anchorId(note.anchor);
        const number = document.createElement('span');
        number.className = 'sn-no post-note-index';
        number.textContent = String(note.index).padStart(2, '0');
        const body = document.createElement('span');
        body.className = 'sn-body';
        body.append(fragment(note.html));
        item.append(number, body);
        notes.append(item);
      }
    }
    notes.hidden = !doc.notes.length;
    for (const root of [article, notes, ...(title ? [title] : [])]) {
      for (const link of root.querySelectorAll('a[href^="#"]')) {
        const id = link.getAttribute('href').slice(1);
        if (!link.classList.contains('note-back')) link.href = '#' + anchorId(id);
      }
      for (const spoiler of root.querySelectorAll('.lm-spoiler')) {
        spoiler.tabIndex = 0;
        spoiler.role = 'button';
        spoiler.setAttribute('aria-pressed', 'false');
      }
      for (const image of root.querySelectorAll('img[src]')) {
        image.tabIndex = 0;
        image.role = 'button';
        image.setAttribute('aria-label', '查看图片 ' + image.alt);
      }
      enhance(root);
    }
    const stripRoots = [article, ...article.querySelectorAll('.lm-card'), notes];
    strips = stripRoots.flatMap(buildImageStrips);
    enhanceCards(article, cardEffects.signal);
    updateRails();
    status.hidden = true;
  } catch (error) {
    console.error(error);
    status.textContent = '解析失败，请刷新页面重试。';
    status.hidden = false;
  }
}

function anchorId(id) {
  // DOMPurify isolates named properties with this prefix.
  return 'user-content-' + id;
}

function anchorLink(id, label) {
  const link = document.createElement('a');
  link.href = '#' + anchorId(id);
  link.textContent = label;
  return link;
}

function tocList(items) {
  const list = document.createElement('div');
  list.className = 'toc-mobile-list';
  let index = 0;
  function visit(item) {
    if (item.level === 2 || item.level === 3) {
      const link = anchorLink(item.id, '');
      link.className = 'post-toc-item level-' + item.level;
      if (item.level === 2) {
        const number = document.createElement('span');
        number.className = 'no';
        number.textContent = String(++index).padStart(2, '0');
        link.append(number);
      }
      const label = document.createElement('span');
      label.textContent = item.text;
      link.append(label);
      list.append(link);
    }
    item.children.forEach(visit);
  }
  items.forEach(visit);
  return list;
}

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
  width = Math.min(large.naturalWidth, stage.clientWidth * .9, 1280);
  height = width * large.naturalHeight / large.naturalWidth;
  large.style.width = `${width}px`;
  fit = Math.min(stage.clientWidth * .92 / width, stage.clientHeight * .86 / height, 2);
  resetZoom();
}
function zoomAt(cx, cy, factor) {
  if (!width) return;
  const nextScale = Math.min(8, Math.max(.15, scale * factor));
  x = cx - (cx - x) * nextScale / scale;
  y = cy - (cy - y) * nextScale / scale;
  scale = nextScale;
  applyZoom();
}
large.addEventListener('load', fitImage);
window.addEventListener('resize', fitImage);
stage.addEventListener('wheel', event => {
  event.preventDefault();
  zoomAt(event.clientX, event.clientY, Math.pow(1.0018, -event.deltaY));
}, { passive:false });
stage.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0) return;
  if (event.target === stage) {
    lightbox.close();
    return;
  }
  drag = { id:event.pointerId, x:event.clientX - x, y:event.clientY - y };
  stage.classList.add('panning');
  stage.setPointerCapture(event.pointerId);
});
stage.addEventListener('pointermove', event => {
  if (drag?.id !== event.pointerId) return;
  x = event.clientX - drag.x;
  y = event.clientY - drag.y;
  applyZoom();
});
stage.addEventListener('lostpointercapture', () => {
  drag = undefined;
  stage.classList.remove('panning');
});
stage.addEventListener('dblclick', event => {
  if (scale > fit * 1.06) resetZoom();
  else zoomAt(event.clientX, event.clientY, Math.min(3, fit * 2.4) / scale);
});
byId('lb-in').onclick = () => zoomAt(stage.clientWidth / 2, stage.clientHeight / 2, 1.25);
byId('lb-out').onclick = () => zoomAt(stage.clientWidth / 2, stage.clientHeight / 2, .8);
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
  const spoiler = target.closest('.lm-spoiler');
  if (spoiler && !target.closest('a, img')) {
    spoiler.setAttribute('aria-pressed', String(spoiler.getAttribute('aria-pressed') !== 'true'));
  }
  if (target.matches('img[src][role="button"]')) {
    const group = target.dataset.group;
    const scope = target.closest('.lm-card, #article, #notes');
    gallery = group ? [...scope.querySelectorAll('img[src][role="button"]')]
      .filter(image => image.dataset.group === group &&
        image.closest('.lm-card, #article, #notes') === scope) : [target];
    imageIndex = gallery.indexOf(target);
    lightbox.showModal();
    showImage();
  }
}

previewScroll.addEventListener('click', event => {
  const link = event.target.closest('.lm-noteref a');
  const note = link && byId(link.hash.slice(1));
  if (!note) {
    activate(event.target);
    return;
  }
  event.preventDefault();
  notePop.replaceChildren(...[...note.childNodes].map(node => node.cloneNode(true)));
  notePop.showPopover();
  const rect = link.getBoundingClientRect();
  const left = Math.max(12, Math.min(rect.left, innerWidth - notePop.offsetWidth - 12));
  const below = rect.bottom + 8;
  const top = below + notePop.offsetHeight <= innerHeight - 12
    ? below : Math.max(12, rect.top - notePop.offsetHeight - 8);
  Object.assign(notePop.style, { left: `${left}px`, top: `${top}px` });
});
previewScroll.addEventListener('keydown', (event) => {
  if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('[role="button"]')) {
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
source.addEventListener('input', () => {
  clearTimeout(typingTimer);
  clearTimeout(saveTimer);
  saveState.textContent = '正在输入';
  typingTimer = setTimeout(() => { saveState.textContent = '未保存'; }, 200);
  if (enabled) saveTimer = setTimeout(saveDraft, 500);
  clearTimeout(timer);
  if (!showExamples) timer = setTimeout(render, 140);
});
window.addEventListener('pagehide', () => {
  if (enabled && saveTimer !== undefined) saveDraft();
});
const positions = [0, 0];
let transition;
let pendingChange;
function animateChange(change) {
  transition?.skipTransition();
  pendingChange?.();
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    change();
    return;
  }
  let applied = false;
  const apply = () => {
    if (applied) return;
    applied = true;
    pendingChange = undefined;
    change();
  };
  pendingChange = apply;
  transition = document.startViewTransition(apply);
}
function switchView(view, examples) {
  stopFollowing();
  clearTimeout(timer);
  if (previewScroll.clientHeight) positions[Number(showExamples)] = previewScroll.scrollTop;
  const changed = examples !== showExamples;
  showExamples = examples;
  setMode(view);
  if (changed || (!examples && lastSource !== source.value)) render();
  previewScroll.scrollTop = positions[Number(examples)];
}
for (const view of ['edit', 'preview'])
  byId(view).onclick = () => animateChange(() => switchView(view, false));
for (const button of exampleButtons)
  button.onclick = () => animateChange(() => switchView(mode, !showExamples));
byId('theme').onchange = event => {
  previewScroll.dataset.ssr = event.target.value;
  updateRails();
};
const lock = byId('lock');
let followFrame = 0;
function stopFollowing() {
  cancelAnimationFrame(followFrame);
  followFrame = 0;
}
function follow() {
  stopFollowing();
  if (showExamples || document.body.classList.contains('single') ||
      lock.getAttribute('aria-pressed') !== 'true' ||
      !source.clientHeight || !previewScroll.clientHeight) return;
  const fraction = source.scrollTop / Math.max(1, source.scrollHeight - source.clientHeight);
  const target = fraction * (previewScroll.scrollHeight - previewScroll.clientHeight);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    previewScroll.scrollTop = target;
    return;
  }
  let previous = performance.now();
  let position = previewScroll.scrollTop;
  function step(now) {
    const weight = 1 - Math.exp(-(now - previous) / 85);
    previous = now;
    position += (target - position) * weight;
    if (Math.abs(target - position) < 0.75) {
      previewScroll.scrollTop = target;
      followFrame = 0;
      return;
    }
    previewScroll.scrollTop = position;
    followFrame = requestAnimationFrame(step);
  }
  followFrame = requestAnimationFrame(step);
}
lock.onclick = () => {
  lock.setAttribute('aria-pressed', String(lock.getAttribute('aria-pressed') !== 'true'));
  follow();
};
source.addEventListener('scroll', follow);
function layout(single) {
  stopFollowing();
  document.body.classList.toggle('single', single);
  byId('layout').textContent = single ? '切换到双栏' : '切换到单栏';
}
const narrow = matchMedia('(max-width:760px)');
layout(narrow.matches);
narrow.onchange = () => layout(narrow.matches);
byId('layout').onclick = () => animateChange(() => layout(!document.body.classList.contains('single')));
const divider = byId('divider');
let ratio = 30;
function resize(value) {
  ratio = Math.max(15, Math.min(85, value));
  workspace.style.setProperty('--split', ratio + '%');
  divider.setAttribute('aria-valuenow', Math.round(ratio));
}
resize(ratio);
divider.onpointerdown = event => divider.setPointerCapture(event.pointerId);
divider.onpointermove = event => {
  if (divider.hasPointerCapture(event.pointerId))
    resize(100 * (event.clientX-workspace.getBoundingClientRect().left)/workspace.clientWidth);
};
divider.onkeydown = event => {
  if (['ArrowLeft','ArrowRight'].includes(event.key)) {
    event.preventDefault();
    resize(ratio + (event.key === 'ArrowLeft' ? -5 : 5));
  }
};
let strips = [];
function updateRails() {
  const wide = getComputedStyle(document.querySelector('.reading')).display === 'grid';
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
  for (const note of notes.querySelectorAll(':scope > .post-note')) {
    const ref = byId(note.id.replace('user-content-note-', 'user-content-noteref-'));
    if (!rail || !ref) { note.style.top = ''; continue; }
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
previewScroll.addEventListener('scroll', () => {
  notePop.hidePopover();
  markHeading();
}, { passive: true });
previewScroll.addEventListener('load', updateRails, true);
loadParser().then((parser) => {
  parse = parser;
  render();
}).catch((error) => {
  console.error(error);
  status.textContent = '解析器加载失败，请刷新页面重试。';
});
