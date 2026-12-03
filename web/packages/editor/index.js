import { basicSetup } from 'codemirror';
import { indentWithTab } from '@codemirror/commands';
import { foldService, HighlightStyle, indentUnit, StreamLanguage, syntaxHighlighting } from '@codemirror/language';
import { Annotation, EditorState } from '@codemirror/state';
import { Decoration, EditorView, keymap, ViewPlugin } from '@codemirror/view';
import { rust } from '@codemirror/legacy-modes/mode/rust';
import { shell } from '@codemirror/legacy-modes/mode/shell';
import { diff } from '@codemirror/legacy-modes/mode/diff';
import { yaml } from '@codemirror/legacy-modes/mode/yaml';
import { Tag, tags } from '@lezer/highlight';

const literalFence = /^(~~~+|`{3}|\$\$$)/;
const columnFence = /^\|{3,}(?= |$)/;
const cardHeader = /^::: cards(?= |$)/;
const fenceTag = tags.definition(tags.punctuation);
const columnTag = Tag.define();
const verbatimTag = Tag.define();
const cardsTag = Tag.define();
const foldHeader = /^>>>\+?(?= |$)/;
const inlineTokens = [
  [/^\\[\\*~=`|!\[\]$\{\}#()+.\/<>-]/, 'escape'],
  [/^`[^`]+`/, 'string'],
  [/^\*{3}(?=\S)(?:\\.|[^*])+\*{3}/, 'strongEmphasis'],
  [/^\*{2}(?=\S)(?:\\.|[^*])+\*{2}/, 'strong'],
  [/^\*(?=\S)(?:\\.|[^*])+\*/, 'emphasis'],
  [/^~~(?:\\.|[^~])+~~/, 'strikethrough'],
  [/^==(?:\\.|[^=])+==/, 'special'],
  [/^\|\|(?:\\.|[^|])+\|\|/, 'special'],
  [/^\$(?=\S)(?:\\.|[^$])+\$/, 'number'],
  [/^\{#[\w.:-]+\}/, 'labelName'],
  [/^\{(?:\\.|[^{}|])+\|(?:\\.|[^{}])+\}/, 'special'],
  [/^\[\^/, 'annotation'],
  [/^!?\[(?=(?:\\.|[^\]\\])+\](?:\(|\{\.))/, 'link'],
  [/^\]\([^)]*\)/, 'url'],
  [/^\]\{[^}]*\}/, 'attributeName'],
  [/^[|\]]/, 'punctuation'],
];

const codeModes = new Map([
  ['rust', rust], ['rs', rust], ['shell', shell], ['sh', shell], ['bash', shell],
  ['diff', diff], ['yaml', yaml], ['yml', yaml],
]);

export const lianMarkupLanguage = StreamLanguage.define({
  name: 'LianMarkup',
  tokenTable: {
    strongEmphasis: [tags.strong, tags.emphasis],
    special: tags.special(tags.string),
    containerFence: fenceTag,
    columnFence: columnTag,
    verbatimFence: verbatimTag,
    cardsFence: cardsTag,
  },
  startState: () => ({ line: 0, literal: '', containers: [] }),
  copyState: state => ({
    ...state,
    containers: [...state.containers],
    embeddedState: state.embedded?.copyState?.(state.embeddedState) ??
      (state.embeddedState ? { ...state.embeddedState } : undefined),
  }),
  blankLine(state) { state.line++; },
  token(stream, state) {
    if (stream.sol()) {
      state.line++;
      state.fenceMetadata = false;
      const line = stream.string;
      const trimmed = line.trim();
      if (state.literal) {
        const close = state.literal === '```' ? trimmed === '```' : trimmed === state.literal;
        if (close) {
          stream.skipToEnd();
          const token = state.literal.startsWith('~') ? 'verbatimFence' : 'containerFence';
          state.literal = '';
          state.embedded = undefined;
          state.embeddedState = undefined;
          return token;
        }
        if (state.embedded) return state.embedded.token(stream, state.embeddedState);
        stream.skipToEnd();
        return 'string';
      }
      const fence = line.match(literalFence)?.[0];
      if (fence || (state.line === 1 && trimmed === '---')) {
        state.literal = fence || '---';
        state.embedded = fence === '```' ? codeModes.get(line.slice(3).trim().toLowerCase())
          : fence ? undefined : yaml;
        state.embeddedState = state.embedded?.startState?.(4);
        state.fenceMetadata = true;
        stream.match(fence ? literalFence : /^\s*---/);
        return fence?.startsWith('~') ? 'verbatimFence' : 'containerFence';
      }
      const column = trimmed.match(columnFence)?.[0];
      const last = state.containers.at(-1);
      if (column || cardHeader.test(line) || foldHeader.test(line) ||
          (last && trimmed === last) || /^\s*(?:===|\+\+\+)(?= |$)/.test(line) && last) {
        if (trimmed === last) state.containers.pop();
        else if (column) state.containers.push(column);
        else if (cardHeader.test(line)) state.containers.push(':::');
        else if (foldHeader.test(line)) state.containers.push('<<<');
        stream.match(/^\s*\S+/);
        const container = column || (cardHeader.test(line) ? ':::' : trimmed === last ? last : state.containers.at(-1));
        if (container?.startsWith('|')) return 'columnFence';
        if (container === ':::') return 'cardsFence';
        return 'containerFence';
      }
      if (/^\/\/(?: |$)/.test(line)) {
        stream.skipToEnd();
        return 'comment';
      }
      if (stream.match(/^#{1,6}(?= )/)) return 'heading';
      if (stream.match(/^(?:---|___)\s*$/)) return 'keyword';
      if (stream.match(/^@toc(?:\s.*)?$/)) return 'keyword';
      if (stream.match(/^>(?:[?!+xi](?= |$)|(?= |$))/)) return 'quote';
      if (stream.match(/^\s*(?:[-*](?: \[[ xX]\])?|\d+(?:\.\d+)*\.?)(?= )/)) return 'list';
    }
    if (state.fenceMetadata) {
      stream.skipToEnd();
      return null;
    }
    if (state.embedded) return state.embedded.token(stream, state.embeddedState);
    if (stream.eatSpace()) return null;
    for (const [pattern, token] of inlineTokens) {
      if (stream.match(pattern)) return token;
    }
    stream.next();
    return null;
  },
});

