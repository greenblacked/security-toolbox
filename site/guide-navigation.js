// Keep both responsive contents lists in sync with the section in view.
(() => {
  const inlineContents = document.querySelector('.guide-jump');
  const summary = inlineContents?.querySelector('summary');
  const linksByHeading = new Map();
  for (const link of document.querySelectorAll('.guide-jump a, .guide-toc a')) {
    const heading = document.getElementById(link.getAttribute('href').slice(1));
    if (!heading) continue;
    if (!linksByHeading.has(heading)) linksByHeading.set(heading, []);
    linksByHeading.get(heading).push(link);
  }

  for (const disclosure of [document.querySelector('.guide-menu'), inlineContents]) {
    disclosure?.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || !disclosure.open) return;
      event.preventDefault();
      disclosure.open = false;
      disclosure.querySelector('summary').focus();
    });
  }

  // The native table remains readable regardless of JavaScript. Only an
  // overflowing table needs a named region, an extra tab stop, and a hint.
  const tables = document.querySelectorAll('.table-scroll[data-table-label]');
  function markScrollable(table) {
    if (table.scrollWidth > table.clientWidth) {
      table.setAttribute('tabindex', '0');
      table.setAttribute('role', 'region');
      table.setAttribute('aria-label', table.dataset.tableLabel);
    } else {
      for (const attribute of ['tabindex', 'role', 'aria-label']) table.removeAttribute(attribute);
    }
  }

  for (const table of tables) markScrollable(table);
  if ('ResizeObserver' in window && tables.length) {
    const observer = new ResizeObserver(entries => {
      for (const {target} of entries) markScrollable(target);
    });
    for (const table of tables) observer.observe(table);
  }

  const headings = [...linksByHeading.keys()].reverse();
  let activeHeading;
  let frame;

  function updateSection() {
    frame = undefined;
    const offset = parseFloat(getComputedStyle(headings[0]).scrollMarginBlockStart) || 0;
    // A short last section can stay below the activation line at the end of the page.
    const {clientHeight, scrollHeight} = document.documentElement;
    const atEnd = scrollY > 0 && scrollY + clientHeight >= scrollHeight - 1;
    const heading = atEnd ? headings[0] : headings.find(item => item.getBoundingClientRect().top <= offset + 1);
    if (heading === activeHeading) return;
    linksByHeading.get(activeHeading)?.forEach(link => link.removeAttribute('aria-current'));
    linksByHeading.get(heading)?.forEach(link => link.setAttribute('aria-current', 'location'));
    activeHeading = heading;
    if (summary) {
      const section = summary.querySelector('.guide-jump-section');
      section.textContent = heading?.textContent.trim() || '';
      section.hidden = !heading;
    }
  }

  function scheduleSectionUpdate() {
    frame ??= requestAnimationFrame(updateSection);
  }

  // Close before native fragment navigation calculates the heading position.
  // The focusable heading lets native navigation move keyboard focus as well.
  inlineContents?.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 ||
        event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (event.target.closest('a[href^="#"]')) inlineContents.open = false;
  });

  if (headings.length) {
    addEventListener('scroll', scheduleSectionUpdate, {passive: true});
    addEventListener('resize', scheduleSectionUpdate);
    addEventListener('pageshow', scheduleSectionUpdate);
    addEventListener('hashchange', scheduleSectionUpdate);
    scheduleSectionUpdate();
  }
})();
