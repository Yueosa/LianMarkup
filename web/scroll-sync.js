// Source positions come from the same parser pass that produced the preview.
export function collectSourceBlocks(preview) {
  return [...preview.querySelectorAll('[data-lm-source-start][data-lm-source-end]')].map((element) => ({
    element,
    start: Number(element.dataset.lmSourceStart),
    end: Number(element.dataset.lmSourceEnd),
  }));
}

function sourceCenter(view) {
  const rect = view.scrollDOM.getBoundingClientRect();
  const height = rect.top + view.scrollDOM.clientHeight / 2 - view.documentTop;
  const block = view.lineBlockAtHeight(height);
  const line = view.state.doc.lineAt(block.from).number;
  const fraction = Math.max(0, Math.min(0.999, (height - block.top) / Math.max(1, block.height)));
  return line + fraction;
}

function distance(block, position) {
  return Math.max(block.start - position, position - (block.end + 1), 0);
}

function closestBlock(blocks, position) {
  let best;
  for (const block of blocks) {
    if (!block.element.isConnected) continue;
    if (!best || distance(block, position) < distance(best, position) ||
        (distance(block, position) === distance(best, position) &&
          (block.end - block.start <= best.end - best.start))) {
      best = block;
    }
  }
  return best;
}

function visibleTarget(element) {
  // Text within a closed fold maps to its summary, even if the browser reports a hidden child rect.
  const folds = [];
  for (let node = element; node; node = node.parentElement) {
    if (node.matches('details:not([open])')) folds.push(node);
  }
  if (folds.length) element = folds.at(-1).querySelector(':scope > summary') ?? folds.at(-1);
  if (element.closest('.imgstrip')) element = element.closest('.imgstrip');
  while (element.closest('[hidden]') || !element.getClientRects().length) {
    element = element.parentElement;
    if (!element) return null;
  }
  return element;
}

export function centeredPreviewTarget(view, preview, blocks) {
  if (!blocks.length || !view.scrollDOM.scrollTop) return 0;
  const sourceRange = view.scrollDOM.scrollHeight - view.scrollDOM.clientHeight;
  if (sourceRange > 0 && view.scrollDOM.scrollTop >= sourceRange - 2) {
    return Math.max(0, preview.scrollHeight - preview.clientHeight);
  }
  const position = sourceCenter(view);
  const block = closestBlock(blocks, position);
  if (!block) return 0;
  const target = visibleTarget(block.element);
  if (!target) return preview.scrollTop;

  let rect = target.getBoundingClientRect();
  let fraction = Math.max(0, Math.min(1, (position - block.start) / (block.end - block.start + 1)));
  if (target !== block.element || target.matches('summary, .diagram, .imgstrip')) {
    fraction = 0.5;
  } else if (target.matches('pre') && !target.classList.contains('lm-verbatim')) {
    const lines = target.querySelectorAll('.lm-code-line');
    if (lines.length) {
      const lineIndex = Math.max(0, Math.min(lines.length - 1, Math.floor(position) - block.start - 1));
      rect = lines[lineIndex].getBoundingClientRect();
      fraction = position % 1;
    }
  }
  const viewport = preview.getBoundingClientRect();
  const top = preview.scrollTop + rect.top + rect.height * fraction - viewport.top - preview.clientHeight / 2;
  return Math.max(0, Math.min(top, preview.scrollHeight - preview.clientHeight));
}
