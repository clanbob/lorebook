# Lorebook

Notes about a game's lore, kept in one HTML file.

Open `lorebook.html` in a browser. There is no server and no account, and the page is blocked from using the network. Everything stays in that browser until you export it.

- **Notes** hold other notes. Writing `[[Name]]` in a note links it to another.
- **Graph** shows how the notes connect.
- **Map** holds maps of the world: a picture or blank paper, with notes pinned on it, stamps and drawing.
- **Export** saves one file to send to someone. **Import** merges their file into yours and only asks about the places where you both changed the same thing.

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
| `1-core.js` | What is kept and how it is saved, the tree of notes, the text markup |
| `2-ui.js` | The sidebar, the notes view, games, export, settings |
| `3-merge.js` | Comparing and merging two copies, and the review screen |
| `4-graph.js` | The graph |
| `5-map.js` | Maps: pictures, stamps, pins, drawing, and how maps merge |
| `6-main.js` | Wiring the page to the code, and start-up |
| `body.html`, `style.css` | The page and its looks |
