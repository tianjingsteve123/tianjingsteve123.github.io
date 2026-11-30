# cuPotential homepage preview source

This small entry point reuses the complex view's Mol* renderer, pocket definition,
ligand groups and committed synthetic coordinates. It does not alter the full
Workbench application at `../index.html`.

## Source and scope

- Upstream: https://github.com/tianjingsteve123/digital-bio
- Fixed revision: `aee2d097e2df240fd4112a3235498a9184c1a62f`
- Dashboard: `projects/26-cupotential-openmm-md/viz/on_off_dashboard`
- Input: `src/data/sample.json`, specifically `structures.tyk2_site`.
- Sample SHA-256: `1d156bbab0f5ff49f704a7898cf2cd539b76933a2d5f94f7786324682e552cbb`
- Renderer: Mol* 5.13.1. See `../THIRD_PARTY_NOTICES.txt` and
  `../DATA_PROVENANCE.md` for the full demo's provenance and notices.

Every atom in this input is synthetic. The animation rocks the camera ±10°
over 16 seconds and fades the two unique ligand groups as λ moves 0 → 1 → 0.
It does not animate a molecular dynamics trajectory or run cuPotential, and
contains no measured performance or validated scientific result. The camera,
opacity and their first derivatives meet at the loop boundary.

## Rebuild

Use a checkout at the exact revision above. In its dashboard directory, install
the existing lockfile's dependencies:

```sh
pnpm install --frozen-lockfile --ignore-scripts
```

Then run this directory's build script, passing that dashboard directory:

```sh
bash build-preview.sh /absolute/path/to/digital-bio/projects/26-cupotential-openmm-md/viz/on_off_dashboard
```

The script copies only the three preview source files into the dashboard,
builds a separate Parcel entry, and writes `../preview.html`. It does not run
the original `build.sh`, change `src/data/results.json`, or overwrite the full
demo. The build was checked with Node 24.22.3, pnpm 11.25.0 and Parcel 2.16.4.
To write somewhere else, pass an absolute output path as the second argument.

## Playback and capture

- Interactive: `../preview.html?autoplay=1`
- Clean recording source: `../preview.html?capture=1&autoplay=0`
- The layout follows the viewport; verified at 822×400, 542×365 and 280×300.
- Reduced motion starts still; an explicit Play is allowed.
- An embedded preview starts paused until its same-origin parent sends
  `{ type: "demo-visibility", visible: true }`. Offscreen/hidden messages pause
  it, and manual Pause persists across visibility changes. The message checks
  both `event.origin` and `event.source`.
- Document visibility also gates animation. Pause freezes the camera and the
  ligand fade together. The engine's separate spin is always off.

After `window.cupotentialPreview.status().ready` becomes true:

```js
const preview = window.cupotentialPreview;
preview.pause();
await preview.renderAt(4000); // milliseconds; deterministic position in a 16s loop
preview.status();           // ready, playing, visible, time, lambda, camera, loopSeconds
await preview.exportPng(1); // PNG data URL, with molecular labels and a synthetic caption
```

`setTime(seconds)` is also available. `renderAt` and `setTime` wait two browser
animation frames after applying the camera and opacity. Use `autoplay=0` for
offline capture and sample `0 <= t < 16000` (do not duplicate the endpoint).
The underlying WebGL canvas preserves its drawing buffer and can be read with
`canvas.toBlob`. Canvas capture does not include the DOM labels or badge;
retain a clear **Synthetic sample** caption when publishing those frames.
`exportPng` uses the renderer's image pass and includes the molecular labels,
but is slower than direct canvas capture.

## Validation

- Parcel build and TypeScript check passed.
- First and last camera at 0 and 16 seconds are exactly equal; the camera at
  4 seconds differs and λ is 0.5.
- Direct canvas PNG was nonblank; desktop and phone screenshots were inspected.
- Play/Pause, reduced-motion initial state and explicit Play were browser-tested.
- Same-origin parent visibility and origin rejection were browser-tested.
