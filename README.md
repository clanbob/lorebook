# Lorebook

Notes about a game's lore, kept in one HTML file.

Open `lorebook.html` in a browser. There is no server and no account, and the page is blocked from using the network. Everything stays in that browser until you export it.

- **Notes** hold other notes. Type `[[` in a note to link another one. Below each note are all the notes linked to it, from either side. Drag a note onto another to put it inside, or between two to put it there. A click on a tag lists the notes that have it.
- **Graph** shows how the notes connect. Drag the + of a note onto another to link them there.
- **Map** holds maps of the world: a picture or blank paper, with notes pinned on it, stamps and drawing.
- **Timeline** puts notes in the order things happened. See [Timelines](#timelines).
- **Export** saves one file to send to someone. **Import** merges their file into yours and only asks about the places where you both changed the same thing.

Right-click a note, a link, or anything in the graph, on a map or on a timeline for what you can do with it. An empty spot has its own menu.

## Files with a password

Type a password when exporting and the file is encrypted: nobody can read it without that password, and Import asks for it. Leave it empty for a plain file. A forgotten password cannot be recovered. Send it separately from the file.

**Generate** makes a password too long to guess. **Save on this device** keeps it for that game, so exports fill it in and imports open without asking. Untick it on an export to forget it. A saved password is never put in an exported file. It is stored next to your notes, as plain text unless the desktop app has a password of its own (see below).

Notes, maps, timelines, pictures, titles and your name are all inside the encrypted part, and the file name leaves out the titles. It uses AES-256-GCM, with the key made from the password by PBKDF2-SHA256 (600,000 rounds). Someone who has the file can try as many passwords as they like, so a short one can be guessed. Use Generate or a long one. Lorebook 1.1.0 and older cannot open these files.

Notes kept in the browser are not encrypted, only the exported file. The desktop app can encrypt what it keeps too: see [App password](#app-password).

## Writing notes

A note's text is edited the way a word processor shows it, with a toolbar for headings, bold, italic, underline, strikethrough, text color, highlight, links, bulleted, numbered and check lists, quotes and dividers. Ctrl+B, I and U work, as do Ctrl+Shift+7, 8 and 9 for lists, Ctrl+Alt+1 to 3 for headings, Ctrl+K for a link and Tab to nest a list. Typing `- `, `1. `, `[] `, `# ` or `> ` at the start of a line does the same. Boxes in a checklist tick with a click, also when the note is not being edited.

Pictures go in with the toolbar button, by pasting, or by dropping a file while writing. They travel inside exported files.

A deleted note, map or timeline can be brought back with **Undo** for a few seconds. The clock button on a note lists its older versions: one is kept for each stretch of editing and before every merge, up to 50 per note. They stay on your own computer.

Underneath, the text is kept as plain markup, so it merges line by line and reads fine in a file exported without a password:

| Markup | Shows as |
| --- | --- |
| `**bold**` `*italic*` `++underline++` `~~struck~~` `==highlight==` | the same |
| `{red\|some text}` | text in one of the note colors: orange, yellow, green, teal, blue, violet, pink, grey |
| `# `, `## `, `### ` | headings |
| `- `, `1. `, `- [ ] `, `- [x] ` | lists and checklists; indent a line to nest it |
| `[[Name]]`, `[[Name\|text]]`, `[text](https://…)` | links to a note or a web page |
| `![name](pic:id)` | a picture kept with the notes |
| `> `, `---`, a line of three backticks | a quote, a divider, code |

A backslash keeps a character as it is: `\*` is a star.

## Timelines

Drag a note onto a timeline, or click it in the list and then click the spot. Then type when it happened. The date belongs to the timeline, not to the note, so notes that are not on one show nothing new. A note that is on one shows its date under the title, and a click on it goes to that spot.

A date can be anything: `312 AE`, `Autumn 40`, `44 BC`, `the night before the siege`. If there is a year in it, the note goes to that year by itself. If not, it stays where you put it. Typing `312 to 320` makes it last that long, and so does dragging the end of an event. Dragging an event changes the year in its date.

- **Event** or a double-click adds one, with a note or without.
- **Era** names a stretch of time and colors it.
- **Row** splits the timeline, say one row for each character or place. Drag events between rows.
- The menu at the top left has the other timelines of the game. A note can be on several, with its own date on each. **Even spacing** puts the same gap between all events, which helps when they are centuries apart. **Years before zero** sets the words that make a year count backwards, such as BC.

The wheel zooms, dragging the background moves, and Ctrl+Z undoes.

## Desktop app

Lorebook also comes as an app for Windows, Mac and Linux. It is the same page in its own window, with the same network block. Notes are kept by the app rather than a browser, so they stay put when the browser's data is cleared. Notes already in a browser move over with Export there and Import in the app.

Download it from the releases page:

- **Windows**: `Lorebook-Setup-<version>.exe` installs it. `Lorebook-Portable-<version>.exe` runs without installing.
- **Mac**: `Lorebook-<version>.dmg`. The app is not signed, so the first time, right-click it and choose Open.
- **Linux**: `Lorebook-<version>.AppImage`. Mark it as executable, then run it.

Links in notes open in your usual browser. Export asks where to save the file.

The app can do five things a browser page cannot. All of them are under Settings.

### App password

With an app password set, Lorebook asks for it each time it opens, and everything it keeps on the computer is encrypted: notes, maps, timelines, pictures, older versions, saved passwords and backups. Other programs, AI tools included, find nothing readable in its files. **Lock now** closes the notes without closing the app.

The open window is protected too. It is left out of screenshots and screen sharing (Windows and Mac), which can be turned off, and its text is not offered to programs that read what is on the screen. That includes screen readers.

What it cannot do:

- **While Lorebook is open and unlocked, the notes are in the computer's memory.** A program made to look there, or to record what you type, can still get at them. Lock it when you are not using it.
- **A forgotten password cannot be reset.** The notes and the encrypted backups are then lost.
- **It covers what the app keeps, not what you take out.** A file exported without a password can be read by anyone, and so can text you copy somewhere else. Words added to the spelling dictionary, and where a shared folder is, are not encrypted either.
- **It is only in the desktop app.** Notes kept in a browser are not encrypted.

### AI access

Lorebook has an MCP server, so an AI program on your computer such as Claude Code can work in the open game with you. It is off until you turn it on, and it needs an app password.

1. Under Settings, set an app password, then tick **Let AI programs ask to come in**.
2. **Copy for Claude Code** gives a command to run in a terminal. **Copy for other apps** gives the settings most other AI programs take.
3. Ask the AI something about your lore. It shows you a code, and "wants to come in" appears at the bottom left of Lorebook.
4. Click that line and check that the code is the same. Choose whether it may change things or only read, and whether it may open your other games. Then type your app password.

An AI you did not let in gets nothing, not even the name of the game. The yes is for that one connection. No key is kept anywhere, so there is none for another program to find and use. It ends when the AI program closes, when you lock or close Lorebook, or after an hour without a question. **Disconnect** in Settings ends it at once, and **Don't allow** keeps that connection from asking again.

- **An AI makes up its own name.** The code is what tells yours from another one. If something wants to come in and no AI of yours shows that code, choose Don't allow.
- **Never type the app password into an AI chat.** It only goes into Lorebook.
- **What an AI you let in reads goes to the company that runs it**, like anything else you show it.
- **It does not guard against a program that can change Lorebook's own files, watch what you type or read the computer's memory.**

#### What it can do

| | Tools |
| --- | --- |
| Look | `list_notes` `read_notes` `search_notes` `list_note_versions` `read_note_version` `read_timeline` `read_map` `read_graph` `see_picture` `read_history` `list_backups` `list_games` |
| Notes | `create_notes` `write_note` `edit_note` `append_to_note` `rename_note` `tag_notes` `color_notes` `move_notes` `sort_notes` `link_notes` `unlink_notes` `delete_notes` `restore_note_version` `add_picture_to_note` |
| Graph | `place_in_graph` `tidy_graph` |
| Maps | `create_map` `change_map` `delete_map` `put_on_map` `change_on_map` `draw_on_map` `remove_from_map` |
| Timelines | `create_timeline` `change_timeline` `delete_timeline` `add_timeline_events` `add_timeline_eras` `add_timeline_rows` `change_on_timeline` `remove_from_timeline` |
| Games and the app | `undo_last_change` `show_in_app` `open_game` `create_game` `rename_game` `delete_game` `restore_backup` `change_settings` |

It cannot touch passwords, AI access, the shared folder, exports, imports or updates. Those are for you alone.

#### Taking back what it did

- **Undo last change** in Settings takes back its last change, and again the ones before it, up to 20, as long as nothing else changed since. The AI can do that too.
- A backup is made before the first change of each AI you let in. It is in the list under Backups as "before AI changes", and the last 10 are kept.
- Older versions of a note say which AI wrote them, and the history in Settings says how many changes it made.
- Deleting a game always asks you first. A note you are writing in is left alone.

In a shared folder, what an AI changes goes to everyone, as your own changes do.

It does not use the network: AI programs reach it through a named pipe on Windows and a socket file on Mac and Linux. The portable Windows version and the Linux AppImage need [Node](https://nodejs.org) installed for this.

### Shared folder

People working on the same game can choose the same folder, one that OneDrive, Google Drive, Dropbox or a network drive keeps the same for everyone. Changes then travel by themselves.

1. The first person chooses the folder. Settings then shows its password, with a button to copy it.
2. Everyone else chooses the same folder and types that password once.

Each app writes only its own file there, and pictures as files of their own. All of it is encrypted with the game's password. Changes go out when you pause for a few seconds and are merged in the same way as an imported file. When two people change the same line, "Changes to settle" shows at the bottom left, and nothing is overwritten until someone chooses. A note you are writing in is left alone until you are done.

### Backups

The app keeps a copy of each game for the last 14 days it changed. **Restore** goes back to one, and first saves how things were. The folder button opens them. A backup file can also be opened with Import, on a new computer for example. Backups are encrypted when the app has a password, and open on another computer with that password. Without one they can be read by anyone who can open your files.

### Updates

The app asks GitHub for a newer version when it starts and every few hours, and shows a button when there is one. That is the only thing it uses the network for, and it sends nothing about you or your notes. The installed Windows app and the Linux AppImage update themselves. The portable and Mac versions open the download page.

### Building it

```
npm install
npm start            # runs the app from this folder
npm run dist:win     # or dist:mac, dist:linux; the files land in dist/
```

Each of these rebuilds `lorebook.html` first. A Mac build needs a Mac. To build all three, run **Desktop app** from the Actions tab, or push a tag like `v1.0.0`, which puts the files on a draft release. Publishing that release is what offers the update to everyone, so keep its `latest.yml` and `latest-linux.yml` files.

On Windows, build from a folder with a short path. The installer tool cannot read files whose full path is longer than 260 characters.

| File | What it holds |
| --- | --- |
| `electron/main.js` | The window, where notes are kept, links opening in the browser, and what the page may ask the app for |
| `electron/preload.js` | The bridge the page asks through |
| `electron/files.js` | Backups and shared folders on disk |
| `electron/move.js` | Swapping the stored notes for an encrypted copy when an app password is set |
| `electron/update.js` | Finding and installing a newer version |
| `electron/mcp.js` | Passing questions from AI programs to the page, and its answers back |
| `electron/mcp-bridge.js` | The MCP server an AI program starts, and how each tool is described to it. A copy of it is put next to the app's data |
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
| `2-ui.js` | The sidebar, the notes view and its editor, right-click menus, games, export and its encryption, settings |
| `3-merge.js` | Comparing and merging two copies, finding the text they share, and the review screen |
| `4-graph.js` | The graph |
| `5-map.js` | Pictures, older versions of notes, and maps: stamps, pins, drawing, and how maps merge |
| `6-time.js` | Timelines: reading dates, drawing, and changing what is on them |
| `7-desktop.js` | What only the desktop app does: backups, the shared folder, updates |
| `8-lock.js` | The app password: encrypting what is kept, and opening it again |
| `9-ai.js` | AI access: who may come in, and undoing what they did |
| `10-ai-tools.js` | What an AI can ask for |
| `11-main.js` | Wiring the page to the code, and start-up |
| `body.html`, `style.css` | The page and its looks |
