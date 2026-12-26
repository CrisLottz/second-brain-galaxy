<p align="center">
  <img src="docs/brand/vaultscapes_logo_512.png" alt="The Vaultscapes logo: a striped two-armed galaxy with an eye at its core" width="140">
</p>

<h1 align="center">Vaultscapes - Second Brain Visualizer</h1>

<p align="center">
  <b>See the shape of your Obsidian vault.</b><br>
  It draws your notes as a 3D galaxy, a brain or a synoptic chart,<br>
  and marks the weak spots in the links between them.
</p>

<p align="center">
  <a href="https://github.com/CrisLottz/vaultscapes/releases"><img alt="Version" src="https://img.shields.io/github/v/release/CrisLottz/vaultscapes?label=version&style=flat-square&color=8C1D33"></a>
  <a href="https://github.com/CrisLottz/vaultscapes/actions/workflows/ci.yml"><img alt="Checks" src="https://img.shields.io/github/actions/workflow/status/CrisLottz/vaultscapes/ci.yml?branch=main&label=checks&style=flat-square"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/github/license/CrisLottz/vaultscapes?label=license&style=flat-square&color=8C1D33"></a>
  <a href="https://obsidian.md"><img alt="Obsidian: 1.7.2+" src="https://img.shields.io/badge/Obsidian-1.7.2%2B-8C1D33?style=flat-square"></a>
  <a href="https://community.obsidian.md/plugins/vaultscapes"><img alt="Obsidian community: listed" src="https://img.shields.io/badge/Obsidian%20community-listed-8C1D33?style=flat-square"></a>
  <img alt="runs: offline, free" src="https://img.shields.io/badge/runs-offline%2C%20free-8C1D33?style=flat-square">
</p>

<p align="center">
  <a href="https://www.typescriptlang.org"><img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-2A2E35?style=for-the-badge&logo=typescript&logoColor=ECE7DC"></a>
  <a href="https://threejs.org"><img alt="Three.js" src="https://img.shields.io/badge/Three.js-2A2E35?style=for-the-badge&logo=threedotjs&logoColor=ECE7DC"></a>
  <a href="https://docs.obsidian.md"><img alt="Obsidian API" src="https://img.shields.io/badge/Obsidian%20API-2A2E35?style=for-the-badge&logo=obsidian&logoColor=ECE7DC"></a>
  <a href="https://esbuild.github.io"><img alt="esbuild" src="https://img.shields.io/badge/esbuild-2A2E35?style=for-the-badge&logo=esbuild&logoColor=ECE7DC"></a>
  <a href="https://vitest.dev"><img alt="Vitest" src="https://img.shields.io/badge/Vitest-2A2E35?style=for-the-badge&logo=vitest&logoColor=ECE7DC"></a>
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#use">Use</a> ·
  <a href="#how-it-reads-your-vault">How it reads your vault</a> ·
  <a href="#privacy">Privacy</a> ·
  <a href="CHANGELOG.md">Changelog</a>
</p>

An Obsidian plugin that draws your vault three ways: as a spiral galaxy, as a brain and as a synoptic chart. In the galaxy, the root note is the core, each area hub is a spiral arm, sub-hubs are star clusters along their arm, and every note is a star placed by its parent links. In the brain, each area lives in the region whose job it resembles, and links fire like synapses. In the chart, braces open from the root to every note, and a review marks the weak spots of your hierarchy.

![The three views in 13 seconds: the galaxy turns and a hub lights up its links, the same hub in the brain, then the synoptic chart and its review](docs/images/demo.webp)

The galaxy:

![The demo vault as a galaxy: six colored arms around a bright core](docs/images/galaxy-overview.png)

Hover a note and rays light up to everything it links to:

![A hub with rays to its 57 links and a tooltip](docs/images/galaxy-focus.png)

Switch to **Brain** and the same vault becomes a brain: work in the frontal lobe, knowledge in the temporal lobe, your personal life deep in the limbic system:

