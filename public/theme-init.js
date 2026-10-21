// Tema antes del primer pintado, para que no haya un destello claro. Mismo criterio que src/ui/theme.ts.
try {
  var stored = localStorage.getItem('animador:theme');
  var dark = stored === 'light' ? false : stored === 'system' ? matchMedia('(prefers-color-scheme: dark)').matches : true;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
} catch (e) {
  document.documentElement.dataset.theme = 'dark';
}
