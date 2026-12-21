// Entwurfs-Editor (Worker „entwurf-editor“): schreibt Wortlaut-Änderungen aus tools.integri.de/draft/…?bearbeiten=1
// als EINEN Commit direkt in die HTML-Datei im Repo oestersund/integri-tools (Zweig main). GitHub Pages baut neu.
// Gegenstück im Browser: draft/_editor/editor.js. Anleitung: draft/_editor/README.md.
//
// Wege:
//   GET  /wer        Kopf X-Schluessel → { rolle, ordner }         (prüft nur den Schlüssel)
//   POST /speichern  Kopf X-Schluessel, JSON { datei, aenderungen: [...], name? } → { commit, zeit, geaendert }
//
// Eine Änderung beschreibt genau ein Element der Seite:
//   { tag, pfad, text, bau, luecken: [{ i, alt, neu }] }
//   tag    Elementname (p, h2, li, a, …)
//   pfad   Elementpfad im Quelltext, z. B. "html:0/body:0/section:3/div:0/h2:0" (n-tes Element gleichen Namens)
//   text   ganzer Wortlaut des Elements vorher (Leerraum zusammengefasst)
//   bau    Aufbau des Elements (verschachtelte Elementnamen), muss gleich bleiben: nur Wortlaut, kein Markup
//   luecken  Textstücke zwischen den Tags (Reihenfolge wie im Quelltext); i = Nummer, alt/neu = Wortlaut
// Gefunden wird das Element über Name + Wortlaut; der Pfad entscheidet zwischen gleichlautenden. Passt der Wortlaut
// nicht mehr (jemand hat die Datei inzwischen geändert) oder ist er nicht eindeutig, lehnt der Worker ab (409).
//
// Zugang (Stufe 1): Secret SCHLUESSEL_INHABER (Tilman). Stufe 2 (vorbereitet, nicht gebaut): Secret KUNDEN_SCHLUESSEL
//   = JSON [{ "hash": "<sha256 hex des Schlüssels>", "ordner": "draft/<kunde>/<entwurf>/", "name": "…" }].
//   Ein Kundenschlüssel darf nur in seinem Ordner und speichert nicht ins Repo, sondern als Vorschlag (gleiches Format
//   wie oben, dazu basis-Commit), den Tilman übernimmt oder ablehnt. Dafür fehlt noch: KV-Bindung VORSCHLAEGE,
//   Wege /vorschlaege und /uebernehmen. anwenden() bleibt dieselbe Funktion.
// Secret GITHUB_TOKEN: fein granulierter Token nur für oestersund/integri-tools, Contents: Read and write.

const REPO = 'oestersund/integri-tools';
const ZWEIG = 'main';
const HERKUNFT = ['https://tools.integri.de'];
const MAX_ELEMENTE = 80;
const MAX_LAENGE = 3000;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') || '';
    const cors = HERKUNFT.includes(origin)
      ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'Content-Type, X-Schluessel', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Max-Age': '600', Vary: 'Origin' }
      : {};
    const antwort = (daten, status = 200) => new Response(JSON.stringify(daten), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...cors } });

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (url.pathname === '/') return new Response('Entwurfs-Editor für tools.integri.de/draft/', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

    const wer = await werIstDas(request, env);
    if (url.pathname === '/wer' && request.method === 'GET') {
      if (!wer) return antwort({ fehler: 'Schlüssel ungültig' }, 401);
      return antwort({ rolle: wer.rolle, ordner: wer.ordner || null, bereit: Boolean(env.GITHUB_TOKEN) });
    }
    if (url.pathname === '/speichern' && request.method === 'POST') {
      if (origin && !HERKUNFT.includes(origin)) return antwort({ fehler: 'Fremde Herkunft' }, 403);
      if (!wer) return antwort({ fehler: 'Schlüssel ungültig' }, 401);
      if (!(request.headers.get('Content-Type') || '').includes('application/json')) return antwort({ fehler: 'JSON erwartet' }, 415);
      if (Number(request.headers.get('Content-Length') || 0) > 300000) return antwort({ fehler: 'Zu groß' }, 413);
      let eingabe;
      try { eingabe = await request.json(); } catch { return antwort({ fehler: 'Ungültiges JSON' }, 400); }
      const geprueft = pruefeEingabe(eingabe);
      if (geprueft.fehler) return antwort({ fehler: geprueft.fehler }, 400);
      if (wer.ordner && !geprueft.datei.startsWith(wer.ordner)) return antwort({ fehler: 'Diese Seite gehört nicht zu Ihrem Entwurf' }, 403);
      if (wer.rolle !== 'inhaber') return antwort({ fehler: 'Vorschläge sind noch nicht eingerichtet (Stufe 2)' }, 501);
      if (!env.GITHUB_TOKEN) return antwort({ fehler: 'Speichern ist noch nicht eingerichtet (GITHUB_TOKEN fehlt)' }, 503);
      try {
        return antwort(await speichern(env, geprueft, wer));
      } catch (e) {
        if (e.konflikt) return antwort({ fehler: e.message, konflikt: e.konflikt }, 409);
        if (e.eingabe) return antwort({ fehler: e.message }, 400);
        console.log('speichern', e.message);
        return antwort({ fehler: 'Speichern fehlgeschlagen: ' + e.message }, 502);
      }
    }
    return antwort({ fehler: 'Nicht gefunden' }, 404);
  },
};

