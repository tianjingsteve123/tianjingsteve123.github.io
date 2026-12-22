# Homepage replay adaptation

The full viewer is available at `./`. The optional compact English preview is
`./?embed=1&autoplay=1`; `autoplay=0` starts on a static final structure.

The recorded JSON payload is unchanged from the upstream artifact at
`tianjingsteve123/digital-bio`, revision
`aee2d097e2df240fd4112a3235498a9184c1a62f`,
`projects/26-rfd4-proteina/viz/denovo_design/index.html`.
The original MIT license is retained in this directory.

This is a recorded run of a scaled-down reference model trained on synthetic
geometry. It does not use the official RFdiffusion4 weights and does not establish
foldability. Playback interpolates stored coordinates; its timing is editorial,
not a molecular-dynamics timescale. Colors use the source viewer's geometry-based
secondary-structure assignments.

## Playback

The preview has six designs, an English Play/Pause button and a flow-time scrubber.
It respects reduced motion, freezes on Pause, and stops scheduling animation
frames when its document is hidden. An iframe initially remains frozen until its
same-origin parent sends:

```js
iframe.contentWindow.postMessage(
  { type: 'demo-visibility', visible: true }, location.origin
);
```

Send `visible: false` when it leaves the viewport. Messages are accepted only
from the same-origin parent. The iframe announces `{ type: 'demo-ready' }` when
its controls are ready.

## Deterministic capture

Open `./?embed=1&capture=1&autoplay=0` at 960 × 600 CSS pixels.
This removes preview controls and leaves the original Canvas renderer.

```js
window.rfd4Preview.renderAt(600);   // noise hold; milliseconds
window.rfd4Preview.renderAt(8500);  // final-design hold
const canvas = document.querySelector('#scene');
```

`renderAt` freezes the live clock and deterministically renders the requested
position in a 12,000 ms loop. The timing is: 0–0.5 s fade in; 0.5–1.5 s noise
hold; 1.5–8.5 s denoising; 8.5–11.5 s final hold; 11.5–12 s fade out. Camera scale
is fixed across all frames of a design. Flow time advances uniformly and stored
frames are linearly interpolated in coordinate space. No source coordinates are
changed. At 30 fps, capture 360 frames at `frame * 1000 / 30`.

## Replay controls and references

The [English replay](./?embed=1&autoplay=0) supports dragging to turn the camera,
scrolling or pinching to zoom and double-clicking to reset. With the canvas focused,
use the arrow keys, +/−, 0 and Home/End. Pick a different design to pause at the
same flow time and camera pose. Press C to switch back and forth between the last
two selections. The detailed viewer keeps the selected frame across designs.

Interaction references include [AtomWorks Studio](https://web.rfd4-proteina.org/)
and the [web demo at 1:05:30](https://www.youtube.com/watch?v=pVfDxmH0awY&t=3930s)
in the RFD4-Proteina authors’ talk, especially the [review of multiple outputs](https://www.youtube.com/watch?v=pVfDxmH0awY&t=4232s).
The viewer uses only the existing local recording. These links load on demand.
