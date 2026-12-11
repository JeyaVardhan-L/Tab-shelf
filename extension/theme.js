try {
  const d = document.documentElement.dataset;
  d.theme = 'dark';
  d.motion = localStorage.getItem('motion') || 'on';
} catch {}
