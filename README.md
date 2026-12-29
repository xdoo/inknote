# Inknote

**Free, open-source handwritten notes for iPad + Apple Pencil, phones and desktop — like Notability.**
Works offline, installs to your home screen, and syncs automatically across all your devices.

**Live app:** https://inknote.pages.dev

![Inknote icon](public/icons/icon-192.png)

## Features

**Writing (tuned for Apple Pencil)**
- Smooth, pressure-sensitive ink: curve-fitted strokes, smoothed pressure, no redraw lag, saving never runs while the pen is down
- Pen styles: fountain, ballpoint, **calligraphy**, **pencil**, dashed, dotted · highlighter (under the ink, optional straight lines) · laser pointer
- **Favourite pens**: save any pen / highlighter / tape with ★ and switch in one tap
- **Toolbox** (like Notability): **Zoom window** (write big in a magnified panel, it lands small on the page, auto-advances), **Tape** (cover answers and tap to peek — quiz yourself), **Ruler** (draw along its edge at any angle, snaps to 15°), Laser, emoji **Stickers**, **Sticky notes**, **Find in note**, **Eyedropper**
- Shapes can be filled; page bookmarks; go to page; lock a note (read only)
- **Notability-style layout**: centred tools with a floating style tray
- **Side by side (multi-note)**: open two notes next to each other, copy & paste between them
- **Quick notes** (typed, like Google Keep): checklists, bullets, numbered lists; every line works out its maths (`120+80` → 200, `Rice 2 x 60 =` → 120), lists of prices get a **total** (Bangla digits and ৳ / tk / টাকা understood), suggestions above the keyboard
- **Google Drive**: save any note to Drive (quick notes as Google Docs, handwritten notes as PDF) and back up / restore all notes
- **Calculator** (basic & scientific): live answer while you type, history, copy, add the result to the page
- **Study timer** (focus / break sessions) and **Tape quiz** (reveal covered answers one by one)
- Palm rejection: once a Pencil is used, fingers only scroll and zoom (Auto / On / Off)
- Notability-style eraser: **precise**, **whole stroke**, or **highlighter only** — and it jumps back to your pen after erasing
- Stylus eraser end / eraser button supported
- Draw & hold → perfect line, circle, ellipse, rectangle, triangle, polygon
- Lasso: move, resize from any corner, **rotate**, recolour, bring to front/back, duplicate, copy/cut/paste, delete — the selection lifts off the page and follows your finger smoothly, and can be dropped onto another page
- **Dark / light pages** in one tap: black ink shows white on dark paper and white ink shows black on light paper; other colours never change
- Text boxes with **any Google Font** (1,700+ incl. Bangla), bold/italic/underline, alignment, your own .ttf/.otf — drag a text box (text tool or the grip while typing) to move it, drag its edge to change the width
- Pictures: tap one to get its options — **sticker** (die-cut white border + shadow), crop, rotate, flip, copy, duplicate, front/back, delete; drag to move, corners to resize
- Insert menu: photo, camera, audio file, recording, text, paste, PDF; drag & drop works too
- Paste from other apps (Notability, Photos, browsers): pictures, PDF selections, audio files, rich text with images, plain text; copy puts a PNG on the system clipboard

**Procreate-style gestures**
| Gesture | Action |
| --- | --- |
| Two-finger tap / hold | Undo / rapid undo |
| Three-finger tap | Redo |
| Three-finger swipe down | Copy & paste menu |
| Four-finger tap | Full screen |
| Pinch / quick pinch in | Zoom / fit width |

