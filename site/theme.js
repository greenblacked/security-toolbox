// boot.js has already applied a saved choice before first paint. Without one,
// nothing is set on the page and the label tracks the device as it changes.
const toggle = document.getElementById('theme-toggle');
const deviceDark = matchMedia('(prefers-color-scheme: dark)');
const currentTheme = () => document.documentElement.dataset.theme || (deviceDark.matches ? 'dark' : 'light');

function renderTheme() {
  const current = currentTheme();
  toggle.textContent = current === 'dark' ? 'Dark' : 'Light';
  toggle.setAttribute('aria-label', `${toggle.textContent} theme. Switch to ${current === 'dark' ? 'light' : 'dark'} theme`);
}

renderTheme();
toggle.hidden = false;
deviceDark.addEventListener('change', renderTheme);
toggle.addEventListener('click', () => {
  const next = currentTheme() === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) meta.content = next;
  renderTheme();
  try {
    localStorage.setItem('theme', next);
  } catch {
    // Keep the selected theme for the current page.
  }
});
