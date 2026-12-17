# Lorebook

Notes about a game's lore, kept in one HTML file.

Open `lorebook.html` in a browser. There is no server and no account, and the page is blocked from using the network. Everything stays in that browser until you export it.

- **Notes** hold other notes. Writing `[[Name]]` in a note links it to another.
- **Graph** shows how the notes connect.
- **Map** holds maps of the world: a picture or blank paper, with notes pinned on it, stamps and drawing.
- **Export** saves one file to send to someone. **Import** merges their file into yours and only asks about the places where you both changed the same thing.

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