// ---------- Zugang ----------

async function sha256(text) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function gleich(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
async function werIstDas(request, env) {
  const s = (request.headers.get('X-Schluessel') || '').trim();
  if (s.length < 20 || s.length > 200) return null;
  const h = await sha256(s);
  if (env.SCHLUESSEL_INHABER && gleich(h, await sha256(env.SCHLUESSEL_INHABER.trim()))) return { rolle: 'inhaber' };
  if (env.KUNDEN_SCHLUESSEL) {
    try {
      for (const k of JSON.parse(env.KUNDEN_SCHLUESSEL)) {
        if (k && typeof k.hash === 'string' && typeof k.ordner === 'string' && gleich(h, k.hash.toLowerCase())) {
          return { rolle: 'kunde', ordner: k.ordner, name: k.name || '' };
        }
      }
    } catch { /* ungültige Liste: kein Kundenzugang */ }
  }
  return null;
}

// ---------- Eingabe ----------

function dateiAusPfad(p) {
  let d = String(p || '');
  try { d = decodeURIComponent(d); } catch { return null; }
  d = d.replace(/^\/+/, '');
  if (d.endsWith('/')) d += 'index.html';
  else if (!/\.[a-z0-9]+$/i.test(d.split('/').pop())) d += '.html';
  if (!/^draft\/[A-Za-z0-9_][A-Za-z0-9_.-]*(\/[A-Za-z0-9_][A-Za-z0-9_.-]*)*\.html$/.test(d)) return null;
  if (d.includes('..') || d.startsWith('draft/_editor/')) return null;
  return d;
}

function bereinige(s) {
  // Steuerzeichen raus, Leerraum zusammenfassen (Zeilenumbrüche gibt es im Wortlaut nicht, Markup wird beim Schreiben maskiert)
  return String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200D\u2028\u2029\uFEFF]/g, '').replace(/[ \t\n\r\f]+/g, ' ');
}

function pruefeEingabe(e) {
  if (!e || typeof e !== 'object') return { fehler: 'Ungültige Eingabe' };
  const datei = dateiAusPfad(e.datei);
  if (!datei) return { fehler: 'Ungültige Datei' };
  const liste = e.aenderungen;
  if (!Array.isArray(liste) || !liste.length) return { fehler: 'Keine Änderungen' };
  if (liste.length > MAX_ELEMENTE) return { fehler: `Höchstens ${MAX_ELEMENTE} Stellen auf einmal` };
  const aenderungen = [];
  for (const a of liste) {
    if (!a || typeof a.tag !== 'string' || !/^[a-z][a-z0-9]{0,15}$/.test(a.tag)) return { fehler: 'Ungültiges Element' };
    if (typeof a.pfad !== 'string' || a.pfad.length > 600 || !/^[a-z0-9]+:\d+(\/[a-z0-9]+:\d+)*$/.test(a.pfad)) return { fehler: 'Ungültiger Pfad' };
    if (typeof a.text !== 'string' || a.text.length > MAX_LAENGE * 4) return { fehler: 'Ungültiger Text' };
    if (typeof a.bau !== 'string' || a.bau.length > 2000) return { fehler: 'Ungültiger Aufbau' };
    if (!Array.isArray(a.luecken) || !a.luecken.length || a.luecken.length > 200) return { fehler: 'Ungültige Textstücke' };
    const luecken = [];
    for (const l of a.luecken) {
      if (!l || !Number.isInteger(l.i) || l.i < 0 || l.i > 500 || typeof l.alt !== 'string' || typeof l.neu !== 'string') return { fehler: 'Ungültiges Textstück' };
      const neu = bereinige(l.neu);
      if (neu.length > MAX_LAENGE) return { fehler: 'Text zu lang' };
      if (bereinige(l.alt) !== neu) luecken.push({ i: l.i, alt: bereinige(l.alt), neu });
    }
    if (luecken.length) aenderungen.push({ tag: a.tag, pfad: a.pfad, text: bereinige(a.text).trim(), bau: a.bau, luecken });
  }
  if (!aenderungen.length) return { fehler: 'Nichts geändert' };
  const name = typeof e.name === 'string' ? bereinige(e.name).trim().slice(0, 60) : '';
  return { datei, aenderungen, name };
}

