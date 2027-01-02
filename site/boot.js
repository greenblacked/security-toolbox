// Apply a saved theme before first paint. With nothing saved, the stylesheet
// follows the device's colour scheme, with or without this script.
(() => {
  try {
    const saved = localStorage.getItem('theme');
    if (saved === 'light' || saved === 'dark') {
      document.documentElement.dataset.theme = saved;
      const meta = document.querySelector('meta[name="color-scheme"]');
      if (meta) meta.content = saved;
    }
  } catch {
    // Storage can be unavailable; the device preference still applies.
  }
})();
