import { CHEVRON_SVG } from './image-strips.ts';
import DOMPurify from 'dompurify';
import katex from 'katex';
import 'katex/dist/katex.min.css';

const wasmUrl = import.meta.env.BASE_URL + 'lianmarkup.wasm';
const encoder = new TextEncoder();
const decoder = new TextDecoder();
let diagramRenderer;
let diagramId = 0;
let highlightCode;

export async function loadParser() {
  const response = await fetch(wasmUrl);
  if (!response.ok) throw new Error(`WASM HTTP ${response.status}`);
  const { instance } = await WebAssembly.instantiate(await response.arrayBuffer());
  const { memory, prepare_input, render, highlight, output_len } = instance.exports;
  function call(operation, source) {
    const input = encoder.encode(source);
    const offset = prepare_input(input.length);
    new Uint8Array(memory.buffer, offset, input.length).set(input);
    const start = operation();
    return decoder.decode(new Uint8Array(memory.buffer, start, output_len()));
  }
  highlightCode = highlight && ((language, code) => call(highlight, JSON.stringify([language, code])));
  return source => JSON.parse(call(render, source));
}

export function fragment(html) {
  const clean = DOMPurify.sanitize(html, {
    RETURN_DOM_FRAGMENT: true,
    ALLOWED_TAGS: [
      'p', 'div', 'span', 'a', 'img', 'video', 'audio', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
      'sup', 'pre', 'code', 'strong', 'em', 'del', 'mark', 'ruby', 'rt',
      'details', 'summary', 'blockquote', 'ol', 'ul', 'li', 'input', 'hr',
      'table', 'thead', 'tbody', 'tr', 'th', 'td',
    ],
    ALLOWED_ATTR: ['href', 'src', 'alt', 'class', 'id', 'open', 'type', 'disabled',
      'checked', 'start', 'value', 'data-list-label', 'data-kind', 'data-width', 'data-group', 'data-autoplay', 'controls', 'preload', 'aria-label', 'style'],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    SANITIZE_NAMED_PROPS: true,
  });
  for (const node of clean.querySelectorAll('[style]')) {
    const declarations = node.getAttribute('style').split(';');
    node.removeAttribute('style');
    if (node.tagName !== 'SPAN') continue;
    for (const declaration of declarations) {
      const match = /^(--[a-z0-9-]+):([a-z0-9.#%+-]+)$/i.exec(declaration);
      if (match) node.style.setProperty(match[1], match[2]);
    }
  }
  return clean;
}

function alignOrderedLists(root) {
  for (const list of root.querySelectorAll('ol:not(.lm-numbered-list)')) {
    list.classList.add('lm-numbered-list');
    list.setAttribute('role', 'list');
    let number = list.start;
    for (const item of list.children) {
      if (item.tagName !== 'LI') continue;
      if (item.hasAttribute('value')) number = item.value;
      item.setAttribute('role', 'listitem');

      const label = document.createElement('span');
      label.className = 'lm-numbered-label';
      label.textContent = item.dataset.listLabel ?? `${number}.`;
      const body = document.createElement('div');
      body.className = 'lm-numbered-body';
      body.append(...item.childNodes);
      item.append(label, body);
      number += 1;
    }
  }
}

export function enhance(root) {
  alignOrderedLists(root);

  for (const grid of root.querySelectorAll('.lm-cols-grid')) {
    mergeEmptyCells(grid);
  }

  for (const column of root.querySelectorAll('.lm-col')) {
    const body = document.createElement('div');
    body.className = 'lm-col-body';
    const title = column.querySelector(':scope > .lm-col-title');
    for (const node of [...column.childNodes]) {
      if (node !== title) body.append(node);
    }
    column.append(body);
  }

  for (const table of root.querySelectorAll('table')) {
    wrap(table, 'table-scroll');
  }

  for (const paragraph of root.querySelectorAll('p:has(img)')) {
    if (!paragraph.textContent.trim()) paragraph.classList.add('image-paragraph');
  }

  for (const math of root.querySelectorAll('.lm-math')) {
    const displayMode = math.tagName === 'DIV';
    const delimiterLength = displayMode ? 2 : 1;
    const tex = math.textContent.slice(delimiterLength, -delimiterLength).trim();
    katex.render(tex, math, { displayMode, throwOnError: false, trust: false, maxExpand: 500, maxSize: 20 });
  }

  for (const pre of root.querySelectorAll('pre')) {
    const code = pre.querySelector(':scope > code');
    if (code) {
      const language = [...code.classList].find(name => name.startsWith('language-'))?.slice(9) || 'text';
      const text = code.textContent;
      if (text.endsWith('\n')) code.classList.add('keep-final-line');
      const header = document.createElement('div');
      header.className = 'codebox-head';
      const label = document.createElement('span');
      label.className = 'codebox-lang';
      label.textContent = language;
      header.append(label, copyButton(text, 'codebox-copy'));
      wrap(pre, 'codebox').prepend(header);
      if (language === 'diff') {
        pre.classList.add('lm-diff');
        code.replaceChildren();
        code.classList.remove('keep-final-line');
        const lines = text ? text.split('\n') : [];
        for (const line of lines) {
          const row = document.createElement('span');
          row.className = 'dl ' + ({ '+': 'dl-a', '-': 'dl-d' }[line[0]] ||
            (line.startsWith('@@') ? 'dl-h' : 'dl-c'));
          row.textContent = line;
          if (!line) row.append(document.createElement('br'));
          code.append(row);
        }
      } else if (language !== 'text') {
        const highlighted = highlightCode?.(language, text);
        if (highlighted) {
          const fragment = DOMPurify.sanitize(highlighted, {
            RETURN_DOM_FRAGMENT: true, ALLOWED_TAGS: ['pre', 'span'], ALLOWED_ATTR: ['style'],
          });
          const output = fragment.querySelector('pre');
          if (output?.textContent === text) code.replaceChildren(...output.childNodes);
        }
      }
    } else if (pre.classList.contains('lm-verbatim')) {
      const text = pre.textContent;
      if (text.endsWith('\n')) pre.classList.add('keep-final-line');
      wrap(pre, 'lm-verbatim-box').append(copyButton(text, 'copy-chip'));
    }
  }

  for (const image of root.querySelectorAll('img')) image.loading = 'lazy';
  enhancePlayerGroups(root);

  for (const diagram of root.querySelectorAll('pre.lm-mermaid')) {
    drawDiagram(diagram);
  }
}

function mergeEmptyCells(grid) {
  const rows = [...grid.querySelectorAll(':scope > .lm-cols-row')];
  const columns = rows[0]?.childElementCount ?? 0;
  if (!columns) return;
  grid.style.gridTemplateColumns = `repeat(${columns}, minmax(11rem, 1fr))`;
  const previous = [];
  for (const [row, line] of rows.entries()) {
    for (const [col, cell] of [...line.children].entries()) {
      const upper = previous[col];
      if (!cell.childElementCount && !cell.textContent.trim() && upper) {
        upper.style.gridRowEnd = String(row + 2);
        cell.remove();
        continue;
      }
      cell.style.gridRow = String(row + 1);
      cell.style.gridColumn = String(col + 1);
      cell.classList.toggle('grid-inner-top', row > 0);
      cell.classList.toggle('grid-inner-left', col > 0);
      previous[col] = cell;
    }
  }
}

export function mediaScope(media, root) {
  return media.closest('.lm-card, .lm-col') || root;
}

function frameMedia(media) {
  const frame = document.createElement('span');
  frame.className = 'lm-media-frame';
  media.before(frame);
  frame.append(media);
  const width = media.dataset.width ?? '';
  if (/^\d+(?:\.\d+)?(?:%|px|rem|em|vw)$/.test(width)) {
    frame.classList.add('has-media-width');
    frame.style.width = width;
  }
  const description = media.getAttribute(media.tagName === 'IMG' ? 'alt' : 'aria-label');
  if (description?.trim()) {
    const caption = document.createElement('span');
    caption.className = 'lm-media-caption';
    caption.textContent = description;
    frame.append(caption);
  }
  return frame;
}

export function frameStandaloneMedia(root) {
  for (const media of root.querySelectorAll('img, video, audio')) {
    if (!media.closest('.imgstrip, .lm-media-frame, .diagram')) frameMedia(media);
  }
}

function enhancePlayerGroups(root) {
  const scopes = new Map();
  for (const media of root.querySelectorAll('img[data-group], video[data-group], audio[data-group]')) {
    if (!media.dataset.group) continue;
    const scope = mediaScope(media, root);
    if (!scopes.has(scope)) scopes.set(scope, new Map());
    const groups = scopes.get(scope);
    const group = groups.get(media.dataset.group) || [];
    group.push(media);
    groups.set(media.dataset.group, group);
  }
  for (const groups of scopes.values()) {
    for (const items of groups.values()) {
      if (items.length < 2 || items.every(item => item.tagName === 'IMG')) continue;
      const group = document.createElement('div');
      group.className = 'lm-player-group';
      const first = items[0].closest('p') || items[0];
      first.after(group);
      const originals = new Set(items.map(item => item.closest('p')).filter(Boolean));
      const frames = items.map(item => frameMedia(item));
      const controls = document.createElement('div');
      controls.className = 'card-controls lm-player-controls';
      const count = document.createElement('output');
      const stage = document.createElement('div');
      stage.className = 'lm-player-stage';
      stage.append(...frames);
      let index = 0;
      let animations = [];

      function step(direction) {
        for (const animation of animations) animation.cancel();
        animations = [];
        if (direction && items[index] instanceof HTMLMediaElement) items[index].pause();
        const old = index;
        index = (index + direction + items.length) % items.length;
        const animated = direction && !matchMedia('(prefers-reduced-motion: reduce)').matches;
        frames.forEach((frame, position) => {
          const leaving = Boolean(animated && position === old);
          frame.classList.toggle('is-leaving', leaving);
          frame.hidden = position !== index && !leaving;
          frame.inert = position !== index;
        });
        count.textContent = `${index + 1} / ${frames.length}`;
        if (!animated) return;

        const outgoing = frames[old];
        const incoming = frames[index];
        const timing = { duration: 260, easing: 'cubic-bezier(.2,.7,.2,1)' };
        const leave = outgoing.animate([
          { transform: 'translateX(0)', opacity: 1 },
          { transform: `translateX(${-direction * 25}%)`, opacity: 0 },
        ], timing);
        leave.onfinish = () => {
          outgoing.hidden = true;
          outgoing.classList.remove('is-leaving');
        };
        const enter = incoming.animate([
          { transform: `translateX(${direction * 25}%)`, opacity: 0 },
          { transform: 'translateX(0)', opacity: 1 },
        ], timing);
        animations = [leave, enter];
      }
      function button(label, direction) {
        const control = document.createElement('button');
        control.type = 'button';
        control.className = direction < 0 ? 'imgstrip-nav prev' : 'imgstrip-nav next';
        control.innerHTML = direction < 0
          ? CHEVRON_SVG.replace('M9 5.5 15.5 12 9 18.5', 'M15 5.5 8.5 12 15 18.5')
          : CHEVRON_SVG;
        control.setAttribute('aria-label', label);
        control.onclick = () => step(direction);
        return control;
      }
      controls.append(button('上一项', -1), count, button('下一项', 1));
      group.append(stage, controls);
      step(0);
      for (const original of originals) {
        if (!original.textContent.trim() && !original.childElementCount) original.remove();
      }
    }
  }
}

function wrap(node, className) {
  const box = document.createElement('div');
  box.className = className;
  node.before(box);
  box.append(node);
  return box;
}

function copyButton(text, className) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.textContent = '⧉ 复制';
  button.onclick = async () => {
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = '已复制';
    } catch {
      button.textContent = '复制失败';
    }
  };
  return button;
}

