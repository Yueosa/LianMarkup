import { populateArticle } from './article.js';
import { mountReader } from './reader.js';
import { exportHtml } from './export.js';
import { mountLianMarkupEditor } from './shared/editor.js';
import { wheelCards } from './shared/prose-enhance.js';
import { enhance, loadParser, mediaScope } from './render.js';

const byId = (id) => document.getElementById(id);
const colorSchemeButton = byId('color-scheme');
const rootEl = document.documentElement;
const darkTheme = () => rootEl.dataset.colorScheme === 'dark';
colorSchemeButton.setAttribute('aria-pressed', String(darkTheme()));
colorSchemeButton.addEventListener('click', () => {
  const next = darkTheme() ? 'light' : 'dark';
  rootEl.dataset.colorScheme = next;
  colorSchemeButton.setAttribute('aria-pressed', String(next === 'dark'));
  try {
    localStorage.setItem('lianmarkup-editor:color-scheme', next);
  } catch {}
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
  else {
    clearTimeout(saveTimer);
    saveTimer = undefined;
  }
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
    if (!showExamples) void render();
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

let parse;
let timer;
let mode = 'edit';
let showExamples = false;
let exampleSource = '';
let exampleDocument;
let lastSource;
let cardEffects;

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

async function render() {
  if (!parse) return;
  try {
    const manuscript = showExamples ? exampleSource : source.value;
    const doc = showExamples ? (exampleDocument ??= parse(manuscript)) : parse(manuscript);
    if (!showExamples) lastSource = source.value;
    cardEffects?.abort();
    cardEffects = new AbortController();
    if (notePop.matches(':popover-open')) notePop.hidePopover();
    const scopes = populateArticle({ article, toc, notes }, doc, manuscript);
    const enhanced = await Promise.all(scopes.map((scope) => enhance(scope, cardEffects.signal)));
    reader.setStrips(enhanced.flatMap((res) => res.stripLayouts ?? []));
    status.hidden = true;
  } catch (error) {
    console.error(error);
    status.textContent = '解析失败，请刷新页面重试。';
    status.hidden = false;
  }
}

function onSourceInput() {
  clearTimeout(typingTimer);
  clearTimeout(saveTimer);
  saveState.textContent = '正在输入';
  typingTimer = setTimeout(() => {
    saveState.textContent = '未保存';
  }, 200);
  if (enabled) saveTimer = setTimeout(saveDraft, 500);
  clearTimeout(timer);
  if (!showExamples) timer = setTimeout(() => void render(), 140);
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
  if (changed || (!examples && lastSource !== source.value)) void render();
  previewScroll.scrollTop = positions[Number(examples)];
}

for (const view of ['edit', 'preview']) {
  byId(view).onclick = () => animateChange(() => switchView(view, false));
}
for (const button of exampleButtons) {
  button.onclick = () => animateChange(() => switchView(mode, !showExamples));
}
byId('theme').onchange = (event) => {
  previewScroll.dataset.ssr = event.target.value;
  reader.updateRails();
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
  if (
    showExamples ||
    document.body.classList.contains('single') ||
    lock.getAttribute('aria-pressed') !== 'true' ||
    !sourceScroll.clientHeight ||
    !previewScroll.clientHeight
  ) {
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
  const done =
    matchMedia('(prefers-reduced-motion: reduce)').matches || Math.abs(target - followPosition) < 0.75;
  previewScroll.scrollTo({ top: done ? target : followPosition, behavior: 'instant' });
  followFrame = done ? 0 : requestAnimationFrame(stepFollow);
}
lock.onclick = () => {
  const active = lock.getAttribute('aria-pressed') !== 'true';
  lock.setAttribute('aria-pressed', String(active));
  stopFollowing();
  if (active) follow();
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
divider.onpointerdown = (event) => divider.setPointerCapture(event.pointerId);
divider.onpointermove = (event) => {
  if (divider.hasPointerCapture(event.pointerId)) {
    resize((100 * (event.clientX - workspace.getBoundingClientRect().left)) / workspace.clientWidth);
  }
};
divider.onkeydown = (event) => {
  if (['ArrowLeft', 'ArrowRight'].includes(event.key)) {
    event.preventDefault();
    resize(ratio + (event.key === 'ArrowLeft' ? -5 : 5));
  }
};

const reader = mountReader({ previewScroll, article, toc, notes, notePop, lightbox, mediaScope, wheelCards, stopFollowing });

const exportButton = byId('export-html');
const exportStatus = byId('export-status');
let exporting = false;
exportButton.onclick = async () => {
  if (exporting || !parse) return;
  exporting = true;
  exportButton.disabled = true;
  exportButton.setAttribute('aria-busy', 'true');
  exportButton.textContent = '正在处理…';
  exportStatus.textContent = '正在生成 HTML…';
  const manuscript = source.value;
  try {
    await new Promise((resolve) => setTimeout(resolve, 0));
    const result = await exportHtml(manuscript, parse);
    exportStatus.textContent = result.externalMedia
      ? '已导出（部分媒体需联网）'
      : 'HTML 已导出';
  } catch (error) {
    console.error(error);
    exportStatus.textContent = '导出失败，请重试。';
  } finally {
    exporting = false;
    exportButton.disabled = false;
    exportButton.removeAttribute('aria-busy');
    exportButton.textContent = '导出 HTML';
  }
};

Promise.all([
  loadParser(),
  fetch('./first-post.ly')
    .then((res) => (res.ok ? res.text() : ''))
    .catch(() => ''),
])
  .then(([parser, sample]) => {
    parse = parser;
    exportButton.disabled = false;
    exampleSource = sample;
    void render();
  })
  .catch((error) => {
    console.error(error);
    status.textContent = '解析器加载失败，请刷新页面重试。';
  });
