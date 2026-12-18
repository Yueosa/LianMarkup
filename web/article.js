import { extractFrontMatter } from './shared/prose-enhance.js';
import { fragment } from './render.js';

function anchorId(id) {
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

export function populateArticle({ article, toc, notes }, doc, manuscript) {
  article.replaceChildren(fragment(doc.html));
  toc.parentElement.querySelector(':scope > .article-title')?.remove();

  const firstHeading = article.querySelector(':scope > h1:first-child');
  const metadataTitle = extractFrontMatter(manuscript)?.title ?? '';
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
        group.append(item);
        for (const child of [...(children.get(note.anchor) ?? [])].reverse()) {
          pending.push({ note: child, depth: depth + 1 });
        }
      }
      notes.append(group);
    }
  }
  notes.hidden = !doc.notes.length;

  const scopes = [article, notes, ...(title ? [title] : [])];
  for (const scope of scopes) {
    for (const link of scope.querySelectorAll('a[href^="#"]')) {
      const id = link.getAttribute('href').slice(1);
      if (!link.classList.contains('note-back')) link.href = '#' + anchorId(id);
    }
    for (const image of scope.querySelectorAll('img[src]')) {
      const block = image.closest('[data-lm-source-start]');
      if (block) {
        image.dataset.lmSourceStart = block.dataset.lmSourceStart;
        image.dataset.lmSourceEnd = block.dataset.lmSourceEnd;
      }
      image.tabIndex = 0;
      image.role = 'button';
      image.setAttribute('aria-label', '查看图片 ' + image.alt);
    }
  }

  return scopes;
}