async function drawDiagram(diagram) {
  try {
    diagramRenderer ??= import('mermaid').then(({ default: mermaid }) => {
      mermaid.initialize({
        startOnLoad: false, securityLevel: 'strict', theme: 'base',
        themeVariables: {
          primaryColor: '#eef6fb', primaryBorderColor: '#7eb6d9', primaryTextColor: '#1c2733',
          secondaryColor: '#fdf2f5', secondaryBorderColor: '#e8a4b4', secondaryTextColor: '#1c2733',
          tertiaryColor: '#eafaf0', tertiaryBorderColor: '#5da85f', tertiaryTextColor: '#1c2733',
          lineColor: '#6d7f90', textColor: '#1c2733', fontFamily: 'inherit',
        },
        fontFamily: 'inherit',
      });
      return mermaid;
    });
    const mermaid = await diagramRenderer;
    if (!diagram.isConnected) return;
    // Mermaid measures HTML labels where it builds the SVG. Use the same
    // font for measurement and for the standalone SVG shown in the lightbox.
    const font = getComputedStyle(diagram).fontFamily;
    const measurement = document.createElement('div');
    measurement.style.cssText = 'position:fixed;left:-10000px;top:0';
    measurement.style.fontFamily = font;
    document.body.append(measurement);
    let svg;
    try {
      ({ svg } = await mermaid.render(`lm-diagram-${++diagramId}`, diagram.textContent, measurement));
    } finally {
      measurement.remove();
    }
    if (!diagram.isConnected) return;
    // Normalize HTML labels before XML serialization. The SVG stays in image
    // mode both in the article and in the lightbox.
    const sanitized = DOMPurify.sanitize(svg, {
      RETURN_DOM_FRAGMENT: true,
      USE_PROFILES: { html: true, svg: true, svgFilters: true },
      ADD_TAGS: ['foreignObject'],
      HTML_INTEGRATION_POINTS: { foreignobject: true },
    });
    const graphic = sanitized.querySelector('svg');
    if (!graphic) return;
    if (!graphic.hasAttribute('viewBox')) {
      const width = parseFloat(graphic.getAttribute('width')) || 800;
      const height = parseFloat(graphic.getAttribute('height')) || 400;
      graphic.setAttribute('viewBox', `0 0 ${width} ${height}`);
      graphic.setAttribute('width', '100%');
      graphic.removeAttribute('height');
    }
    const diagramRoot = graphic.querySelector('g.root') || graphic;
    for (const child of [...diagramRoot.children]) {
      if (child.classList.contains('edgeLabels')) diagramRoot.append(child);
    }
    graphic.style.fontFamily = font;
    const serializer = new XMLSerializer();
    const cleanSvg = serializer.serializeToString(graphic);
    const image = document.createElement('img');
    image.alt = 'Mermaid 流程图';
    const svgUrl = markup => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(markup);
    image.src = svgUrl(cleanSvg);
    const enlarged = graphic.cloneNode(true);
    const viewBox = enlarged.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number);
    if (viewBox?.length === 4 && viewBox[2] > 0 && viewBox[3] > 0) {
      const width = Math.max(Math.round(viewBox[2] * 1.5), 900);
      enlarged.setAttribute('width', String(width));
      enlarged.setAttribute('height', String(Math.round(width * viewBox[3] / viewBox[2])));
      enlarged.style.maxWidth = 'none';
      enlarged.style.background = '#fff';
      image.dataset.zoomSrc = svgUrl(serializer.serializeToString(enlarged));
    }
    const figure = document.createElement('figure');
    figure.className = 'diagram';
    image.tabIndex = 0;
    image.role = 'button';
    image.setAttribute('aria-label', '放大 Mermaid 流程图');
    const hint = document.createElement('span');
    hint.textContent = 'MERMAID · 点击放大';
    figure.append(image, hint);
    diagram.replaceWith(figure);
  } catch {
    // Keep the source visible while the user edits an incomplete diagram.
  }
}
