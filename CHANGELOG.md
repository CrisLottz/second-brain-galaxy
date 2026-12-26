# Changelog

What changed in each version of Vaultscapes, newest first. The commits hold the detail.

Versions are `MAJOR.MINOR.PATCH`. Each one is a GitHub release tagged with the bare version (`0.1.0`, no `v`), because Obsidian finds a plugin's files by the version in its manifest.

## Unreleased

## 0.3.2 — 2026-12-26 · Passes the directory's review

- **Needs Obsidian 1.7.2** or newer, the version that added the way the plugin focuses its tab. Older versions keep getting 0.3.1 (#30).
- **Signed releases**: GitHub attests that it built the files from this repository. The hashes are in the notes instead of a separate file (#30).
- Cleaner styles, as the community directory's review asks (#30).

## 0.3.1 — 2026-12-26 · Ready for the community directory

- **Fixed**: moved to its own window, a view kept building its parts in the main window's document (#23).
- **Fixed**: `main.js` carries Three.js's license notice (#22).
- **Obsidian's linter** for community plugins runs in CI, with no errors or warnings (#23).

## 0.3.0 — 2026-12-26 · Topics stand out

- **Synoptic view: topics stand out from notes** (#18, #19).
  - Hubs are drawn heavier than the notes beside them.
  - A hub with sub-hubs and more than 5 notes of its own gathers those notes under one brace, *Loose notes*, after the sub-hubs.
  - The review has a seventh mark, *Hub with loose notes*, for the hubs that mix both.

## 0.2.0 — 2026-12-26 · New name and synoptic view

- **Synoptic view** (#10, #13): the vault as a chart of braces, from the root to every note.
  - Braces fold, levels open together, and the titles of open braces follow the scroll. Only what is on screen is drawn, so a vault with a thousand notes opens at once.
  - A review marks six kinds of weak spots in the hierarchy (disconnected notes, redundant parents, notes their parent doesn't list, almost empty and crowded hubs, notes linked mostly elsewhere), explains each one and can leave only those on the chart.
  - A note with two parents says so, with a dotted line to the other one.
  - Paper in a light theme, a chalkboard in a dark one. Works with the keyboard.
- **Commands**: *Open synoptic view* is new, and *Switch to the next view* replaces *Switch between galaxy and brain*.
- **Fixed**: note templates were drawn as notes called `{{title}}` in every view (#12, #13).
- **New name: Vaultscapes - Second Brain Visualizer** (#9, #11), because the plugin is no longer only a galaxy. It was *Second Brain Galaxy*.
  - The plugin's id and folder change from `second-brain-galaxy` to `vaultscapes`, so Obsidian sees it as another plugin: if you installed 0.1.0, delete the old folder and enable the new one. Your notes are not touched.
  - The repository moved to `CrisLottz/vaultscapes`; GitHub redirects the old address.

## 0.1.0 — 2026-12-22 · Galaxy and brain

The first release.

- **Galaxy view** (#1, #4): the vault in 3D as a spiral galaxy.
  - The root note is the core, each area hub a spiral arm, its sub-hubs and projects star clusters along the arm, and every note a star placed by its parent links.
  - There are no physics: a note sits in the same place every time, and adding a note doesn't move the other clusters.
  - Hover a note and rays light up to everything it links to. Search finds a note and flies to it.
- **Vault model** (#3):
  - It reads only Obsidian's metadata cache (frontmatter, resolved links, modification times), never the notes' text.
  - The parent property is configurable (`up` by default), and notes that never reach the root float in a halo.
- **Brain view** (#7): the same vault drawn as a brain.
  - Each area lives in the region whose job it resembles: work in the frontal lobe, knowledge in the temporal lobe, personal life in the limbic system. The region is picked from keywords in English or Spanish.
  - A Galaxy / Brain switch and commands open either view, and the choice is saved.
- **No network, nothing personal** (#1, #5, #6):
  - CI fails if the bundle can reach the network and scans the repository for secrets and personal data.
  - Every image comes from a fictitious demo vault that the repository generates.
- **Releases** (#8): tagging a version publishes `main.js`, `manifest.json` and `styles.css` with their SHA-256, the files Obsidian installs.
