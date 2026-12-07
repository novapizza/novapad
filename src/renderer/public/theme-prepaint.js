// The saved theme before the first paint (Nova › Custom themes › No flash),
// loaded synchronously from index.html's <head>. An external file because
// NovaPad's CSP forbids inline scripts. electron-vite copies the renderer's
// public folder next to index.html in the build.
//
// - The mode (light or dark), saved by utils/themes.ts applyTheme.
// - The custom theme's roles (Settings › Appearance) and the editor colours
//   (Settings › Editor colours), worked out when they were picked
//   (lib/themePicks.ts).
(function () {
  try {
    var root = document.documentElement
    var mode = localStorage.getItem('novapad-theme-mode')
    if (mode === 'light') root.classList.remove('dark')
    else root.classList.add('dark')
    var pairs = [['novapad-theme', 'novapad-theme-css'], ['novapad-editor-colours', 'novapad-editor-css']]
    for (var i = 0; i < pairs.length; i++) {
      var css = localStorage.getItem(pairs[i][1])
      if (!css) continue
      var style = document.createElement('style')
      style.id = pairs[i][0]
      style.textContent = css
      document.head.appendChild(style)
    }
  } catch (e) {
    // Storage off: the defaults apply until the app loads its settings.
  }
})()
