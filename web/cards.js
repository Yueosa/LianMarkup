const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

export function enhanceCards(root, signal) {
  for (const group of root.querySelectorAll('.lm-cards')) {
    const cards = [...group.querySelectorAll(':scope > .lm-card')];
    if (cards.length < 2) continue;
    const controls = document.createElement('div');
    controls.className = 'card-controls';
    const header = document.createElement('div');
    header.className = 'cards-header';
    const title = group.querySelector(':scope > .lm-cards-title');
    if (title) header.append(title);
    header.append(controls);
    const track = document.createElement('div');
    track.className = 'card-track';
    const count = document.createElement('output');
    const autoplay = group.dataset.autoplay === 'true';
    let index = 0;
    let playing = autoplay && !reducedMotion.matches;

    function button(text, label, action) {
      const control = document.createElement('button');
      control.type = 'button';
      control.textContent = text;
      control.setAttribute('aria-label', label);
      control.onclick = action;
      controls.append(control);
      return control;
    }

    function move(step) {
      const outgoing = cards[index];
      index = (index + step + cards.length) % cards.length;
      const incoming = cards[index];
      outgoing.hidden = true;
      incoming.hidden = false;
      if (!reducedMotion.matches) {
        incoming.animate([
          { transform: `translateX(${step * 14}%)`, opacity: .35 },
          { transform: 'translateX(0)', opacity: 1 },
        ], { duration: 230, easing: 'ease-out' });
      }
      updateControls();
    }

    controls.append(count);
    const previous = button('‹', '上一张', () => move(-1));
    const next = button('›', '下一张', () => move(1));
    function updateControls() {
      count.textContent = `${index + 1} / ${cards.length}`;
      previous.disabled = !autoplay && index === 0;
      next.disabled = !autoplay && index === cards.length - 1;
    }
    updateControls();
    if (autoplay) {
      const toggle = button('', '控制自动播放', () => {
        playing = !playing;
        updateToggle();
      });
      function updateToggle() {
        toggle.textContent = playing ? '暂停' : '播放';
        toggle.setAttribute('aria-label', playing ? '暂停自动播放' : '开始自动播放');
      }
      updateToggle();
      reducedMotion.addEventListener('change', () => {
        if (reducedMotion.matches) playing = false;
        updateToggle();
      }, { signal });
      const timer = setInterval(() => {
        if (playing && !document.hidden && !group.matches(':hover, :focus-within') &&
            cards[index].getClientRects().length) move(1);
      }, 2800);
      signal.addEventListener('abort', () => clearInterval(timer), { once: true });
    }
    for (const [position, card] of cards.entries()) card.hidden = position !== 0;
    track.append(...cards);
    group.append(header, track);
  }
}
