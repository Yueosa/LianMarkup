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
      'p', 'div', 'span', 'a', 'img', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
      'sup', 'pre', 'code', 'strong', 'em', 'del', 'mark', 'ruby', 'rt',
      'details', 'summary', 'blockquote', 'ol', 'ul', 'li', 'input', 'hr',
      'table', 'thead', 'tbody', 'tr', 'th', 'td',
    ],
    ALLOWED_ATTR: ['href', 'src', 'alt', 'class', 'id', 'open', 'type', 'disabled',
      'checked', 'start', 'data-kind', 'data-width', 'data-group', 'data-autoplay', 'style'],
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

export function enhance(root) {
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
        const lines = text.replace(/\n$/, '').split('\n');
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
          if (output) code.replaceChildren(...output.childNodes);
        }
      }
    } else if (pre.classList.contains('lm-verbatim')) {
      wrap(pre, 'lm-verbatim-box').append(copyButton(pre.textContent, 'copy-chip'));
    }
  }

  for (const picture of root.querySelectorAll('img')) {
    const width = picture.dataset.width ?? '';
    if (/^\d+(?:\.\d+)?(?:%|px|rem|em|vw)$/.test(width)) picture.style.width = width;
    picture.loading = 'lazy';
  }

  for (const diagram of root.querySelectorAll('pre.lm-mermaid')) {
    drawDiagram(diagram);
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
