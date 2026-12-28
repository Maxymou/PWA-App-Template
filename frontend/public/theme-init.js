// Applique le thème avant le premier affichage. Fichier séparé : la CSP interdit les scripts en ligne.
(() => {
  try {
    const identity = JSON.parse(localStorage.getItem('app:identity') || '{}');
    const choice = localStorage.getItem('app:theme') || identity.defaultTheme || 'system';
    const dark = choice === 'system' ? matchMedia('(prefers-color-scheme: dark)').matches : choice === 'dark';
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  } catch {
    document.documentElement.dataset.theme = 'light';
  }
})();
