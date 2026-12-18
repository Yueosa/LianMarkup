import { populateArticle } from './article.js';
import { prepareExport } from './render.js';
import { setCodeDisplay } from './shared/prose-enhance.js';

async function fetchAsset(path) {
  const response = await fetch(path, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`Export asset: ${path} (HTTP ${response.status})`);
  return response;
}

async function assetText(path) {
  return (await fetchAsset(path)).text();
}

function dataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function katexCss() {
  const css = await assetText('./vendor/katex/katex.min.css');
  // The distribution ships WOFF2 fonts only.
  const fonts = [...new Set(css.match(/fonts\/[^)]+\.woff2/g))];
  const embedded = await Promise.all(fonts.map(async (font) => {
    const blob = await (await fetchAsset('./vendor/katex/' + font)).blob();
    return [font, await dataUrl(blob.slice(0, blob.size, 'font/woff2'))];
  }));
  let result = css.replace(/,url\(fonts\/[^)]+\.(?:woff|ttf)\) format\("[^"]+"\)/g, '');
  for (const [font, url] of embedded) result = result.replaceAll(font, url);
  return result;
}

async function embedMedia(root) {
  const cache = new Map();
  let externalMedia = false;
  await Promise.all([...root.querySelectorAll('img[src], video[src], audio[src]')].map(async (media) => {
    const src = media.getAttribute('src');
    if (!src || src.startsWith('data:')) return;
    let url;
    try { url = new URL(src, document.baseURI).href; } catch { return; }
    if (!cache.has(url)) {
      cache.set(url, fetchAsset(url)
        .then((response) => response.blob())
        .then(dataUrl)
        .catch(() => {
          externalMedia = true;
          return url;
        }));
    }
    media.setAttribute('src', await cache.get(url));
  }));
  for (const link of root.querySelectorAll('a[href]')) {
    const href = link.getAttribute('href');
    if (href && !href.startsWith('#')) {
      try { link.href = new URL(href, document.baseURI).href; } catch {}
    }
  }
  return externalMedia;
}

function download(html, title) {
  const filename = title.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim().slice(0, 120) || 'LianMarkup';
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename + '.html';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const readerStartup = `
const previewScroll = document.getElementById('preview-scroll');
const article = document.getElementById('article');
const toc = document.getElementById('toc');
const notes = document.getElementById('notes');
const notePop = document.getElementById('note-pop');
const lightbox = document.getElementById('lightbox');
const reader = mountReader({ previewScroll, article, toc, notes, notePop, lightbox, mediaScope, wheelCards });
const title = previewScroll.querySelector('.article-title');
const scopes = [article, notes, ...(title ? [title] : [])];
const enhanced = await Promise.all(scopes.map((scope) => enhanceProse(scope, { bindWheel: false })));
reader.setStrips(enhanced.flatMap((result) => result.stripLayouts));
`;

export async function exportHtml(manuscript, parse, codeDisplay = {}) {
  const [proseCss, styleCss, proseScript, readerScript] = await Promise.all([
    assetText('./shared/prose.css'),
    assetText('./style.css'),
    assetText('./shared/prose-enhance.js'),
    assetText('./reader.js'),
  ]);
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-100000px;top:0;width:1200px;pointer-events:none';
  host.setAttribute('aria-hidden', 'true');
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = proseCss + '\n' + styleCss;
  const preview = document.createElement('div');
  preview.id = 'preview-scroll';
  preview.className = 'preview-scroll article-page';
  preview.dataset.ssr = '0';
  setCodeDisplay(preview, codeDisplay);
  preview.innerHTML = '<div class="reading"><nav id="toc" aria-label="文档目录" hidden></nav><article class="prose lm-prose" id="article"></article><section class="post-notes" id="notes" aria-label="旁注" hidden></section></div><div id="note-pop" popover="auto" role="note" aria-label="旁注"></div>';
  shadow.append(style, preview);
  document.body.append(host);
  try {
    const article = preview.querySelector('#article');
    const toc = preview.querySelector('#toc');
    const notes = preview.querySelector('#notes');
    const scopes = populateArticle({ article, toc, notes }, parse(manuscript), manuscript);
    const title = preview.querySelector('.article-title')?.textContent.trim() || 'LianMarkup';
    // Source coordinates are for the editor's scroll sync only.
    for (const element of preview.querySelectorAll('[data-lm-source-start]')) {
      element.removeAttribute('data-lm-source-start');
      element.removeAttribute('data-lm-source-end');
    }
    const hasMath = Boolean(preview.querySelector('.lm-math'));
    // Render diagrams sequentially; Mermaid uses shared browser state.
    for (const scope of scopes) await prepareExport(scope);
    const [mathCss, externalMedia] = await Promise.all([
      hasMath ? katexCss() : '',
      embedMedia(preview),
    ]);
    const output = document.implementation.createHTMLDocument(title);
    output.documentElement.lang = 'zh-CN';
    const charset = output.createElement('meta');
    charset.setAttribute('charset', 'UTF-8');
    const viewport = output.createElement('meta');
    viewport.name = 'viewport';
    viewport.content = 'width=device-width, initial-scale=1';
    output.head.prepend(charset, viewport);
    const css = output.createElement('style');
    css.textContent = [proseCss, styleCss, mathCss, 'body { height:100dvh; } #preview-scroll { min-height:0; }'].join('\n');
    output.head.append(css);
    output.body.append(output.importNode(preview, true));
    output.body.append(output.importNode(document.getElementById('lightbox'), true));
    const lightbox = output.getElementById('lightbox');
    lightbox.removeAttribute('open');
    lightbox.classList.remove('diagram-zoom');
    lightbox.querySelector('.lightbox-stage').classList.remove('panning');
    lightbox.querySelector('.lb-zoom').classList.remove('show');
    lightbox.querySelector('img').removeAttribute('src');
    lightbox.querySelector('img').removeAttribute('style');
    lightbox.querySelector('img').alt = '';
    const script = output.createElement('script');
    script.type = 'module';
    script.textContent = [proseScript, readerScript, readerStartup].join('\n').replace(/<\/script/gi, '<\\/script');
    output.body.append(script);
    download('<!doctype html>\n' + output.documentElement.outerHTML, title);
    return { externalMedia };
  } finally {
    host.remove();
  }
}