// ---------- HTML lesen (klein, genügt für die handgeschriebenen Entwürfe) ----------

const LEER = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
const ROH = new Set(['script', 'style', 'textarea', 'title']);
const SCHLIESST_P = new Set(['address', 'article', 'aside', 'blockquote', 'details', 'div', 'dl', 'fieldset', 'figcaption', 'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'main', 'menu', 'nav', 'ol', 'p', 'pre', 'section', 'table', 'ul']);
const GESCHWISTER = { li: ['li'], dt: ['dt', 'dd'], dd: ['dt', 'dd'], tr: ['tr'], td: ['td', 'th'], th: ['td', 'th'], option: ['option'] };

function lese(html) {
  const wurzel = { tag: '#wurzel', kinder: [], innerStart: 0, innerEnd: html.length };
  const stapel = [wurzel];
  const oben = () => stapel[stapel.length - 1];
  const schliesse = (bis, pos) => { while (stapel.length > 1) { const k = stapel.pop(); k.innerEnd = k.innerEnd ?? pos; k.end = k.end ?? pos; if (k === bis) break; } };
  // benachbarte Textstücke (etwa um ein loses „<“) zu einem zusammenfassen
  const textDazu = (a, b) => { const k = oben().kinder; const l = k[k.length - 1]; if (l && l.text && l.end === a) l.end = b; else k.push({ text: true, start: a, end: b }); };
  let i = 0;
  const n = html.length;
  while (i < n) {
    const lt = html.indexOf('<', i);
    const textEnde = lt < 0 ? n : lt;
    if (textEnde > i) { textDazu(i, textEnde); i = textEnde; continue; }
    if (html.startsWith('<!--', i)) {
      const e = html.indexOf('-->', i + 4);
      const ende = e < 0 ? n : e + 3;
      oben().kinder.push({ kommentar: true, start: i, end: ende }); i = ende; continue;
    }
    const c = html[i + 1] || '';
    if (c === '!' || c === '?') { const e = html.indexOf('>', i); i = e < 0 ? n : e + 1; continue; }
    if (c === '/') {
      const m = /^<\/([A-Za-z][A-Za-z0-9-]*)[^>]*>/.exec(html.slice(i, i + 100));
      if (!m) { textDazu(i, i + 1); i += 1; continue; }
      const tag = m[1].toLowerCase();
      let k = stapel.length - 1;
      while (k > 0 && stapel[k].tag !== tag) k--;
      if (k > 0) {
        const ziel = stapel[k];
        while (stapel.length - 1 > k) { const x = stapel.pop(); x.innerEnd = i; x.end = i; }
        stapel.pop(); ziel.innerEnd = i; ziel.end = i + m[0].length;
      }
      i += m[0].length; continue;
    }
    if (!/[A-Za-z]/.test(c)) { textDazu(i, i + 1); i += 1; continue; }
    // Starttag: Name, dann bis zum ">" außerhalb von Anführungszeichen
    let j = i + 1;
    while (j < n && /[A-Za-z0-9-]/.test(html[j])) j++;
    const tag = html.slice(i + 1, j).toLowerCase();
    let q = '';
    while (j < n) {
      const ch = html[j];
      if (q) { if (ch === q) q = ''; j++; continue; }
      if (ch === '"' || ch === "'") { q = ch; j++; continue; }
      if (ch === '>') break;
      j++;
    }
    const selbst = html[j - 1] === '/';
    const ende = Math.min(j + 1, n);
    const geschwister = GESCHWISTER[tag];
    if (geschwister && geschwister.includes(oben().tag)) schliesse(oben(), i);
    if (SCHLIESST_P.has(tag) && oben().tag === 'p') schliesse(oben(), i);
    const knoten = { tag, start: i, innerStart: ende, kinder: [], attr: html.slice(i + 1 + tag.length, j) };
    oben().kinder.push(knoten);
    if (LEER.has(tag) || selbst) { knoten.innerEnd = ende; knoten.end = ende; i = ende; continue; }
    if (ROH.has(tag)) {
      const rest = html.slice(ende).search(new RegExp('</' + tag + '\\s*>', 'i'));
      const innerEnd = rest < 0 ? n : ende + rest;
      knoten.innerEnd = innerEnd;
      const zu = rest < 0 ? n : html.indexOf('>', innerEnd) + 1;
      knoten.end = zu; knoten.roh = true; i = zu; continue;
    }
    stapel.push(knoten);
    i = ende;
  }
  schliesse(wurzel, n);
  return wurzel;
}

// Elementkinder; tbody ist durchsichtig (der Browser ergänzt es, der Quelltext oft nicht)
function elementKinder(k) {
  const aus = [];
  for (const c of k.kinder || []) {
    if (!c.tag) continue;
    if (c.tag === 'tbody') aus.push(...elementKinder(c)); else aus.push(c);
  }
  return aus;
}

function allePfade(wurzel) {
  const liste = [];
  const geh = (k, pfad) => {
    const zaehler = {};
    for (const c of elementKinder(k)) {
      const nr = zaehler[c.tag] = (zaehler[c.tag] ?? -1) + 1;
      const p = (pfad ? pfad + '/' : '') + c.tag + ':' + nr;
      liste.push({ knoten: c, pfad: p });
      if (!c.roh) geh(c, p);
    }
  };
  geh(wurzel, '');
  return liste;
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', shy: '\u00ad', ndash: '–', mdash: '—', hellip: '…', laquo: '«', raquo: '»', bdquo: '„', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', sbquo: '‚', euro: '€', copy: '©', reg: '®', trade: '™', auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß', middot: '·', bull: '•', times: '×', deg: '°', eacute: 'é', egrave: 'è', agrave: 'à', aacute: 'á', ccedil: 'ç', rarr: '→', larr: '←', harr: '↔', uarr: '↑', darr: '↓', check: '✓', thinsp: '\u2009', ensp: '\u2002', emsp: '\u2003', zwnj: '\u200c', zwj: '\u200d', sect: '§', para: '¶', plusmn: '±', frac12: '½', frac14: '¼', frac34: '¾', sup2: '²', sup3: '³', micro: 'µ', larrow: '←', minus: '−', prime: '′', Prime: '″', star: '☆', hearts: '♥' };
function dekodiere(s) {
  let unbekannt = false;
  const t = s.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (m, e) => {
    if (e[0] === '#') { const cp = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); try { return String.fromCodePoint(cp); } catch { unbekannt = true; return m; } }
    if (e in ENT) return ENT[e];
    unbekannt = true; return m;
  });
  return { text: t.replace(/\r\n?/g, '\n'), unbekannt };
}
const fasse = (s) => s.replace(/[ \t\n\r\f]+/g, ' ');

// Textstücke zwischen den Tags, in Quelltext-Reihenfolge (wie gaps() in editor.js)
function luecken(html, el) {
  const aus = [];
  let cur = { pos: el.innerStart, teile: [], kommentar: false };
  const geh = (k) => {
    for (const c of k.kinder) {
      if (c.text) cur.teile.push(c);
      else if (c.kommentar) cur.kommentar = true;
      else if (c.tag) {
        aus.push(cur);
        if (!LEER.has(c.tag) && !c.roh) { cur = { pos: c.innerStart, teile: [], kommentar: false }; geh(c); aus.push(cur); }
        cur = { pos: c.end, teile: [], kommentar: false };
      }
    }
  };
  geh(el);
  aus.push(cur);
  for (const l of aus) {
    const roh = l.teile.map((t) => html.slice(t.start, t.end)).join('');
    const d = dekodiere(roh);
    l.roh = roh; l.text = d.text; l.unbekannt = d.unbekannt;
  }
  return aus;
}
function bau(el) {
  return elementKinder(el).map((c) => c.tag + (LEER.has(c.tag) || c.roh ? '' : '(' + bau(c) + ')')).join(',');
}
function maskiere(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\u00a0/g, '&nbsp;');
}

