# Tianjing Zhang — personal homepage

An English personal homepage for [tianjingsteve123.github.io](https://tianjingsteve123.github.io/). The warm paper palette, Georgia headings, restrained red accent, numbered sections, and thin rules continue the visual language of the [Kīlauea essay](https://tianjingsteve123.github.io/kilauea/en/).

## Edit and preview

The complete site is in `site/`. Edit `site/index.html` for biography, demos, research, and writing; edit `site/styles.css` for the homepage layout. The homepage requires no build step or JavaScript dependency. A small `demo-motion.js` controls the two local animation previews. The full interactive demos are self-contained HTML artifacts served from `site/demos/`.

```sh
python3 -m http.server 8862 --directory site --bind 127.0.0.1
```

Open `http://127.0.0.1:8862/`. Check desktop and mobile before publishing. Commits on `main` deploy the `site/` directory through GitHub Pages.

## Editorial sources

See [sources and image provenance](docs/sources.md). Career information came from the user's supplied LinkedIn profile text; publication authorship and metadata were checked against primary records. Preprints remain labeled as preprints. The profile photo came from the matching public Google Scholar account. Private account analytics and personal email addresses are excluded.

The Kīlauea essay remains in its separate repository. Its existing English and Chinese URLs are linked from the homepage.

## Digital biology demos

- [RFdiffusion4 / RFD4-Proteina](https://tianjingsteve123.github.io/demos/rfd4/): an interactive replay of six backbone designs from a scaled-down reference model trained on synthetic geometry. The original Chinese viewer is copied from the public `digital-bio` project with its MIT licence.
- [cuPotential × OpenMM](https://tianjingsteve123.github.io/demos/cupotential/?lang=en&mode=workbench&autoplay=0): a Workbench, Story and Report built exclusively from the project's public synthetic sample. Its values are illustrative and do not report measured performance.

Both source projects live in [digital-bio](https://github.com/tianjingsteve123/digital-bio). The exact source revision, data scope and notices are recorded in [sources](docs/sources.md). The Pages workflow publishes the already-built files; it does not run training, simulations, benchmarks or the demo frontend build.

## Homepage animations

The homepage uses silent H.264 loops with JPEG posters in `site/assets/demos/`.
They load and play when visible, pause offscreen or in a hidden tab, and respect
manual Pause. Reduced-motion users can choose Play. The videos also provide
native controls when JavaScript is unavailable. Full interactive links remain
available below each preview. The combined videos are about 0.83 MB.

The RFD4 capture interface and scientific scope are documented in
[`site/demos/rfd4/PREVIEW.md`](site/demos/rfd4/PREVIEW.md). The separate
cuPotential capture source, fixed upstream version and reproducible build are in
[`site/demos/cupotential/preview-source/`](site/demos/cupotential/preview-source/).
Capture each renderer at 960×600, sample `renderAt(frame * 1000 / 30)` for 360
RFD4 frames or 480 cuPotential frames, and save the canvas as numbered PNGs.
Encode with FFmpeg:

```sh
ffmpeg -framerate 30 -i frames/%04d.png -c:v libx264 -preset slow -crf 20 \
  -pix_fmt yuv420p -movflags +faststart -an loop.mp4
```

The RFD4 poster is frame 255; the cuPotential poster is frame 120. Preview
timing is editorial; neither animation establishes physical folding, measured
performance or experimental validity. Preserve the visible scope labels.
