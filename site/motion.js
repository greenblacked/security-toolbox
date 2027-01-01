// Reading progress, header elevation and the back-to-top control.
(() => {
  const root = document.documentElement;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  const nav = document.querySelector('.site-nav');
  const actions = document.querySelector('.header-actions');
  if (nav && actions) {
    const compact = matchMedia('(max-width: 37rem)');
    const header = nav.closest('.site-header');
    const theme = actions.querySelector('#theme-toggle');
    const menu = document.createElement('button');
    menu.type = 'button';
    menu.className = 'menu-toggle';
    menu.setAttribute('aria-label', 'Menu');
    const bars = document.createElement('span');
    bars.className = 'menu-bars';
    bars.setAttribute('aria-hidden', 'true');
    menu.append(bars);
    const scrim = document.createElement('div');
    scrim.className = 'menu-scrim';
    scrim.setAttribute('aria-hidden', 'true');
    nav.id = 'main-navigation';
    menu.setAttribute('aria-controls', nav.id);
    actions.append(menu);
    document.body.append(scrim);
    // The class switches the nav from its in-flow layout to the overlay panel,
    // so without this script the links stay visible.
    header.classList.add('has-menu');

    const isOpen = () => menu.getAttribute('aria-expanded') === 'true';
    function showMenu(open) {
      nav.classList.toggle('is-open', open);
      scrim.classList.toggle('is-open', open);
      menu.setAttribute('aria-expanded', String(open));
    }
    function resizeMenu() {
      const focused = document.activeElement;
      menu.hidden = !compact.matches;
      if (theme) (compact.matches ? nav : actions).append(theme);
      // Transitions are armed by the first tap, so a load or resize never animates.
      header.classList.remove('is-animated');
      showMenu(false);
      if (compact.matches && nav.contains(focused)) menu.focus();
      else if (!compact.matches && focused === menu) nav.querySelector('a')?.focus();
    }
    menu.addEventListener('click', () => {
      header.classList.add('is-animated');
      showMenu(!isOpen());
    });
    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || event.defaultPrevented || !isOpen() ||
          document.querySelector('dialog[open]')) return;
      showMenu(false);
      menu.focus();
    });
    nav.addEventListener('click', event => {
      if (compact.matches && event.target.closest('a')) showMenu(false);
    });
    // A tap anywhere else, or focus moving on past the panel, closes it.
    for (const type of ['click', 'focusin']) {
      document.addEventListener(type, ({target}) => {
        if (!isOpen() || nav.contains(target) || menu.contains(target) || target.closest('dialog')) return;
        showMenu(false);
        // Pressing the backdrop has already dropped focus, so hand it back.
        if (target === scrim) menu.focus({preventScroll: true});
      });
    }
    compact.addEventListener('change', resizeMenu);
    resizeMenu();
  }

  // iOS Safari applies :active styles only when a touch listener exists.
  document.addEventListener('touchstart', () => {}, {passive: true});

  // Back to top. Hidden with visibility rather than opacity alone, so it is not
  // in the tab order until it is on screen, and it returns focus to the main
  // landmark instead of leaving it on a button that has just disappeared.
  const toTop = document.createElement('button');
  toTop.type = 'button';
  toTop.className = 'to-top';
  toTop.setAttribute('aria-label', 'Back to top');
  const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  icon.setAttribute('viewBox', '0 0 24 24');
  icon.setAttribute('aria-hidden', 'true');
  icon.setAttribute('focusable', 'false');
  const arrow = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  arrow.setAttribute('d', 'M12 19V5M5 12l7-7 7 7');
  arrow.setAttribute('fill', 'none');
  arrow.setAttribute('stroke', 'currentColor');
  arrow.setAttribute('stroke-width', '2');
  arrow.setAttribute('stroke-linecap', 'round');
  arrow.setAttribute('stroke-linejoin', 'round');
  icon.append(arrow);
  toTop.append(icon);
  document.body.append(toTop);

  const header = document.querySelector('.site-header');
  const progress = document.querySelector('.scroll-progress > span');
  let queued = false;
  let lastRatio;
  // On small screens the button covers text, so it shows only on the way up.
  const narrow = matchMedia('(max-width: 37rem)');
  let lastY = window.scrollY;
  let readingDown = true;
  const update = () => {
    queued = false;
    const scrollY = window.scrollY;
    if (progress) {
      const max = root.scrollHeight - window.innerHeight;
      const ratio = max > 0 ? Math.min(1, Math.max(0, scrollY / max)) : 0;
      if (ratio !== lastRatio) {
        progress.style.transform = `scaleX(${ratio})`;
        lastRatio = ratio;
      }
    }
    header?.classList.toggle('is-stuck', scrollY > 8);
    toTop.classList.toggle('is-shown', scrollY > 600);
    // Small movements are ignored so a resting thumb does not make it flicker.
    // Rubber-band scrolling past either end is clamped out first.
    const y = Math.min(Math.max(0, scrollY), Math.max(0, root.scrollHeight - window.innerHeight));
    if (Math.abs(y - lastY) >= 8) {
      readingDown = y > lastY;
      lastY = y;
    }
    toTop.classList.toggle('is-tucked', narrow.matches && readingDown);
  };
  const queue = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(update);
  };
  addEventListener('scroll', queue, {passive: true});
  addEventListener('resize', queue, {passive: true});
  update();
  toTop.addEventListener('click', () => {
    const from = window.scrollY;
    const smooth = !reducedMotion.matches;
    window.scrollTo({top: 0, behavior: smooth ? 'smooth' : 'auto'});
    // A renderer that is throttled never advances the smooth animation, so the
    // page would stay where it is. If nothing has moved shortly after, jump.
    if (smooth) {
      setTimeout(() => { if (window.scrollY >= from) window.scrollTo(0, 0); }, 250);
    }
    const main = document.getElementById('main');
    if (main) main.focus({preventScroll: true});
  });
})();
