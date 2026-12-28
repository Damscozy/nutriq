// Runs before the page is drawn, so a saved choice never flashes the other colours. src/theme.ts keeps the choice.
try {
  const saved = localStorage.getItem('nutriq.theme');
  if (saved === 'light' || saved === 'dark') document.documentElement.dataset.theme = saved;
} catch {
  // Storage is blocked: the device's setting decides.
}
