// Apply the saved theme before first paint.
(() => {
  try {
    if (localStorage.getItem('theme') === 'light') {
      document.documentElement.dataset.theme = 'light';
    }
  } catch {
    // Storage can be unavailable; the dark default still applies.
  }
})();
