# Second Brain Galaxy

An Obsidian plugin that draws your vault as a 3D spiral galaxy. The root note is the core, each area hub is a spiral arm, sub-hubs are star clusters along their arm, and every note is a star placed by its parent links.

![The demo vault as a galaxy: six colored arms around a bright core](docs/images/galaxy-overview.png)

Hover a note and rays light up to everything it links to:

![A hub with rays to its 57 links and a tooltip](docs/images/galaxy-focus.png)

*Both images show a fictitious demo vault that the repository generates (576 notes). No real vault is used anywhere in this project.*

Companion of [obsidian-claude-second-brain](https://github.com/CrisLottz/obsidian-claude-second-brain): it reads the structure that template defines. It also works on any other vault.

## How it reads your vault

Most 3D graph plugins run a force simulation, so notes land somewhere new on every run. This one builds the galaxy from your hierarchy instead, so every note keeps its place.

| Your vault | In the galaxy |
|---|---|
| The root hub (a `type: hub` note with no `up`, e.g. `00_home`) | the core, inside a wireframe globe |
| The root's hubs (areas: work, projects, knowledge…) | one spiral arm each, in folder order |
| Sub-hubs and notes with children | clusters along their arm |
| A note's `up` | the cluster it orbits; the first parent that reaches the root wins |
| Notes with no path to the root (inbox, broken `up`) | a halo outside the disk |
| Links in the body and in `up` | rays, shown when you hover or search a note |
| Backlinks | star size |
| Last edit | recently edited notes pulse |
| `status: archived`, `outdated`, `cancelled` | dimmer stars |

**No hubs?** If the plugin finds no root hub, it uses your folders: top-level folders become the arms and subfolders the clusters.

## Privacy

- The plugin reads only Obsidian's metadata cache: file names, frontmatter, resolved links and modification times. It never reads the text of your notes.
- It makes no network requests. CI checks every build: `scripts/check-bundle.mjs` fails if `main.js` contains `fetch`, `XMLHttpRequest`, `WebSocket`, Obsidian's `requestUrl`, Node's network modules or remote URLs.
- It writes nothing to your vault.

## Use

Open it from the ribbon (sparkles icon) or the command **Second Brain Galaxy: Open galaxy view**.

| Action | What it does |
|---|---|
| Drag / right drag / wheel | orbit / pan / zoom |
| Hover a star | rays to its links, and a tooltip with type, status, links, last edit and area |
| Click a star | open the note (Ctrl/Cmd-click: new tab) |
| `/` or the search box | find a note by title or path; Enter flies to it |
| Esc | clear the selection, then reset the camera |

The galaxy follows your edits live. When you leave it alone, it rotates slowly.

## Install

The plugin is not in Obsidian's community store yet. To try it, build it from source:

```bash
git clone https://github.com/CrisLottz/second-brain-galaxy.git
cd second-brain-galaxy
npm ci
npm run build
```

Then copy `main.js`, `manifest.json` and `styles.css` into `<your vault>/.obsidian/plugins/second-brain-galaxy/`, reload Obsidian, and enable **Second Brain Galaxy** in *Settings → Community plugins*. Desktop only (it needs WebGL).

## Develop

| Command | What it does |
|---|---|
| `npm run dev` | rebuild on every change; with `OBSIDIAN_PLUGIN_DIR` set, it also copies the build into that plugin folder |
| `npm run build` | type check and production build |
| `npm test` | model, layout and helper tests (Vitest) |
| `npm run check:bundle` | fails if the bundle can reach the network |
| `npm run demo` | writes the fictitious demo vault to `demo-vault/` |
| `npm run harness` + `node scripts/serve-harness.mjs` | the galaxy in a browser with the demo vault, at `http://127.0.0.1:5179/dev/` |

Layout:

- `src/model/` turns Obsidian's metadata into the galaxy tree (root, arms, clusters, core, halo). Pure functions, tested.
- `src/layout/` places that tree in a spiral. Deterministic, tested.
- `src/render/` draws it with Three.js (shaders, bloom, labels, search). It does not import Obsidian, which is why the harness can run it.
- `src/view.ts` is the Obsidian tab that connects the three.

## License

MIT