**Pages & templates**
- Continuous pages, page thumbnails, add / reorder / duplicate / delete, auto-add page
- 19 papers (lined, grid, dots, Cornell, music, isometric, storyboard, to-do, engineering, handwriting practice, calligraphy guide, hexagon, guitar tab, legal pad, polar graph)
- 39 detailed planner templates in categories Study / Planning / Work / Life (Assignment Planner, Class Timetable, Exam Prep, Cornell Notes, Lab Report, Math Problems, Vocabulary, Book Notes, Year at a Glance, Kanban Board, Project Planner, Weekly Review, Monthly Budget, Meal Planner, Workout Log, Reading Log, Habit Tracker, Mind Map…)
- Customise accent colour, paper colour, heading, size & orientation
- Import PDFs (annotate) and images as pages; export PDF, PNG, note file; print

**Audio**
- Record while writing; replay shows ink appearing in sync; tap handwriting to jump there
- Live transcript where the browser supports speech recognition; insert transcript as text
- Audio clips on the page: add audio files (or place a recording) as a clip you tap to play; move and copy them like anything else

**Library & sync**
- Notability-style home: quick actions, templates, recent notes; folders; **Favorites**; grid or list view; **select several notes** to favourite / move / duplicate / delete; search; Recently Deleted (30 days)
- **Scan documents** with the camera (paper turns white, ink dark)
- Free account (**Continue with Google** or email) → automatic background sync of notes, folders, images, PDFs and audio
- Fully offline: everything saves on the device first and syncs when you're back online; if the same note was edited on two devices, both sets of changes are merged (nothing written offline is lost)
- Sync status in the editor: Offline · Syncing · Synced
- Shared tags for notes and learning materials, including sync and backup export / import

## Install on iPad / iPhone
Open https://inknote.pages.dev in Safari → **Share → Add to Home Screen**. Rotation, split view and Stage Manager resize automatically.

## Run locally

Use Node.js 22 or later with npm. GitHub Actions uses Node.js 22. Run these
commands from the repository root. The first command needs access to the npm
registry to install the versions in `package-lock.json`.

```bash
npm ci
npm run db:local
npm run dev
```

Open http://localhost:8801. Wrangler serves the frontend and Pages Functions on
the same origin. `db:local` initializes the local D1 database using `schema.sql`.
The schema can be applied again without deleting existing data. Wrangler stores
local database state in `.wrangler/`. Notes and sessions also use browser storage
specific to the origin, so use the same hostname and port between sessions.

Email signup, login and sync use local D1. For optional Google sign-in, create a
`.dev.vars` file next to `wrangler.toml` with
`GOOGLE_CLIENT_ID=your-web-client-id`, authorize `http://localhost:8801` as a
JavaScript origin for the OAuth client, and restart Wrangler. Google sign-in and
Drive integration require internet access and the Google configuration below.

To preview the offline frontend with Python 3, run
`python3 -m http.server 8801 --bind 127.0.0.1 --directory public`. Use this in a
separate session from Wrangler. Signup, login and sync require Wrangler.

### Checks

- Run `npm run check` in a POSIX shell to syntax-check the JavaScript under
  `public/` and `functions/`. This works before installing dependencies.
- With Wrangler running, run `curl -fsS http://localhost:8801/api/config`. Expect
  `{"googleClientId":null}` when Google is unconfigured.
- In the browser, create a handwritten note and a quick note, reload, and confirm
  both persist. Create a local email account, then sign in with the same account
  in a second browser profile and confirm the notes appear there. Use browser
  offline mode after the service worker has installed and confirm you can reopen
  a previously loaded note and save edits.
- The baseline contains no automated test suite or lint command. The GitHub
  Actions workflow installs dependencies and deploys to Cloudflare Pages.

### Baseline and verification

The original revision is `203f743be88dff3ddc00779611c11064e016108f`.
This workspace has a verified full-history bundle at
`.baseline/inknote-baseline-203f743.bundle`. From the repository root, clone it
with `git clone .baseline/inknote-baseline-203f743.bundle ../inknote-baseline`.

JavaScript syntax checks passed with Node.js 24. Applying the schema twice to
an in-memory SQLite database succeeded. A direct Pages Function smoke check
using SQLite verified API configuration, email signup, login, writing and
reading a sync item, and logout. Wrangler and browser checks remain pending
because this verification environment could neither resolve the npm registry nor
open a local listening socket. Google sign-in, Drive and the Cloudflare
deployment were also left untested.