![The demo vault as a brain: a point cloud cortex with each area labeled on its region](docs/images/brain-overview.png)

![A note's 41 links firing across the brain as red rays](docs/images/brain-focus.png)

Switch to **Synoptic** and it becomes a chart of braces, on paper in a light theme and on a chalkboard in a dark one:

![The demo vault as a synoptic chart: Home, a brace, its areas, a brace, their hubs and notes](docs/images/synoptic-overview.png)

Its review marks what is worth fixing, and can leave only that on the chart:

![Only the marked notes, with a card that explains a redundant parent](docs/images/synoptic-review.png)

The animation above is also a [video](docs/images/demo.mp4) (MP4, no sound).

*All images show a fictitious demo vault that the repository generates (about 580 notes). No real vault is used anywhere in this project.*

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

### In the synoptic chart

The same tree, from left to right: the root, a brace, its areas, a brace, their hubs, and so on. It starts open down to the hubs of each area; a closed brace says how many notes it holds and how many of them are marked. Titles of open braces stay on screen while you scroll through what they hold.

Hubs are heavier than notes, so the topics of a level stand out. When a hub has sub-hubs and more than 5 notes of its own, those notes go together under **Loose notes**, after the sub-hubs: side by side, they would all look equally important.

A note with two parents is drawn under the first one that reaches the root, says **also in …** next to its title, and shows a dotted line to the other parent when you point at it.

The **Review** panel marks seven kinds of weak spots, each in its color. Point at a marked note to read what is wrong and what would fix it.

| Mark | What it means |
|---|---|
| Disconnected | no path to the root: no parent, a parent that doesn't exist, or a loop. Inbox notes and files such as `README.md` or `CLAUDE.md` at the top of the vault are left alone |
| Redundant parent | it lists a parent and also an ancestor of that parent, so one link says nothing new. If the ancestor comes first, the note is drawn too high |
| Not listed | it names a parent, but that parent doesn't link back to it |
| Almost empty hub | a `type: hub` note with two notes or fewer |
| Crowded hub | a hub with more than 30 notes directly under it |
| Hub with loose notes | a hub with sub-hubs and more than 5 notes of its own beside them. A hub that is already crowded gets only that mark |
| Linked elsewhere | at least 70% of its links (four or more, not counting hubs, logs and its own parents and children) go to one other area |

They are hints, not errors: a hub can be small on purpose. Click a mark in the panel to hide it, or tick **Only marked notes** to leave only those notes and the path to each. The plugin never changes a note: you fix it, and the chart updates.

## Privacy

- The plugin reads only Obsidian's metadata cache: file names, frontmatter, resolved links and modification times. It never reads the text of your notes.
- It makes no network requests. CI checks every build: `scripts/check-bundle.mjs` fails if `main.js` contains `fetch`, `XMLHttpRequest`, `WebSocket`, Obsidian's `requestUrl`, Node's network modules or remote URLs.
- It writes nothing to your notes. The only file it saves is its own setting (which view you use), in `.obsidian/plugins/vaultscapes/data.json`.

## Use

Open it from the ribbon (sparkles icon) or the commands **Vaultscapes - Second Brain Visualizer: Open galaxy view**, **Open brain view** and **Open synoptic view**. The **Galaxy / Brain / Synoptic** switch in the top-left corner (or the command **Switch to the next view**) changes the drawing, and the plugin remembers your choice.

In the galaxy and the brain:

| Action | What it does |
|---|---|
| Drag / right drag / wheel | orbit / pan / zoom |
| Hover a star | rays to its links, and a tooltip with type, status, links, last edit and area (and region, in the brain) |
| Click a star | open the note (Ctrl/Cmd-click: new tab) |
| `/` or the search box | find a note by title or path; Enter flies to it |
| Esc | clear the selection, then reset the camera |

When you leave it alone, it rotates slowly. In the brain, notes on the far side are dimmed, and selecting one ends with the camera outside the brain, facing that note's side.

In the synoptic chart:

| Action | What it does |
|---|---|
| Click a title | open the note (Ctrl/Cmd-click: new tab) |
| Click a brace, or the count of a closed one | fold or unfold it |
| Wheel / drag | move around |
| Ctrl/Cmd-wheel, `+` `-` `0` | zoom |
| Levels 1, 2, 3… | open every brace down to that level |
| Arrow keys, Space, Enter | walk the tree, fold, open the note |
| `/` or the search box | find a note; Enter opens the braces above it and goes there |

Every view follows your edits live. Templates (notes whose title is still `{{title}}` or a Templater tag) are not drawn.

## Install

Open [its page in Obsidian's community directory](https://community.obsidian.md/plugins/vaultscapes) and press **Add to Obsidian**, or search for *Vaultscapes* in *Settings → Community plugins → Browse*. Then install it and enable it.

To install it by hand from a release instead:

1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/CrisLottz/vaultscapes/releases/latest). Its notes list each file's SHA-256, and `gh attestation verify main.js --repo CrisLottz/vaultscapes` proves GitHub built it from this repository.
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
| `npm run check:bundle` | fails if the bundle can reach the network or lost Three.js's license notice |
| `npm run lint` | Obsidian's linter for community plugins, with its recommended rules (first `npm ci --prefix lint`) |
| `npm run demo` | writes the fictitious demo vault to `demo-vault/` |
| `npm run harness` + `node scripts/serve-harness.mjs` | the view in a browser with the demo vault, at `http://127.0.0.1:5179/dev/` (`?mode=brain` or `?mode=synoptic` for the others, `&theme=dark` for the chalkboard) |

Layout:

- `src/model/` turns Obsidian's metadata into the galaxy tree (root, arms, clusters, core, halo), and `review` finds its weak spots. Pure functions, tested.
- `src/layout/` places that tree in a spiral (`galaxy-layout`) or on a brain (`brain-shape` draws the brain, `brain-regions` picks each area's region, `brain-layout` places the notes) or in braces (`synoptic-layout`). Deterministic, tested.
- `src/render/` draws it: `galaxy-renderer` with Three.js (shaders, bloom, labels), `synoptic-renderer` with plain DOM and SVG, and `chrome` with the controls they share. It does not import Obsidian, which is why the harness can run it.
- `src/view.ts` is the Obsidian tab that connects them, with one renderer alive at a time.

## More projects

<table>
  <tr>
    <td width="33%" valign="top">
      <a href="https://github.com/CrisLottz/obsidian-claude-second-brain"><img src="https://raw.githubusercontent.com/CrisLottz/obsidian-claude-second-brain/main/docs/brand/obsidian-claude-second-brain_social_preview.jpg" alt="Obsidian + Claude Second Brain"></a><br>
      <a href="https://github.com/CrisLottz/obsidian-claude-second-brain"><b>Obsidian + Claude Second Brain</b></a><br>
      A ready-made second brain for Obsidian that your AI can read and keep in order.
    </td>
    <td width="33%" valign="top">
      <a href="https://github.com/CrisLottz/herdr-tasks"><img src="https://raw.githubusercontent.com/CrisLottz/herdr-tasks/main/docs/brand/herdr-tasks_social_preview.jpg" alt="herdr-tasks"></a><br>
      <a href="https://github.com/CrisLottz/herdr-tasks"><b>herdr-tasks</b></a><br>
      A Herdr plugin: your open Markdown tasks, always on screen and in your order.
    </td>
    <td width="33%" valign="top">
      <a href="https://github.com/CrisLottz/wayfinder"><img src="https://raw.githubusercontent.com/CrisLottz/wayfinder/main/docs/brand/wayfinder_social_preview.jpg" alt="Wayfinder"></a><br>
      <a href="https://github.com/CrisLottz/wayfinder"><b>Wayfinder</b></a><br>
      A local voice agent for Windows: ask it where something is and it shows you.
    </td>
  </tr>
</table>

## License

MIT. The plugin includes [Three.js](https://threejs.org) (MIT, © three.js authors); its notice is at the top of `main.js`.