const coloring = HighlightStyle.define([
  { tag: fenceTag, color: 'var(--lm-editor-keyword, #905179)', fontWeight: '600' },
  { tag: columnTag, color: 'var(--lm-editor-columns, #17658f)', fontWeight: '700' },
  { tag: verbatimTag, color: 'var(--lm-editor-verbatim, #95501d)', fontWeight: '700' },
  { tag: cardsTag, color: 'var(--lm-editor-cards, #773b9c)', fontWeight: '700' },
  { tag: tags.heading, color: 'var(--lm-editor-heading, #8d426e)', fontWeight: '700' },
  { tag: [tags.keyword, tags.list, tags.quote, tags.annotation, tags.controlKeyword], color: 'var(--lm-editor-keyword, #905179)', fontWeight: '600' },
  { tag: [tags.string, tags.special(tags.string)], color: 'var(--lm-editor-string, #356d59)' },
  { tag: [tags.link, tags.url, tags.labelName], color: 'var(--lm-editor-link, #216b94)' },
  { tag: [tags.attributeName, tags.number, tags.escape], color: 'var(--lm-editor-attribute, #955522)' },
  { tag: tags.comment, color: 'var(--lm-editor-comment, #687784)', fontStyle: 'italic' },
  { tag: tags.strong, fontWeight: '700' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.strikethrough, textDecoration: 'line-through' },
]);

const indentGuides = ViewPlugin.define(view => ({
  decorations: guides(view),
  update(update) {
    if (update.docChanged || update.viewportChanged) this.decorations = guides(update.view);
  },
}), { decorations: plugin => plugin.decorations });

function guides(view) {
  const marks = [];
  let last = -1;
  for (const { from, to } of view.visibleRanges) {
    for (let line = view.state.doc.lineAt(from); line.from <= to;) {
      let columns = 0;
      for (const char of line.text.match(/^[ \t]*/)[0]) {
        columns += char === '\t' ? 4 - columns % 4 : 1;
      }
      if (columns >= 4 && line.from > last) {
        marks.push(Decoration.line({ attributes: {
          class: 'lm-indent-guide',
          style: `--lm-indent-width: ${Math.floor(columns / 4) * 4}ch`,
        } }).range(line.from));
        last = line.from;
      }
      if (line.number === view.state.doc.lines) break;
      line = view.state.doc.line(line.number + 1);
    }
  }
  return Decoration.set(marks);
}

const folding = foldService.of((state, from, to) => {
  const line = state.doc.lineAt(from);
  const text = line.text.trim();
  const fence = text.match(literalFence)?.[0] ?? text.match(columnFence)?.[0] ??
    (cardHeader.test(text) ? ':::' : foldHeader.test(text) ? '<<<' : null) ??
    (line.number === 1 && text === '---' ? '---' : null);
  if (!fence) return null;
  if (fence === '<<<' && line.number < state.doc.lines &&
      /^(?: {4}|\t)/.test(state.doc.line(line.number + 1).text)) {
    let end = state.doc.line(line.number + 1);
    for (let n = line.number + 2; n <= state.doc.lines; n++) {
      const next = state.doc.line(n);
      if (!next.text.trim()) continue;
      if (!/^(?: {4}|\t)/.test(next.text)) break;
      end = next;
    }
    return { from: to, to: end.to };
  }
  let literal = '';
  for (let n = line.number + 1; n <= state.doc.lines; n++) {
    const next = state.doc.line(n);
    const trimmed = next.text.trim();
    if (literal) {
      if (literal === '```' ? trimmed.startsWith(literal) : trimmed === literal) literal = '';
      continue;
    }
    if (fence === '```' ? trimmed.startsWith(fence) : trimmed === fence) {
      return next.from > to + 1 ? { from: to, to: next.from - 1 } : null;
    }
    if (literalFence.test(fence) || fence === '---') continue;
    literal = trimmed.match(literalFence)?.[0] ?? '';
  }
  return null;
});

const externalUpdate = Annotation.define();

export function mountLianMarkupEditor(parent, { value = '', onChange } = {}) {
  const view = new EditorView({
    parent,
    doc: value,
    extensions: [
      basicSetup, lianMarkupLanguage, syntaxHighlighting(coloring), folding, indentGuides,
      EditorState.tabSize.of(4), indentUnit.of('    '), keymap.of([indentWithTab]),
      EditorView.lineWrapping,
      EditorView.contentAttributes.of({
        'aria-label': 'LianMarkup 源码', spellcheck: 'false', autocapitalize: 'off',
      }),
      EditorView.updateListener.of(update => {
        if (update.docChanged && !update.transactions.some(tx => tx.annotation(externalUpdate))) {
          onChange?.(update.state.doc.toString());
        }
      }),
    ],
  });
  return {
    get value() { return view.state.doc.toString(); },
    set value(text) {
      if (text !== view.state.doc.toString()) {
        view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text },
          annotations: externalUpdate.of(true) });
      }
    },
    get scrollDOM() { return view.scrollDOM; },
    focus() { view.focus(); },
    destroy() { view.destroy(); },
  };
}
