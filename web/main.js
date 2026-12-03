import { mountLianMarkupEditor } from './packages/editor/index.js';
import { parseDocument as parseYaml } from 'yaml';
import { enhanceCards, wheelCards } from './cards.js';
import { buildImageStrips } from './image-strips.ts';
import './style.css';
import './yukilog.css';
import exampleSource from '../examples/first-post.ly?raw';
import { enhance, fragment, frameStandaloneMedia, loadParser, mediaScope } from './render.js';

const byId = (id) => document.getElementById(id);
const colorSchemeButton = byId('color-scheme');
const root = document.documentElement;
const darkTheme = () => root.dataset.colorScheme === 'dark';
colorSchemeButton.setAttribute('aria-pressed', String(darkTheme()));
colorSchemeButton.addEventListener('click', () => {
  const next = darkTheme() ? 'light' : 'dark';
  root.dataset.colorScheme = next;
  colorSchemeButton.setAttribute('aria-pressed', String(next === 'dark'));
  try {
    localStorage.setItem('lianmarkup-editor:color-scheme', next);
  } catch {
    // The active theme still works when storage is unavailable.
  }
});

const sourceSeed = byId('source');
const sourceHost = document.createElement('div');
sourceHost.id = 'source-editor';
sourceSeed.replaceWith(sourceHost);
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
  if (draft !== null) sourceSeed.value = draft;
  saveState.textContent = draft !== null ? '已保存' : '未保存';
} catch {
  draftWarning.hidden = false;
}
const source = mountLianMarkupEditor(sourceHost, { value: sourceSeed.value, onChange: onSourceInput });
const sourceScroll = source.scrollDOM;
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
let openNotes = [];
let noteOrigin;
const noteElements = new Map();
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

function frontMatterTitle(source) {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  if (lines[0] !== '---') return '';
  const end = lines.findIndex((line, index) => index > 0 && line.trimEnd() === '---');
  if (end < 0) return '';
  const metadata = parseYaml(lines.slice(1, end).join('\n'));
  if (metadata.errors.length) return '';
  const title = metadata.get('title');
  return typeof title === 'string' ? title.trim() : '';
}

