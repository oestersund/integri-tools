# Entwurfs-Editor (draft/_editor)

Wortlaut der Entwürfe unter `tools.integri.de/draft/…` direkt auf der Seite korrigieren, statt im Chat.
Gebaut am 21.12.2026. Stand und Lehren im Vault: `projekte/integri-tools/_brief.md`.

## Benutzen

1. Seite öffnen und `?bearbeiten=1` an die Adresse hängen, z. B. `https://tools.integri.de/draft/_probe/?bearbeiten=1`.
2. Beim ersten Mal den persönlichen Schlüssel eingeben. Er bleibt in diesem Browser gespeichert (localStorage von tools.integri.de).
3. Text anklicken und tippen. Enter schließt die Stelle ab, Esc setzt sie zurück. Geänderte Stellen sind gelb markiert.
4. Mit „Speichern“ gehen alle Änderungen der Seite als **ein Commit** nach `main`. Die Leiste meldet „Live“, sobald GitHub Pages
   neu gebaut hat (etwa eine Minute).

Bearbeitbar ist der Wortlaut von Überschriften, Absätzen, Listenpunkten, Knöpfen, Beschriftungen und kurzen Textkästen.
Fett, Links, Zeilenumbrüche, Bilder und Aufbau bleiben unverändert. Das läuft weiter über den Chat. Texte, die erst ein Skript auf der Seite
erzeugt, sind nicht anklickbar.

## Einbinden

Eine Zeile vor `</body>`:

```html
<script src="/draft/_editor/editor.js" defer></script>
```

Die Seite braucht `<meta charset="utf-8">`. Elemente, die ein eigenes Skript einfügt (Leisten, Zähler), bekommen `data-editor-aus`,
damit der Editor sie überspringt. Die ETH-Leiste `#navi` überspringt er von sich aus.

**Gebaute Seiten** (aus Quelldateien erzeugt, z. B. mit einem `bauen.py`) nennen ihre Quellen im Kopf:

```html
<meta name="entwurf-quelle" content="quelle/seite.html, quelle/teil-b.html">
```

Pfade gelten relativ zur Seite. Der Worker ändert dann im selben Commit die gebaute Datei, damit es sofort live ist, und die Quelldatei,
in der das Element wörtlich steht. Setzt das Bauprogramm den Inhalt über einen Platzhalter ein (`<h2>{{x}}</h2>`, Inhalt in einer
Teildatei), sucht der Worker jedes geänderte Textstück einzeln und ersetzt es nur, wenn es in den Quellen genau einmal vorkommt.
So ergibt der nächste Bau denselben Text (geprüft am 21.12. an der ETH-Landingpage: Neubau byte-gleich). Steht ein Text in mehreren Quellen oder setzt ihn das
Bauprogramm erst zusammen, lehnt der Worker ab, und die Stelle geht über den Chat.

**Gemeinsame Quelle, mehrere Seiten** (seit 21.12.2026, Wunsch Tilman): Ändert eine Änderung eine Quelldatei, die auch eine andere
Seite im selben Ordner im Kopf nennt (bei ETH: `quelle/seite.html` in Variante A und B), ändert der Worker diese Seite im selben Commit mit.
Texte aus einer Teildatei (`teil-a.html`, `teil-b.html`) bleiben bei ihrer Variante. Übertragen wird über die Stücke der Quelle zwischen
den `{{platzhaltern}}`; sie müssen in der anderen Seite in gleicher Reihenfolge stehen und das betroffene Stück genau einmal. Ist die andere
Seite veraltet (nicht neu gebaut), wird nichts gespeichert. Geprüft am 21.12.: alle Stellen beider Varianten geändert, Neubau beider Seiten byte-gleich.

## Regel für Sitzungen

**Vor jeder Änderung an einem Entwurf `git pull`.** Der Editor committet direkt auf `main`. Wer ohne Pull weiterarbeitet, überschreibt
Korrekturen oder bekommt beim Push einen Konflikt.

## Technik

| Teil | Ort |
|---|---|
| Skript im Browser | `draft/_editor/editor.js` |
| Worker `entwurf-editor` | Quelltext `draft/_editor/worker.js`, läuft auf `entwurf-editor.empty-unit-c43c.workers.dev` |
| Secrets einrichten | `bash draft/_editor/einrichten.sh github / schluessel / neu / pruefen` |
| Probe | `draft/_probe/index.html` |

- Das Skript holt den Quelltext der Seite und macht nur Stellen bearbeitbar, die genauso im Quelltext stehen. Es schickt je Element
  Name, Elementpfad, alten Wortlaut, Aufbau und die geänderten Textstücke zwischen den Tags.
- Der Worker findet das Element über Name plus Wortlaut. Steht der Text mehrmals da, entscheidet der Pfad. Er prüft den alten Wortlaut
  und den Aufbau und ersetzt nur Text zwischen Tags. Eingaben werden maskiert (`&`, `<`, `>`), Steuerzeichen entfernt. Danach prüft er,
  dass der Aufbau der Datei gleich geblieben ist. Passt etwas nicht, antwortet er mit 409, und nichts wird gespeichert.
- Commit über die Git-Data-API (Blob, Tree, Commit, Ref nur vorwärts). Kam zwischendurch ein anderer Commit, versucht er es einmal
  auf dem neuen Stand.
- Secrets am Worker: `GITHUB_TOKEN` (fein granuliert, nur `oestersund/integri-tools`, Contents: Read and write, Ablage
  `~/.integri-secrets/github_token_entwurf_editor`) und `SCHLUESSEL_INHABER` (Ablage `~/.integri-secrets/entwurf-editor-schluessel`).
  Deploy per curl mit `~/.integri-secrets/cloudflare_token_workers` (Skill `cloudflare-worker-deploy`). Beim neuen Hochladen
  `keep_bindings: ["secret_text"]` mitgeben und danach die Secrets-Liste abfragen.

## Stufe 2: Kunden (vorbereitet, nicht gebaut)

Ein Kundenschlüssel je Entwurfsordner, Secret `KUNDEN_SCHLUESSEL` =
`[{"hash": "<sha256 des Schlüssels>", "ordner": "draft/<kunde>/<entwurf>/", "name": "…"}]`. Der Worker kennt die Rolle `kunde`
schon. Er erlaubt nur Seiten im eigenen Ordner und antwortet derzeit mit 501. Zu bauen ist: eine KV-Bindung `VORSCHLAEGE`, in der
die Änderung im gleichen Format plus Basis-Commit abgelegt wird. Dazu kommen die Wege `/vorschlaege` (Liste für Tilman) und
`/uebernehmen` bzw. `/ablehnen`. Übernehmen nutzt dieselbe Funktion `anwendenAlle()`. In der Leiste zeigt Tilman dann offene
Vorschläge pro Seite.
