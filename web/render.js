import DOMPurify from './vendor/dompurify/purify.es.js';
import { enhanceProse, mediaScope, prepareStaticProse } from './shared/prose-enhance.js';

export { mediaScope };

const wasmUrl = './lianmarkup.wasm';
const encoder = new TextEncoder();
const decoder = new TextDecoder();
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
  return (source) => JSON.parse(call(render, source));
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
    ALLOWED_ATTR: [
      'href', 'src', 'alt', 'class', 'id', 'open', 'type', 'disabled',
      'checked', 'start', 'value', 'data-list-label', 'data-kind', 'data-width',
      'data-lm-source-start', 'data-lm-source-end', 'data-group', 'data-autoplay', 'controls', 'preload', 'aria-label', 'style',
    ],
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

function sanitizeHighlight(html) {
  return DOMPurify.sanitize(html, {
    RETURN_DOM_FRAGMENT: true,
    ALLOWED_TAGS: ['pre', 'span'],
    ALLOWED_ATTR: ['style'],
  });
}

function sanitizeSvg(svg) {
  return DOMPurify.sanitize(svg, {
    RETURN_DOM_FRAGMENT: true,
    USE_PROFILES: { html: true, svg: true, svgFilters: true },
    ADD_TAGS: ['foreignObject'],
    HTML_INTEGRATION_POINTS: { foreignobject: true },
  });
}

export async function enhance(root, signal) {
  return enhanceProse(root, {
    vendorBase: './vendor',
    signal,
    highlightCode,
    sanitizeHtml: sanitizeHighlight,
    sanitizeSvg,
    bindWheel: false,
  });
}

export function prepareExport(root) {
  return prepareStaticProse(root, {
    vendorBase: './vendor',
    highlightCode,
    sanitizeHtml: sanitizeHighlight,
    sanitizeSvg,
  });
}