### Lernbereiche und Lernmaterialien lokal prüfen

Nach dem lokalen Start unter **Lernbereiche** ein Schuljahr und darin ein
Fach anlegen. Neben der Überschrift **Notizen** auf **Notiz anlegen** klicken,
die Notiz bearbeiten und zur Bibliothek zurückkehren. Die Notiz muss im selben
Fach stehen. Zurück im Baum muss der Notizzähler um eins gestiegen sein.

Neben der Überschrift **Lernmaterialien** auf **Lernmaterial anlegen** klicken
und einen Titel und eine Kategorie speichern. Das Menü eines Materials bietet
**Bearbeiten** und **Löschen**. Der Baum zeigt auch die Anzahl der
Lernmaterialien pro Fach.

Nach dem Neuladen muss das Material mit seinem aktuellen Titel und seiner
Kategorie sichtbar sein. Für den Synchronisierungstest mit demselben lokalen
Konto zwei Browserprofile anmelden. Anlegen, Bearbeiten und Löschen jeweils
im anderen Profil nach der Synchronisierung kontrollieren.

`npm test` prüft die Lernbereichshierarchie, die Speicherung, die
Wiederherstellung aus Sicherungen und die Synchronisierung mit einer
simulierten API.

### Bildimport für Lernmaterialien testen

Öffne nach dem lokalen Start unter **Lernbereiche** ein Fach und lege ein
Lernmaterial an. Ziehe mehrere Bilddateien in den Materialcontainer oder
wähle **Bilder und PDFs hinzufügen**. Bei einer gefüllten Galerie liegt die Aktion
im Menü des Lernmaterials. Öffne ein Thumbnail und prüfe die Navigation mit
den Pfeilen, den Pfeiltasten oder per Wischgeste sowie **Vergrößern** und
**Einpassen**.

Ziehe ein Bild am Griff auf ein anderes Thumbnail, um es zu verschieben. Mit
fokussiertem Griff funktioniert das auch über die linke und rechte
Pfeiltaste. Beim Ziehen mit Maus oder Finger erscheint am Ende der Galerie
ein Papierkorb. Beim Ablegen auf dem hervorgehobenen Papierkorb wird das
Bild oder die PDF-Seite gelöscht. Beim Abbruch verschwindet der Papierkorb.
Öffne im Materialmenü **Bilder auswählen**, um einzelne oder alle Bilder
gemeinsam zu löschen. Änderungen werden sofort gespeichert.

Lade die Seite neu und prüfe die gespeicherte Reihenfolge. Melde dich zum
Sync-Test mit demselben lokalen Konto in einem zweiten Browserprofil an.
Prüfe für den Backup-Test die Bilder nach Export und Wiederherstellung in
einem leeren Profil. Führe für die automatisierten Tests `npm test` aus.

Die importierten Bilder werden wie Bilder für Notizseiten als JPEG mit
höchstens 2.000 Pixeln an der längsten Seite gespeichert. Welche Bildformate
sich öffnen lassen, hängt vom Browser ab.

### PDF-Import für Lernmaterialien testen

Öffne unter **Lernbereiche** ein Fach mit einem bestehenden Lernmaterial.
Wähle **Bilder und PDFs hinzufügen** oder ziehe eine PDF-Datei in den
Materialcontainer. Entferne im Dialog die Häkchen bei den Seiten, die du
auslassen möchtest, und wähle **Importieren**. Prüfe, dass nur die
bestätigten Seiten in ihrer ursprünglichen Reihenfolge in der Galerie
erscheinen. **Abbrechen** verwirft die Auswahl für die aktuelle PDF-Datei.

