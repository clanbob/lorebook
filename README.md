# Lorebook

Notes about a game's lore, kept in one HTML file.

Open `lorebook.html` in a browser. There is no server and no account, and the page is blocked from using the network. Everything stays in that browser until you export it.

- **Notes** hold other notes. Writing `[[Name]]` in a note links it to another.
- **Graph** shows how the notes connect.
- **Map** holds maps of the world: a picture or blank paper, with notes pinned on it, stamps and drawing.
- **Export** saves one file to send to someone. **Import** merges their file into yours and only asks about the places where you both changed the same thing.

## Files with a password

Type a password when exporting and the file is encrypted: nobody can read it without that password, and Import asks for it. Leave it empty for a plain file. A forgotten password cannot be recovered. Send it separately from the file.

**Generate** makes a password too long to guess. **Save on this device** keeps it for that game, so exports fill it in and imports open without asking. Untick it on an export to forget it. A saved password is stored as plain text next to your notes and is never put in an exported file.

Notes, maps, pictures, titles and your name are all inside the encrypted part, and the file name leaves out the titles. It uses AES-256-GCM, with the key made from the password by PBKDF2-SHA256 (600,000 rounds). Someone who has the file can try as many passwords as they like, so a short one can be guessed. Use Generate or a long one. Lorebook 1.1.0 and older cannot open these files.

Notes kept in the browser or the app are not encrypted, only the exported file.

## Writing notes

A note's text is edited the way a word processor shows it, with a toolbar for headings, bold, italic, underline, strikethrough, text color, highlight, links, bulleted, numbered and check lists, quotes and dividers. Ctrl+B, I and U work, as do Ctrl+Shift+7, 8 and 9 for lists, Ctrl+Alt+1 to 3 for headings, Ctrl+K for a link and Tab to nest a list. Typing `- `, `1. `, `[] `, `# ` or `> ` at the start of a line does the same. Boxes in a checklist tick with a click, also when the note is not being edited.

Underneath, the text is kept as plain markup, so it merges line by line and reads fine in a file exported without a password:

| Markup | Shows as |
| --- | --- |
| `**bold**` `*italic*` `++underline++` `~~struck~~` `==highlight==` | the same |
| `{red\|some text}` | text in one of the note colors: orange, yellow, green, teal, blue, violet, pink, grey |
| `# `, `## `, `### ` | headings |
| `- `, `1. `, `- [ ] `, `- [x] ` | lists and checklists; indent a line to nest it |
| `[[Name]]`, `[[Name\|text]]`, `[text](https://…)` | links to a note or a web page |
| `> `, `---`, a line of three backticks | a quote, a divider, code |

A backslash keeps a character as it is: `\*` is a star.

## Desktop app

Lorebook also comes as an app for Windows, Mac and Linux. It is the same page in its own window, with the same network block. Notes are kept by the app rather than a browser, so they stay put when the browser's data is cleared. Notes already in a browser move over with Export there and Import in the app.

Download it from the releases page:

- **Windows**: `Lorebook-Setup-<version>.exe` installs it. `Lorebook-Portable-<version>.exe` runs without installing.
- **Mac**: `Lorebook-<version>.dmg`. The app is not signed, so the first time, right-click it and choose Open.
- **Linux**: `Lorebook-<version>.AppImage`. Mark it as executable, then run it.

Links in notes open in your usual browser. Export asks where to save the file.

### Building it

```
npm install
npm start            # runs the app from this folder
npm run dist:win     # or dist:mac, dist:linux; the files land in dist/
```

Each of these rebuilds `lorebook.html` first. A Mac build needs a Mac. To build all three, run **Desktop app** from the Actions tab, or push a tag like `v1.0.0`, which puts the files on a draft release.

On Windows, build from a folder with a short path. The installer tool cannot read files whose full path is longer than 260 characters.

| File | What it holds |
| --- | --- |
| `electron/main.js` | The window, where notes are kept, and links opening in the browser |
| `electron/make-icon.js` | Turns `build/icon.svg` into `build/icon.png` (`npm run icon`) |
| `.github/workflows/desktop.yml` | Builds the three versions on GitHub |

## Changing it

`lorebook.html` is built from the parts in `src`. Node is the only tool needed.

```
node src/build.js lorebook.html
```

| Part | What it holds |
| --- | --- |
| `1-core.js` | What is kept and how it is saved, the tree of notes, the text markup and turning it to and from the editor |
| `2-ui.js` | The sidebar, the notes view and its editor, games, export and its encryption, settings |
| `3-merge.js` | Comparing and merging two copies, and the review screen |
| `4-graph.js` | The graph |
| `5-map.js` | Maps: pictures, stamps, pins, drawing, and how maps merge |
| `6-main.js` | Wiring the page to the code, and start-up |
| `body.html`, `style.css` | The page and its looks |
