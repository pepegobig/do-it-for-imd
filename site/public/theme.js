// Runs before the first paint, so a dark page never flashes white. The site's security rules allow no script inside index.html.
try { if (localStorage.getItem("imd-theme") === "dark") document.documentElement.dataset.theme = "dark"; } catch { /* private window */ }
