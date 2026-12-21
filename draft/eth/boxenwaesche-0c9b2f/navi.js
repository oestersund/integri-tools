// Gemeinsame Leiste für alle Entwurfsseiten der Kampagne Boxenwäsche.
// Einbinden direkt nach <body>: <script src="navi.js"></script>
(function () {
  var seite = location.pathname.split('/').pop() || 'index.html';
  if (seite === 'aktionsplan.html' && /ansicht=texte/.test(location.search)) seite = 'texte';
  var punkte = [
    { href: 'aktionsplan.html', text: 'Kampagne', aktiv: ['aktionsplan.html'] },
    { href: 'storyboard.html', text: 'Spot und Teaser', aktiv: ['storyboard.html', 'probe.html'] },
    { href: 'landingpage.html', text: 'Landingpage', aktiv: ['landingpage.html', 'variante-a.html', 'variante-b.html'] },
    { href: 'aktionsplan.html?ansicht=texte', text: 'Texte', aktiv: ['texte'] }
  ];
  // Seiten mit eigenem festen Kopf (Landingpage-Entwürfe): Leiste scrollt mit weg
  var mitKopf = /^variante-/.test(seite);
  var css = document.createElement('style');
  css.textContent =
    '#navi{' + (mitKopf ? 'position:relative;' : 'position:sticky;top:0;') + 'z-index:60;background:#fff;border-bottom:1px solid #dfe2e3;' +
    'box-shadow:0 2px 6px rgba(0,0,0,.05);font:15px/1.3 Roboto,system-ui,-apple-system,"Helvetica Neue",Arial,sans-serif}' +
    '#navi .etn-innen{max-width:1180px;margin:0 auto;padding:10px 24px;display:flex;align-items:center;gap:22px;overflow-x:auto;white-space:nowrap}' +
    '#navi a{color:#3d4548;text-decoration:none}#navi a:hover{color:#d51224}' +
    '#navi .etn-marke{font-weight:700;color:#d51224;margin-right:6px}' +
    '#navi .etn-haupt.etn-an{color:#d51224;font-weight:500;box-shadow:inset 0 -2px 0 #d51224;padding-bottom:3px}' +
    '@media print{#navi{display:none}}';
  document.head.appendChild(css);
  var nav = document.createElement('nav');
  nav.id = 'navi'; nav.setAttribute('aria-label', 'Kampagne Boxenwäsche');
  var innen = document.createElement('div'); innen.className = 'etn-innen';
  var marke = document.createElement('a'); marke.className = 'etn-marke'; marke.href = 'index.html'; marke.textContent = 'ETH Boxenwäsche';
  innen.appendChild(marke);
  punkte.forEach(function (p) {
    var a = document.createElement('a'); a.href = p.href; a.textContent = p.text;
    a.className = 'etn-haupt' + (p.aktiv.indexOf(seite) >= 0 ? ' etn-an' : '');
    innen.appendChild(a);
  });
  nav.appendChild(innen);
  document.body.insertBefore(nav, document.body.firstChild);
})();
