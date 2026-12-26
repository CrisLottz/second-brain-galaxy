# Vaultscapes - Second Brain Visualizer

An Obsidian plugin that draws your vault in 3D, as a spiral galaxy or as a brain. In the galaxy, the root note is the core, each area hub is a spiral arm, sub-hubs are star clusters along their arm, and every note is a star placed by its parent links. In the brain, each area lives in the region whose job it resembles, and links fire like synapses.

![The demo vault as a galaxy: six colored arms around a bright core](docs/images/galaxy-overview.png)

Hover a note and rays light up to everything it links to:

![A hub with rays to its 57 links and a tooltip](docs/images/galaxy-focus.png)

Switch to **Brain** and the same vault becomes a brain: work in the frontal lobe, knowledge in the temporal lobe, your personal life deep in the limbic system:

![The demo vault as a brain: a point cloud cortex with each area labeled on its region](docs/images/brain-overview.png)

![A note's 41 links firing across the brain as red rays](docs/images/brain-focus.png)

*All images show a fictitious demo vault that the repository generates (576 notes). No real vault is used anywhere in this project.*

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

### In the brain

The tree is the same; only the places change. Each area goes to a region, chosen by keywords in its hub's title or folder (English and Spanish), so the template's areas land here:

| Area | Region | Why |
|---|---|---|
| Work | frontal lobe | planning, decisions and getting things done |
| Projects | parietal lobe | putting pieces together, building |
| Knowledge | temporal lobe | memory and language |
| Life skills | cerebellum | practiced skills and movement |
| Media | occipital lobe | vision: what you watch, read and listen to |
| Personal | limbic system (inside) | emotion and personal memory |
| System notes | brainstem | the vital functions that keep everything running |
| Inbox | thalamus (inside) | the relay where every input arrives first |
| The root | between the hemispheres | the bridge that joins them |
| Notes with no path to the root | floating around the brain | loose thoughts |

An area with no matching keyword, or whose region a bigger area already took, gets the next free region (motor cortex first). To choose a region yourself, add `brain_region` to the hub's frontmatter, as an id (`frontal`, `motor`, `parietal`, `temporal`, `occipital`, `limbic`, `cerebellum`, `brainstem`, `thalamus`) or a name (`Temporal lobe`):

```yaml
---
type: hub
brain_region: occipital
---
```

Sub-hubs are clusters on their area's region, alternating hemispheres; deeper notes gather around their parent on the surface. The cortex itself is procedural (the folds are the zero set of a 3D noise) and is the same for every vault.

## Privacy

- The plugin reads only Obsidian's metadata cache: file names, frontmatter, resolved links and modification times. It never reads the text of your notes.
- It makes no network requests. CI checks every build: `scripts/check-bundle.mjs` fails if `main.js` contains `fetch`, `XMLHttpRequest`, `WebSocket`, Obsidian's `requestUrl`, Node's network modules or remote URLs.
- It writes nothing to your notes. The only file it saves is its own setting (galaxy or brain), in `.obsidian/plugins/vaultscapes/data.json`.

## Use

Open it from the ribbon (sparkles icon) or the commands **Vaultscapes - Second Brain Visualizer: Open galaxy view** and **Open brain view**. The **Galaxy / Brain** switch in the top-left corner (or the command **Switch between galaxy and brain**) changes the drawing, and the plugin remembers your choice.

| Action | What it does |
|---|---|
| Drag / right drag / wheel | orbit / pan / zoom |
| Hover a star | rays to its links, and a tooltip with type, status, links, last edit and area (and region, in the brain) |
| Click a star | open the note (Ctrl/Cmd-click: new tab) |
| `/` or the search box | find a note by title or path; Enter flies to it |
| Esc | clear the selection, then reset the camera |

The view follows your edits live. When you leave it alone, it rotates slowly. In the brain, notes on the far side are dimmed, and selecting one ends with the camera outside the brain, facing that note's side.

## Install

The plugin is not in Obsidian's community store yet. Install it from a release:

1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/CrisLottz/vaultscapes/releases/latest). Its notes list each file's SHA-256.
2. Put them in `<your vault>/.obsidian/plugins/vaultscapes/`.
3. Reload Obsidian and enable **Vaultscapes - Second Brain Visualizer** in *Settings → Community plugins*.

If you had it as *Second Brain Galaxy* (0.1.0), delete the old `second-brain-galaxy` folder: the plugin's id changed with its name.

Desktop only (it needs WebGL). What changed in each version is in [CHANGELOG.md](CHANGELOG.md).

To build it from source instead:

```bash
git clone https://github.com/CrisLottz/vaultscapes.git
cd vaultscapes
npm ci
npm run build
```

Then copy the same three files from the repository folder into the plugin folder above.

## Develop

| Command | What it does |
|---|---|
| `npm run dev` | rebuild on every change; with `OBSIDIAN_PLUGIN_DIR` set, it also copies the build into that plugin folder |
| `npm run build` | type check and production build |
| `npm test` | model, layout and helper tests (Vitest) |
| `npm run check:bundle` | fails if the bundle can reach the network |
| `npm run demo` | writes the fictitious demo vault to `demo-vault/` |
| `npm run harness` + `node scripts/serve-harness.mjs` | the view in a browser with the demo vault, at `http://127.0.0.1:5179/dev/` (`?mode=brain` for the brain) |

Layout:

- `src/model/` turns Obsidian's metadata into the galaxy tree (root, arms, clusters, core, halo). Pure functions, tested.
- `src/layout/` places that tree in a spiral (`galaxy-layout`) or on a brain (`brain-shape` draws the brain, `brain-regions` picks each area's region, `brain-layout` places the notes). Deterministic, tested.
- `src/render/` draws it with Three.js (shaders, bloom, labels, search). It does not import Obsidian, which is why the harness can run it.
- `src/view.ts` is the Obsidian tab that connects the three.

## License

MIT