// Gebaute Seiten (Tilman 21.12., ETH-Landingpage aus gemeinsamer Quelle): Die Seite nennt ihre Quelldateien im Kopf,
//   <meta name="entwurf-quelle" content="quelle/seite.html, quelle/teil-b.html">  (Pfade relativ zur Seite)
// Dann ändert derselbe Commit die gebaute Datei (sofort live) und die Quelldatei, in der das Element wörtlich steht,
// damit der nächste Bau denselben Text ergibt. Steht es dort nicht wörtlich oder nicht eindeutig, wird abgelehnt.
function quellenAus(html, datei) {
  const kopf = html.slice(0, Math.max(0, html.search(/<body[\s>]/i)) || 20000);
  const m = /<meta\s[^>]*name=["']entwurf-quelle["'][^>]*>/i.exec(kopf);
  if (!m) return [];
  const c = /content=["']([^"']*)["']/i.exec(m[0]);
  if (!c) return [];
  const ordner = datei.slice(0, datei.lastIndexOf('/') + 1);
  const aus = [];
  for (const teil of c[1].split(',').map((x) => x.trim()).filter(Boolean)) {
    const d = dateiAusPfad('/' + ordner + teil.replace(/^\.\//, ''));
    if (!d || d === datei) throw Object.assign(new Error(`Ungültige Quelle im Kopf der Seite: ${teil}`), { eingabe: true });
    if (!aus.includes(d)) aus.push(d);
  }
  if (aus.length > 8) throw Object.assign(new Error('Zu viele Quelldateien'), { eingabe: true });
  return aus;
}

// Rückfallweg für Quellen mit Platzhaltern (z. B. <h2>{{beweis_ueberschrift}}</h2>, Inhalt in teil-b.html): steht das Element
// nicht als Ganzes in einer Quelle, wird jedes geänderte Textstück einzeln gesucht. Es muss in allen Quellen zusammen genau
// einmal als ganzer Textknoten vorkommen (Leerraum am Rand egal); ersetzt wird nur sein Kern.
function textknoten(doc) {
  const aus = [];
  const geh = (k) => { for (const c of k.kinder || []) { if (c.text) aus.push(c); else if (c.tag && !c.roh) geh(c); } };
  geh(doc.wurzel);
  return aus;
}
function stueckweise(qDocs, a, kurz) {
  const liste = [];
  for (const l of a.luecken) {
    const alt = l.alt.trim(), neu = l.neu.trim();
    if (!alt || !neu) throw fehler(`„${kurz}“: In gebauten Seiten lässt sich ein Textstück nicht leeren oder neu anlegen, bitte im Chat ändern`, 'eingabe');
    const funde = [];
    for (const q of qDocs) for (const t of q.texte) {
      const roh = q.html.slice(t.start, t.end);
      const d = dekodiere(roh);
      if (!d.unbekannt && fasse(d.text).trim() === alt) funde.push({ q, t, roh });
    }
    if (funde.length !== 1) {
      throw fehler(funde.length
        ? `„${kurz}“ steht in den Quelldateien mehrfach und ist nicht eindeutig zuzuordnen, bitte im Chat ändern`
        : `„${kurz}“ steht so nicht in den Quelldateien (vom Bauprogramm zusammengesetzt?), bitte im Chat ändern`, 'eingabe');
    }
    const f = funde[0];
    const vorn = /^[ \t\n\r\f]*/.exec(f.roh)[0], hinten = /[ \t\n\r\f]*$/.exec(f.roh)[0];
    liste.push({ q: f.q, start: f.t.start, end: f.t.end, text: vorn + maskiere(neu) + hinten });
  }
  return liste;
}

const fehler = (text, art = 'konflikt', a = null) => Object.assign(new Error(text), art === 'konflikt' ? { konflikt: a ? { tag: a.tag, text: a.text } : {} } : { eingabe: true });

function kandidaten(html, pfade, a) {
  const aus = [];
  for (const e of pfade) {
    if (e.knoten.tag !== a.tag || e.knoten.roh) continue;
    const ls = luecken(html, e.knoten);
    if (fasse(ls.map((l) => l.text).join('')).trim() === a.text) aus.push({ ...e, ls });
  }
  return aus;
}

function ersatzFuer(t, a, kurz, wo) {
  const liste = [];
  for (const l of a.luecken) {
    const q = t.ls[l.i];
    if (!q) throw fehler(`„${kurz}“: Textstück fehlt${wo}`, 'konflikt', a);
    if (fasse(q.text) !== l.alt) throw fehler(`„${kurz}“ wurde inzwischen geändert${wo}`, 'konflikt', a);
    if (q.kommentar || q.teile.length > 1 || q.unbekannt) throw fehler(`„${kurz}“: diese Stelle bitte im Chat ändern (Kommentar oder Sonderzeichen im Quelltext${wo})`, 'eingabe');
    const kern = l.neu.trim();
    const vorn = /^[ \t\n\r\f]*/.exec(q.roh)[0];
    const hinten = q.roh.trim() ? /[ \t\n\r\f]*$/.exec(q.roh)[0] : '';
    const neuRoh = kern
      ? (l.neu.startsWith(' ') ? vorn || ' ' : '') + maskiere(kern) + (l.neu.endsWith(' ') ? hinten || ' ' : '')
      : (l.neu ? vorn || ' ' : '');
    const start = q.teile.length ? q.teile[0].start : q.pos;
    const end = q.teile.length ? q.teile[0].end : q.pos;
    liste.push({ start, end, text: neuRoh });
  }
  return liste;
}

function ersetzeAlle(html, ersatz, name) {
  ersatz.sort((x, y) => y.start - x.start);
  for (let k = 1; k < ersatz.length; k++) if (ersatz[k].end > ersatz[k - 1].start) throw fehler('Zwei Änderungen überschneiden sich', 'eingabe');
  let text = html;
  for (const e of ersatz) text = text.slice(0, e.start) + e.text + text.slice(e.end);
  // Kontrolle: Aufbau der Datei unverändert (gleiche Elemente in gleicher Reihenfolge)
  const vorher = allePfade(lese(html)).map((e) => e.pfad).join('|');
  const nachher = allePfade(lese(text)).map((e) => e.pfad).join('|');
  if (vorher !== nachher) throw new Error(`Kontrolle fehlgeschlagen: Aufbau von ${name} hätte sich geändert, nichts gespeichert`);
  return text;
}

// Änderungen anwenden. html = ausgelieferte Datei; quellen = { "draft/…/quelle/seite.html": text, … } (leer bei Handseiten).
// Ergebnis: { "<datei>": neuer Text } für alle geänderten Dateien; der Schlüssel "" steht für die ausgelieferte Datei.
function anwendenAlle(html, aenderungen, quellen = {}) { return anwendenMit(html, aenderungen, quellen).dateien; }
function anwendenMit(html, aenderungen, quellen = {}) {
  if (!/<meta[^>]+charset=["']?utf-8/i.test(html.slice(0, 5000))) throw fehler('Die Seite ist nicht als UTF-8 ausgezeichnet', 'eingabe');
  const pfade = allePfade(lese(html));
  const qDocs = Object.entries(quellen).map(([d, t]) => { const wurzel = lese(t); const doc = { datei: d, html: t, wurzel, pfade: allePfade(wurzel), ersatz: [] }; doc.texte = textknoten(doc); return doc; });
  const ersatz = [];
  const benutzt = new Set();
  for (const a of aenderungen) {
    const kurz = a.text.length > 50 ? a.text.slice(0, 47) + '…' : a.text;
    const alle = kandidaten(html, pfade, a);
    let treffer = alle.filter((k) => k.pfad === a.pfad);
    if (!treffer.length && alle.length === 1) treffer = alle;
    if (treffer.length !== 1) throw fehler(alle.length ? `„${kurz}“ steht mehrfach auf der Seite und ist nicht eindeutig` : `„${kurz}“ steht so nicht mehr in der Datei (inzwischen geändert?)`, 'konflikt', a);
    const t = treffer[0];
    if (benutzt.has(t.knoten.start)) throw fehler(`„${kurz}“ ist zweimal geändert`, 'eingabe');
    benutzt.add(t.knoten.start);
    if (bau(t.knoten) !== a.bau) throw fehler(`„${kurz}“: Aufbau weicht ab, bitte Seite neu laden`, 'konflikt', a);
    ersatz.push(...ersatzFuer(t, a, kurz, ''));
    if (!qDocs.length) continue;
    // Gleiches Element in den Quellen: Name, Wortlaut und Aufbau gleich. Eindeutig, oder alle in einer Quelle in gleicher Zahl
    // wie in der gebauten Seite (dann das n-te).
    const gleiche = alle.filter((k) => bau(k.knoten) === a.bau);
    const nr = gleiche.indexOf(t);
    const inQuellen = [];
    for (const q of qDocs) for (const k of kandidaten(q.html, q.pfade, a)) if (bau(k.knoten) === a.bau) inQuellen.push({ q, k });
    let ziel = null;
    if (inQuellen.length === 1) ziel = inQuellen[0];
    else if (inQuellen.length > 1 && inQuellen.every((x) => x.q === inQuellen[0].q) && inQuellen.length === gleiche.length) ziel = inQuellen[nr];
    if (ziel) {
      const schluessel = ziel.q.datei + '@' + ziel.k.knoten.start;
      if (benutzt.has(schluessel)) throw fehler(`„${kurz}“ ist in der Quelle zweimal getroffen`, 'eingabe');
      benutzt.add(schluessel);
      ziel.q.ersatz.push(...ersatzFuer(ziel.k, a, kurz, ' in ' + ziel.q.datei.split('/').pop()));
      continue;
    }
    if (inQuellen.length > 1) throw fehler(`„${kurz}“ steht in den Quelldateien mehrfach und ist nicht eindeutig zuzuordnen, bitte im Chat ändern`, 'eingabe');
    for (const e of stueckweise(qDocs, a, kurz)) {
      const schluessel = e.q.datei + '@t' + e.start;
      if (benutzt.has(schluessel)) throw fehler(`„${kurz}“ ist in der Quelle zweimal getroffen`, 'eingabe');
      benutzt.add(schluessel);
      e.q.ersatz.push({ start: e.start, end: e.end, text: e.text });
    }
  }
  const aus = { '': ersetzeAlle(html, ersatz, 'der Seite') };
  const quellErsatz = {};
  for (const q of qDocs) if (q.ersatz.length) {
    quellErsatz[q.datei] = q.ersatz.map((e) => ({ ...e }));
    aus[q.datei] = ersetzeAlle(q.html, q.ersatz, q.datei.split('/').pop());
  }
  return { dateien: aus, quellErsatz };
}

// Geschwisterseiten (Tilman 21.12.: „Wenn wir auf Version A was ändern, dass es in Version B auch geändert wird, wenn es in dem
// unteren Bereich ist, der identisch sein soll.“): Ändert eine Änderung eine Quelldatei, die auch eine andere gebaute Seite im
// selben Ordner im Kopf nennt, wird diese Seite im selben Commit mitgeändert. Das Bauprogramm setzt {{platzhalter}} ein; die
// Stücke der Quelle zwischen den Platzhaltern stehen also wörtlich und in derselben Reihenfolge in der gebauten Seite. Jede
// Ersetzung in der Quelle wird über ihr Stück in die Geschwisterseite übertragen. Das Stück muss dort genau einmal vorkommen.
function mitziehen(qAlt, qErsatz, seite, name) {
  const stuecke = [];
  const re = /\{\{\w+\}\}/g;
  let vor = 0, m;
  while ((m = re.exec(qAlt))) { stuecke.push({ start: vor, end: m.index }); vor = m.index + m[0].length; }
  stuecke.push({ start: vor, end: qAlt.length });
  // Reihenfolge prüfen: alle Stücke der Reihe nach in der Seite, erstes am Anfang, letztes am Ende
  let pos = 0;
  for (const [k, st] of stuecke.entries()) {
    const text = qAlt.slice(st.start, st.end);
    const wo = text ? seite.indexOf(text, pos) : pos;
    if (wo < 0 || (k === 0 && wo !== 0)) throw fehler(`${name} passt nicht mehr zur Quelle (neu bauen?), nichts gespeichert`, 'eingabe');
    st.in = wo; pos = wo + text.length;
  }
  if (pos !== seite.length && qAlt.slice(stuecke.at(-1).start)) throw fehler(`${name} passt nicht mehr zur Quelle (neu bauen?), nichts gespeichert`, 'eingabe');
  const ersatz = [];
  for (const e of qErsatz) {
    const st = stuecke.find((x) => e.start >= x.start && e.end <= x.end);
    if (!st) throw fehler(`Eine Änderung berührt einen Platzhalter der Quelle; ${name} bitte neu bauen`, 'eingabe');
    const text = qAlt.slice(st.start, st.end);
    if (seite.indexOf(text) !== st.in || seite.indexOf(text, st.in + 1) >= 0) throw fehler(`Die Stelle ist in ${name} nicht eindeutig zu finden; bitte neu bauen`, 'eingabe');
    ersatz.push({ start: st.in + e.start - st.start, end: st.in + e.end - st.start, text: e.text });
  }
  return ersetzeAlle(seite, ersatz, name);
}
function anwenden(html, aenderungen) { return anwendenAlle(html, aenderungen)['']; }

// ---------- GitHub: ein Commit, nur vorwärts ----------

async function speichern(env, { datei, aenderungen, name }, wer) {
  const api = env.GITHUB_API || 'https://api.github.com';
  const gh = async (pfad, opt = {}, roh = false) => {
    const r = await fetch(api + pfad, {
      ...opt,
      headers: {
        Authorization: `Bearer ${env.GITHUB_TOKEN}`, Accept: roh ? 'application/vnd.github.raw' : 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'integri-entwurf-editor', 'Content-Type': 'application/json',
      },
    });
    if (roh) return { status: r.status, text: r.status === 200 ? await r.text() : '' };
    return { status: r.status, daten: await r.json().catch(() => ({})) };
  };
  for (let versuch = 0; versuch < 2; versuch++) {
    const ref = await gh(`/repos/${REPO}/git/ref/heads/${ZWEIG}`);
    if (ref.status !== 200) throw new Error(`Zweig nicht lesbar (${ref.status})`);
    const basis = ref.daten.object.sha;
    const commit = await gh(`/repos/${REPO}/git/commits/${basis}`);
    if (commit.status !== 200) throw new Error(`Commit nicht lesbar (${commit.status})`);
    const inhalt = await gh(`/repos/${REPO}/contents/${datei.split('/').map(encodeURIComponent).join('/')}?ref=${basis}`, {}, true);
    if (inhalt.status === 404) throw Object.assign(new Error(`${datei} gibt es im Repo nicht`), { eingabe: true });
    if (inhalt.status !== 200) throw new Error(`Datei nicht lesbar (${inhalt.status})`);
    const quellen = {};
    for (const q of quellenAus(inhalt.text, datei)) {
      const r = await gh(`/repos/${REPO}/contents/${q.split('/').map(encodeURIComponent).join('/')}?ref=${basis}`, {}, true);
      if (r.status !== 200) throw Object.assign(new Error(`Quelldatei ${q} nicht lesbar (${r.status})`), { eingabe: true });
      quellen[q] = r.text;
    }
    const { dateien: ergebnis, quellErsatz } = anwendenMit(inhalt.text, aenderungen, quellen);
    // Geschwisterseiten im selben Ordner, die eine geänderte Quelle nennen, mitändern
    if (Object.keys(quellErsatz).length) {
      const ordner = datei.slice(0, datei.lastIndexOf('/'));
      const liste = await gh(`/repos/${REPO}/contents/${ordner.split('/').map(encodeURIComponent).join('/')}?ref=${basis}`);
      if (liste.status !== 200 || !Array.isArray(liste.daten)) throw new Error(`Ordner nicht lesbar (${liste.status})`);
      const seiten = liste.daten.filter((f) => f.type === 'file' && /\.html$/i.test(f.name) && f.path !== datei).slice(0, 20);
      for (const f of seiten) {
        const r = await gh(`/repos/${REPO}/contents/${f.path.split('/').map(encodeURIComponent).join('/')}?ref=${basis}`, {}, true);
        if (r.status !== 200) throw new Error(`${f.path} nicht lesbar (${r.status})`);
        let nennt = [];
        try { nennt = quellenAus(r.text, f.path); } catch { continue; } // fremde Seite mit kaputtem Kopf: nicht anfassen
        let text = r.text;
        for (const [q, ersatz] of Object.entries(quellErsatz)) if (nennt.includes(q)) text = mitziehen(quellen[q], ersatz, text, f.name);
        if (text !== r.text) ergebnis[f.path] = text;
      }
    }
    const baum = [];
    for (const [d, text] of Object.entries(ergebnis)) {
      const blob = await gh(`/repos/${REPO}/git/blobs`, { method: 'POST', body: JSON.stringify({ content: text, encoding: 'utf-8' }) });
      if (blob.status !== 201) throw new Error(`Blob (${blob.status})`);
      baum.push({ path: d || datei, mode: '100644', type: 'blob', sha: blob.daten.sha });
    }
    const tree = await gh(`/repos/${REPO}/git/trees`, { method: 'POST', body: JSON.stringify({ base_tree: commit.daten.tree.sha, tree: baum }) });
    if (tree.status !== 201) throw new Error(`Tree (${tree.status})`);
    const neuCommit = await gh(`/repos/${REPO}/git/commits`, { method: 'POST', body: JSON.stringify({ message: commitText(datei, aenderungen, wer, name, baum.map((b) => b.path)), tree: tree.daten.sha, parents: [basis] }) });
    if (neuCommit.status !== 201) throw new Error(`Commit (${neuCommit.status})`);
    const vor = await gh(`/repos/${REPO}/git/refs/heads/${ZWEIG}`, { method: 'PATCH', body: JSON.stringify({ sha: neuCommit.daten.sha, force: false }) });
    if (vor.status === 200) return { commit: neuCommit.daten.sha, zeit: (neuCommit.daten.committer || {}).date || new Date().toISOString(), geaendert: aenderungen.length, datei, dateien: baum.map((b) => b.path) };
    if (vor.status !== 422) throw new Error(`Zweig nicht aktualisiert (${vor.status})`);
    // 422: inzwischen kam ein anderer Commit; einmal auf dem neuen Stand wiederholen (prüft den Wortlaut erneut)
  }
  throw new Error('Das Repo hat sich zweimal hintereinander geändert, bitte noch einmal speichern');
}

function commitText(datei, aenderungen, wer, name, dateien = [datei]) {
  const kurz = (s) => (s.length > 60 ? s.slice(0, 57) + '…' : s);
  const zeilen = [];
  for (const a of aenderungen) for (const l of a.luecken) zeilen.push(`- ${a.tag}: „${kurz(l.alt.trim())}“ → „${kurz(l.neu.trim())}“`);
  const seite = datei.replace(/^draft\//, '');
  return `Entwurf auf der Seite geändert: ${seite} (${zeilen.length})\n\n${zeilen.join('\n')}\n\n${dateien.length > 1 ? 'Dateien: ' + dateien.join(', ') + '\n' : ''}Geändert-über: Entwurfs-Editor (?bearbeiten=1)\nGeändert-von: ${wer.rolle}${name ? ' · ' + name : ''}`;
}