function render() {
  if (!parse) return;
  try {
    const manuscript = showExamples ? exampleSource : source.value;
    const doc = showExamples ? (exampleDocument ??= parse(manuscript)) : parse(manuscript);
    if (!showExamples) lastSource = source.value;
    cardEffects?.abort();
    cardEffects = new AbortController();
    article.replaceChildren(fragment(doc.html));
    notePop.hidePopover();
    toc.parentElement.querySelector(':scope > .article-title')?.remove();
    const firstHeading = article.querySelector(':scope > h1:first-child');
    const metadataTitle = frontMatterTitle(manuscript);
    let title = firstHeading;
    if (metadataTitle && firstHeading?.textContent.trim() !== metadataTitle) {
      title = document.createElement('h1');
      title.textContent = metadataTitle;
    }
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
    noteElements.clear();
    if (doc.notes.length) {
      const kicker = document.createElement('p');
      kicker.className = 'rail-kicker post-notes-kicker';
      kicker.textContent = 'Notes · 旁注';
      notes.append(kicker);
      const children = new Map();
      for (const note of doc.notes) {
        const separator = note.anchor.lastIndexOf('.');
        const parent = separator < 0 ? '' : note.anchor.slice(0, separator);
        if (!children.has(parent)) children.set(parent, []);
        children.get(parent).push(note);
      }
      for (const root of children.get('') ?? []) {
        const group = document.createElement('div');
        group.className = 'post-note-group';
        group.dataset.anchor = root.anchor;
        const pending = [{ note: root, depth: 0 }];
        while (pending.length) {
          const { note, depth } = pending.pop();
          const item = document.createElement('div');
          item.className = 'post-note';
          item.id = anchorId(note.anchor);
          item.style.setProperty('--note-depth', Math.min(depth, 3));
          const number = document.createElement('span');
          number.className = 'sn-no post-note-index';
          const label = note.anchor.slice('note-'.length);
          number.textContent = depth ? label : label.padStart(2, '0');
          const body = document.createElement('span');
          body.className = 'sn-body';
          body.append(fragment(note.html));
          item.append(number, body);
          noteElements.set(item.id, item);
          group.append(item);
          for (const child of [...(children.get(note.anchor) ?? [])].reverse()) {
            pending.push({ note: child, depth: depth + 1 });
          }
        }
        notes.append(group);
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
    const stripRoots = [article, ...article.querySelectorAll('.lm-card, .lm-col'), notes];
    strips = stripRoots.flatMap(buildImageStrips);
    for (const root of [article, notes, ...(title ? [title] : [])]) frameStandaloneMedia(root);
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
    const revealed = spoiler.getAttribute('aria-pressed') !== 'true';
    spoiler.setAttribute('aria-pressed', String(revealed));
    spoiler.classList.toggle('revealed', revealed);
  }
  if (target.matches('img[src][role="button"]')) {
    const group = target.dataset.group;
    const scope = mediaScope(target, target.closest('.lm-player-group, #article, #notes, #note-pop, .article-title'));
    gallery = group ? [...scope.querySelectorAll('img[src][role="button"]')]
      .filter(image => image.dataset.group === group &&
        mediaScope(image, scope) === scope && !image.closest('[hidden]')) : [target];
    imageIndex = gallery.indexOf(target);
    lightbox.showModal();
    showImage();
  }
}

function closeNoteCards(from) {
  openNotes.length = from;
  while (notePop.children.length > from) notePop.lastElementChild.remove();
  if (!from) notePop.hidePopover();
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

notePop.addEventListener('click', event => {
  const link = event.target.closest('.lm-noteref a');
  const child = link && noteElements.get(link.hash.slice(1));
  if (!child) {
    activate(event.target);
    return;
  }
  event.preventDefault();
  const level = Number(link.closest('.note-pop-card').dataset.level) + 1;
  showNoteCard(child, level);
});
notePop.addEventListener('beforetoggle', event => {
  if (event.newState === 'closed') {
    openNotes = [];
    notePop.replaceChildren();
  }
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && notePop.matches(':popover-open') && openNotes.length > 1) {
    event.preventDefault();
    closeNoteCards(openNotes.length - 1);
  }
});

previewScroll.addEventListener('wheel', event => {
  if (!event.cancelable || event.defaultPrevented || event.ctrlKey || event.shiftKey ||
      !event.deltaY || Math.abs(event.deltaX) >= Math.abs(event.deltaY) ||
      notePop.contains(event.target)) return;
  const direction = Math.sign(event.deltaY);
  for (let node = event.target; node && node !== previewScroll; node = node.parentElement) {
    if (!(node instanceof HTMLElement)) continue;
    if (wheelCards.get(node)?.(direction)) {
      event.preventDefault();
      return;
    }
    if (!node.matches('pre, .lm-cols, .table-scroll, .lm-math') ||
        !['auto', 'scroll'].includes(getComputedStyle(node).overflowX)) continue;
    const limit = node.scrollWidth - node.clientWidth;
    if (limit < 1 || (direction > 0 ? node.scrollLeft >= limit - 1 : node.scrollLeft <= 0)) continue;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? node.clientWidth : 1;
    node.scrollLeft += event.deltaY * unit;
    event.preventDefault();
    return;
  }
}, { passive: false });

previewScroll.addEventListener('click', event => {
  if (notePop.contains(event.target)) return;
  const link = event.target.closest('.lm-noteref a');
  const note = link && noteElements.get(link.hash.slice(1));
  if (!note) {
    const anchor = event.target.closest('a[href^="#"]');
    const target = anchor && byId(anchor.getAttribute('href').slice(1));
    if (target && previewScroll.contains(target) && !event.ctrlKey && !event.metaKey &&
        !event.shiftKey && !event.altKey) {
      event.preventDefault();
      stopFollowing();
      const top = previewScroll.scrollTop + target.getBoundingClientRect().top -
        previewScroll.getBoundingClientRect().top - 16;
      const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
      previewScroll.scrollTo({ top, behavior });
      history.pushState(null, '', anchor.hash);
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
function onSourceInput() {
  clearTimeout(typingTimer);
  clearTimeout(saveTimer);
  saveState.textContent = '正在输入';
  typingTimer = setTimeout(() => { saveState.textContent = '未保存'; }, 200);
  if (enabled) saveTimer = setTimeout(saveDraft, 500);
  clearTimeout(timer);
  if (!showExamples) timer = setTimeout(render, 140);
}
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
let followTarget = 0;
let previousFollowTime = 0;
let followPosition = 0;

function stopFollowing() {
  cancelAnimationFrame(followFrame);
  followFrame = 0;
}

function follow() {
  if (showExamples || document.body.classList.contains('single') ||
      lock.getAttribute('aria-pressed') !== 'true' ||
      !sourceScroll.clientHeight || !previewScroll.clientHeight) {
    stopFollowing();
    return;
  }
  const sourceRange = Math.max(1, sourceScroll.scrollHeight - sourceScroll.clientHeight);
  const fraction = Math.min(1, Math.max(0, sourceScroll.scrollTop / sourceRange));
  followTarget = fraction * Math.max(0, previewScroll.scrollHeight - previewScroll.clientHeight);
  if (followFrame) return;
  previousFollowTime = performance.now();
  followPosition = previewScroll.scrollTop;
  followFrame = requestAnimationFrame(stepFollow);
}

function stepFollow(now) {
  const range = Math.max(0, previewScroll.scrollHeight - previewScroll.clientHeight);
  const target = Math.min(followTarget, range);
  const current = previewScroll.scrollTop;
  const weight = 1 - Math.exp(-(now - previousFollowTime) / 85);
  previousFollowTime = now;
  if (Math.abs(followPosition - current) > 1) followPosition = current;
  followPosition += (target - followPosition) * weight;
  const done = matchMedia('(prefers-reduced-motion: reduce)').matches ||
    Math.abs(target - followPosition) < .75;
  previewScroll.scrollTo({ top: done ? target : followPosition, behavior: 'instant' });
  followFrame = done ? 0 : requestAnimationFrame(stepFollow);
}

lock.onclick = () => {
  const enabled = lock.getAttribute('aria-pressed') !== 'true';
  lock.setAttribute('aria-pressed', String(enabled));
  stopFollowing();
  if (enabled) follow();
};
sourceScroll.addEventListener('scroll', follow);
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
  for (const note of notes.querySelectorAll(':scope > .post-note-group')) {
    const ref = byId(anchorId(note.dataset.anchor.replace(/^note-/, 'noteref-')));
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