PDF-Seiten werden als JPEG-Bilder mit höchstens 2.000 Pixeln an der längsten
Seite gespeichert. Sie lassen sich zusammen mit anderen Bildern öffnen,
vergrößern, verschieben und löschen. Prüfe die gemischte Galerie nach dem
Neuladen, der Synchronisierung und einer Backup-Wiederherstellung wie beim
Bildimport. Auf dem iPad kannst du PDFs über die Dateiauswahl auswählen.
Passwortgeschützte PDFs werden derzeit nicht unterstützt.

### Tags lokal prüfen

Nach dem lokalen Start unter <http://localhost:8801> im Menü einer Notiz
**Tags bearbeiten** wählen. Derselbe Dialog ist auch im Notizeditor verfügbar.
Bei Lernmaterialien steht dieselbe Tag-Auswahl beim Anlegen und unter
**Bearbeiten** zur Verfügung. Einen Tag eingeben, mit **Hinzufügen** übernehmen
und speichern. In einem zweiten Eintrag denselben Tag aus der Auswahl
übernehmen. Das Kreuz an einem Tag entfernt seine Zuordnung zum aktuellen
Eintrag. In der Seitenleiste unter **Tags** den Tag umbenennen und löschen.
Die Übersichten der zugeordneten Einträge zeigen den geänderten Namen und
entfernen den Tag nach dem Löschen.

Frühere Unterrichtsthemen erscheinen automatisch als Tags in den zugehörigen
Notizen und Lernmaterialien. Dasselbe gilt beim Import älterer Sicherungen.
Eine neue Sicherung enthält den Tag-Bestand und die Zuordnungen. Zum Prüfen
eine Sicherung exportieren und in einem frischen Browserprofil importieren.
Für die Synchronisierung beide Profile mit demselben lokalen Konto verbinden
und Anlegen, Umbenennen und Löschen im jeweils anderen Profil kontrollieren.

`npm test` deckt die Zuordnung, die Migration, die Wiederherstellung und die
Synchronisierung mit einer simulierten API ab. Gleichzeitige Änderungen an
der Zuordnung desselben Eintrags folgen der bestehenden Synchronisierungslogik
für dessen Metadaten.

## Deploy your own (Cloudflare Pages + D1)
1. `npx wrangler d1 create inknote` and put the id in `wrangler.toml`
2. `npm run db:remote`
3. `npm run deploy`

Or let GitHub deploy for you: add the repository secrets `CLOUDFLARE_API_TOKEN` (a token with *Account → Cloudflare Pages → Edit*) and `CLOUDFLARE_ACCOUNT_ID`; every push to `main` then deploys automatically (`.github/workflows/deploy.yml`).

Without the `functions/` API the app still works fully offline (no sync).

### Google Drive (optional)
Uses the same OAuth client as *Sign in with Google* below. In Google Cloud Console for that project:
enable the **Google Drive API**, and on the OAuth consent screen add the scope `.../auth/drive.file`
(Inknote can only see the files it creates, in an “Inknote” folder).

### Sign in with Google (optional)
1. In [Google Cloud Console](https://console.cloud.google.com/apis/credentials) create an **OAuth client ID** of type *Web application* and add your site (e.g. `https://inknote.pages.dev`) to **Authorized JavaScript origins**.
2. In Cloudflare → Workers & Pages → *inknote* → Settings → **Variables and Secrets**, add `GOOGLE_CLIENT_ID` = that client id (Production), then redeploy.
The “Continue with Google” button appears automatically once the variable is set.

## Layout
```
public/            the app (plain HTML/CSS/JS modules, no build step)
  js/editor.js     canvas, input, tools, gestures, clipboard, audio
  js/ink.js        stroke geometry & hit testing
  js/templates.js  papers and planner templates
  js/sync.js       offline-first sync engine
  js/fonts.js      Google Fonts / custom fonts
functions/api/     sync & account API (Pages Functions)
schema.sql         D1 schema
```

## License
[MIT](LICENSE). Bundled pdf.js © Mozilla Foundation (Apache-2.0).
