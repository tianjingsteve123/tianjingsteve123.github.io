# Tianjing Zhang — personal homepage

An English personal homepage for [tianjingsteve123.github.io](https://tianjingsteve123.github.io/). The homepage is laid out as a lab notebook on a café counter: crema paper, espresso ink, one roasted-copper accent, monospace metadata, numbered sections, and thin rules. It grew out of the visual language of the [Kīlauea essay](https://tianjingsteve123.github.io/kilauea/en/).

## Edit and preview

The complete site is in `site/`. Edit `site/index.html` for biography, research, and writing; edit `site/styles.css` for the base layout and `site/proposal.css`, which loads after it, for the presentation layer. The homepage loads `site/workspace-feature.css` for its typography, masthead, section layout, search, and music bar. The homepage requires no build step or JavaScript dependency. The local `demo-motion.js` handles lazy loading of video posters. The full interactive demos are self-contained HTML artifacts served from `site/demos/`.

```sh
python3 -m http.server 8862 --directory site --bind 127.0.0.1
```

Open `http://127.0.0.1:8862/`. Check desktop and mobile before publishing. Commits on `main` deploy the `site/` directory through GitHub Pages.

Local stylesheets, scripts, the favicon, the demo videos and the two enlargeable paper figures are linked with a `?v=` cache fingerprint: the first 12 hex digits of the file's SHA-256. Recompute it when a file changes, in `site/index.html` and, for `styles.css`, `proposal.css` and `favicon.svg`, also in `site/404.html` and `site/research/imaging-notes/index.html`. The research notes link to their own fingerprinted `reading.css`:

```sh
shasum -a 256 site/proposal.css | cut -c1-12
```

The homepage AI drug discovery cover uses the same network illustration as the published article. Run `python3 tools/sync_workspace.py` after publishing a new briefing. It refreshes the headline from the rendered `#aidd` section and both daily links. The cover must link directly to that section. The older PNG remains available for existing links.

For a lead comparing two benchmarks, the optional `highlights.aidd.homepage_ratios` in the weekly issue selects two published metric IDs and their short labels (`rows`), the baseline and comparison labels in order (`series`), and a `caption`. See the 2026-12-21 issue. The generator computes each ratio from its own baseline and checks the figures against the published article. A new lead without matching data returns to the illustrated cover automatically.

Home shows the Inference Daily and Deals headlines below their respective previews. Each `data-home-brief` paragraph includes its own date and permalink. The four illustrated selections under “From my notebook” are handpicked in `site/index.html` and use existing lightweight images. Keep their links pointed at the original articles or section anchors.

Run `node tools/homepage-previews.cjs` with Sharp 0.35.5 available to regenerate the previews, responsive photos, video posters, and lossless wordmarks from the original images. Apply the printed fingerprints to the corresponding homepage URLs, including each width in `srcset`. Use the same versioned sharing image on the homepage and in Workspace. No image processing is needed at deploy time.

The two paper figures have `-240` and `-360` variants and the two story images have `-640`, `-960` and `-1280` variants next to the originals; the page picks one through `srcset`. The Kīlauea photo also has a `-1644` variant, which stands in for the 2200px original in its `srcset`; the original stays in the tree as the source of the variants. `site/assets/og-card.jpg` is the 1200×630 link-preview card and `site/apple-touch-icon.png` the home-screen icon; both use the homepage typography and colors. The card pairs the portrait with the personal introduction.

The seven Gallery thumbnails use AVIF with WebP fallbacks. Add `--photo-strip` to the preview command to rebuild these images alone. Homepage players use `data-poster` so hidden sections do not request every cover. Keep the matching no-script cover URLs in `site/workspace-feature.css` in sync.

Gallery players open `start.m3u8` on browsers with native HLS support. The exporter splits the first segment at existing keyframes and verifies the encoded samples and timestamps with ffprobe. Both renditions reuse the remaining segments. Keep `master.m3u8` and its files available for existing clients. The browser chooses between 960×540 with the original AAC stream and a synchronized 416×234 rendition with stereo AAC at 80 kbit/s. Browsers may start with the smaller rendition. Each video also has a 960×540 H.264 fallback (`-inline.mp4`) and a link to the original HD file. Run `python3 tools/gallery-streams.py` with FFmpeg and ffprobe available to package a new inline file and generate chapter cues. The folder name includes the first 12 digits of the inline file's SHA-256. Update the playlist source, any chapter track, both MP4 sources, the HD and fallback links, the poster, and their fingerprints together. Preserve the AAC stream, chapter markers and original timestamps. Keep the MP4 index at the front for progressive playback and verify that the inline and original files have the same duration and audio stream checksum. Keep Gallery players at `preload="none"` so visiting the page or viewing a poster does not download the recording.

The song selectors mirror the two chapter files. When a recording changes, copy each cue start time in seconds into its option value and keep the Chinese track title. The player waits for Play. Check both initial and subsequent seeks in Chromium and WebKit.

To check recovery, delay a noninitial HLS segment on a test server. After six seconds of waiting, an active, visible player should retry at the same position on the smaller stream. If that stream also stalls for twelve seconds, it should try the inline MP4. Repeat with a manual pause during the wait. The player should stay paused without switching sources.

The field note at `site/research/context-memory/` compares illustrative BF16 tensor storage. Its source inputs are the site's KV cache worked example and the December 13 Fold-CP lesson. Keep the fallback calculation, visual scale and Python example in sync with `memory.js`. Refresh the local CSS and script fingerprints after edits.

## Editorial sources

See [sources and image provenance](docs/sources.md). Career information came from the user's supplied LinkedIn profile text; publication authorship and metadata were checked against primary records. Preprints remain labeled as preprints. The profile photo came from the matching public Google Scholar account. Private account analytics and personal email addresses are excluded.

The Kīlauea essay remains in its separate repository. Its existing English and Chinese URLs are linked from the homepage.

## Daily links on the homepage

The [homepage](https://tianjingsteve123.github.io/) links to one article from each daily publication. The biology link goes to the first case in the latest published Deals edition. The computing link opens the public Hugging Face Trending section with its own observation date. Without a snapshot it falls back to the first sourced developer article. Both use dated permalinks. A date without a new story leaves that publication on its last available article.

Run `python3 tools/sync_workspace.py` after publishing an issue locally. Pages runs it again before upload so either feed can advance independently. It refreshes the shared Workspace directory, homepage previews and `site/feed.xml`. The RSS feed includes up to 14 dated entries per briefing stream and selected notebook features. Feed dates use the start of the issue day in Shanghai. Technology uses the publication date and permalink of each rendered `/digital-biology/daily/YYYY-MM-DD/` brief. Only content already under `site/` is eligible. Add new standalone writing to `ESSAYS` in `tools/notebook_feed.py` and run the same sync command. No browser fetch, credentials or third-party services are required. Use `--check` to check an already rendered copy.

Homepage search reads related article links from the feed only when opened. Each training or inference issue keeps one RSS entry. A Chinese lead links to its original story and identifies the language. An optional entry in `editorial/home-previews.json` maps its exact article path to `original` and `english` titles. The translation applies only while the source title matches. An English revision automatically replaces it. Keep the homepage and sharing card free of job titles. Link to LinkedIn for career details.

```sh
python3 -B tools/check_computer_science.py
python3 -B -m unittest discover -s tools -p 'test_*.py'
node --test tools/test_lab_models.cjs
```

These offline checks include the cardiac download and its four bundled tests, the GPU trace reader and the KV and warp calculators. For the December 21 InferenceX article, run `python3 tools/check_inferencex_dec21.py --fetch` to compare the two public responses or pass the two saved JSON files in baseline-first order. Report the p90 inter-token latency directly. Its reciprocal describes a rate at that latency threshold, which differs from the 90th percentile of speed. Distinguish simultaneous requests, per-GPU throughput and per-request latency.

## Computer Science workspace

### Robot RL and Robotics Daily

[Robot RL](https://tianjingsteve123.github.io/computer-science/#robot-rl) and its [Chinese edition](https://tianjingsteve123.github.io/computer-science/#robot-rl/zh) share six experiments in `site/computer-science/robot-lessons.js`. Keep the identifiers stable. The course moves from ACT and SmolVLA to π0.5 adapters, MuJoCo PPO, supervised hardware trials with HIL-SERL, and direct VLA post-training. The two-grasp calculator illustrates a finite teaching problem. GPU memory examples specify their implementation and hardware. Lab automation is an optional set of observation exercises and external demo links. Check asset licenses before reusing media. Keep the three Robot RL asset fingerprints and the app script fingerprint current in the workspace HTML.

[Robotics Daily](https://tianjingsteve123.github.io/computer-science/#robotics) is a separate English publication. At 11:30 in Shanghai, compare the latest published cutoff to the current review time. Allow a 48-hour overlap for late changes. Check primary sources for dates, versions, code, benchmarks and release status. Publish once on days with substantive developments, retaining old permalinks. Omit quiet days, minor churn and repeat coverage.

- Cover robot fine-tuning and reinforcement learning first. Follow LeRobot, OpenPI, GR00T, MuJoCo Playground, SO-101 and RLinf. Distinguish rollout evidence from open-loop scores, and upstream memory reports from new measurements. Include at most one short lab automation item when useful.
- Put the English issue at `site/computer-science/robotics/YYYY-MM-DD.json` and prepend the day once to `robotics-issues.json`. Use `date`, `cutoff` (Shanghai, YYYY-MM-DD HH:MM), `lead` and `communities`. From the second edition, record the previous cutoff in `start`. The supported project names are `Fine-tuning`, `Robot RL` and `Lab automation`. Omit empty sections. Give each article a stable unique slug in `id`, plus `title`, `status`, `body`, `implication`, and labeled HTTPS links in `refs`. Include the original `sourceDate` for dated developments.
- Follow the Pages checks above in a build copy. Verify dated and story links, desktop and mobile layouts, site search, and one Robotics Daily RSS item per issue with related story links. Keep the homepage computing lead on Inference Daily.

### Training Daily

[Training Daily](https://tianjingsteve123.github.io/computer-science/#training) has its own schedule, issue index, dated links and RSS category. The homepage computing headline continues to use Inference Daily.

Write an English issue in `site/computer-science/training/YYYY-MM-DD.json` and add the date once to `site/computer-science/training-issues.json`, newest first. The [first issue](site/computer-science/training/2026-12-26.json) covers the opening review window. On later days start at the last published training cutoff, use Shanghai time for both timestamps and check for late merges before publishing. Keep the original source date on backfills. Skip quiet days and retain working links.

- Follow Ray Train, RLlib and cluster scheduling in `ray-project/ray`, distributed training in `pytorch/pytorch`, sharding and parallelism in `NVIDIA/Megatron-LM` (Megatron Core), and reinforcement learning in `verl-project/verl`. Only include projects with substantiated changes. Keep general serving releases in Inference Daily.
- Use the fields `date`, `start`, `cutoff`, `lead` and `communities`. Each project has a nonempty `articles` array. Preserve each article’s stable `id`, `sourceDate`, `status`, `title`, `body`, `implication` and labeled `refs`. Lead with an upstream pull request, commit, release or documentation and link to the relevant code or evidence. Separate merge and release status, correctness tests and timed benchmarks. Report speedups only for comparable workloads, specifying hardware, scale and training quality. The optional PyTorch `rankValues` field illustrates row and column sums of four integer inputs.
- Run `python3 -B tools/check_computer_science.py` to validate both editions. Test `#training/YYYY-MM-DD/<article-id>` and `#daily` on desktop and mobile. Pages builds the feed from both indexes with `tools/sync_workspace.py`. Daily content updates require only the training issue and index.

### Inference Daily

Write each English issue in `site/computer-science/daily/YYYY-MM-DD.json` and add its date to `site/computer-science/issues.json` once, newest first. The [December 17 issue](site/computer-science/daily/2026-12-17.json) is the first developer brief. The date selector starts with this issue. Earlier industry reports keep their original `events` format for old bookmarks only.

- Set `date` to the filename date, `cutoff` to Beijing time in `YYYY-MM-DD HH:MM`, and `lead` to a short summary.
- Check only `vLLM`, `SGLang`, `Strata`, `Hugging Face` and `InferenceX`. Each `communities` entry names one `project` and lists its `articles`. Cover developer work that changes inference, frontier model training or serving, and measured performance.
- Verify every model version against current public release notes, official model cards and publisher documentation on each run. Distinguish the flagship, the newest public weights, API availability and announcements. Never relabel historical benchmark results with a newer model name.
- Lead Hugging Face with frontier releases and substantial changes to model capabilities. Compare the public [Trending panel](https://huggingface.co/?activityType=all&feedType=for-you) with [Models](https://huggingface.co/models?sort=trending) and the [public API](https://huggingface.co/api/models?sort=trendingScore&limit=100). Use the unfiltered order. Distinguish popularity from benchmark results. Cover training, tasks, access, licenses and limitations. Keep deployment-only measurements in the developer or InferenceX section.
- Store the public snapshot on the Hugging Face group under `trending`. Set `observedAt` to an ISO timestamp with +08:00 and `models` to at least the top five unmodified owner/model IDs in rank order. Summarize the observation in `note`. The renderer prints the time. Keep the observation separate from the article’s release date and the daily editorial cutoff. The December 21 issue includes a December 22 refresh. If the ranking cannot be verified, omit the snapshot and describe the gap. Group related weights in one story while preserving raw ranks in the snapshot.
- Check MiniMax M4 and successors, Z.ai GLM, NVIDIA Nemotron, Thinking Machines Inkling and Meta Muse even when absent from trending. In the Hugging Face section use `family` (`MiniMax`, `GLM`, `Nemotron`, `Inkling` or `Muse`) for a version profile with an official publisher link. Publish a new profile only for a material change.
- Check [InferenceX News](https://inferencex.semianalysis.com/news) and its [feed](https://inferencex.semianalysis.com/news/feed.xml) for model optimizations. Prefer matched before/after runs. Cite news and exact results, distinguish publication and run dates, and explain any differences in model, hardware, software or workload.
- Keep the issue to `date`, optional `start`, `cutoff`, `lead` and `communities`. Do not add hardware procurement, corporate finance, lessons, practice commands or watchlists. Leave quiet projects empty. Do not reuse old stories to fill a quota. Only publish new material when the sources can be verified.
- From December 19, include a `sourceDate` on each story. Use the Beijing calendar date for timestamped changes and retain the source date for date-only benchmark notices. Distinguish aggregate throughput, per-user latency, price and task quality. Report the model, hardware, precision, workload, baseline and any warning relevant to the comparison.
- Give each article a stable lowercase `id` using letters, digits and hyphens. Keep IDs unique within the issue and distinct from project names. Use `status` to distinguish releases, merges, proposals and user reports. State the change in `title` and `body`, then explain the practical consequence in `implication`.
- Supply `refs` as `[label, HTTPS URL]` pairs. Include a primary source from the project repository or its official documentation. Verify dates, benchmark conditions and release status at the source.
- An optional `chart` names a `label`, a `unit` and `rows` of `[label, value]` pairs. Use finite nonnegative numbers with at least one positive value.

Run `python3 tools/check_computer_science.py` from the repository root for an offline check of the index, issue fields, identifiers, references and chart data. Open `/computer-science/#daily/YYYY-MM-DD` in the browser to review the issue and follow its links. The offline check does not fetch sources.

Refresh asset fingerprints in `site/computer-science/index.html` when scripts or styles change. Preserve note IDs, episode order and browser progress keys so saved links and course progress survive updates.

## Digital Biology courses

The Technology page opens with the current issue and its measurements. The three illustrated courses appear in the course directory. Legacy course fragments on the landing page point to that directory. Each title and primary button opens its course. Secondary links lead to the molecular network, binding models and budget model. The directory links to the 1UBQ structure, model benchmarks, and the full lesson library.

The course directory uses `course_gallery()` in `tools/render_biology_weekly.py`. The two chapter covers and shared styles live in `site/digital-biology/illustrations/`. The receptor drawing is schematic. The processor bars use the five illustrative scores from the argmax example. The plate illustrates laboratory capacity. Stage the independent atlas with `python3 tools/illustrated_course.py --course-root /path/to/course-workspace --atlas-only`. To refresh the other chapters and approved library, run the following commands.

```sh
python3 tools/illustrated_course.py --course-root /path/to/course-workspace --export /path/to/approved-course-export
python3 tools/illustrated_course.py --course-root /path/to/course-workspace --chapters-only
python3 tools/render_biology_weekly.py
python3 -m unittest discover -s tools -p 'test_*.py'
```

The staging tool checks exact figure contents and immutable lesson history, adds public navigation and metadata, and copies only public artifacts. It does not approve scientific content or modify the learner's local progress. Review the actual landing page, both chapters and Deals at desktop and phone widths before publishing.

## Digital Biology Workspace

The [Chinese Pairformer lesson](https://tianjingsteve123.github.io/digital-biology/pairformer-zh/) follows a schematic 120 aa VHH and 280 aa antigen through AF3's single/pair representations, Pairformer and atom-level diffusion. The standalone page uses inline SVG and local controls, with a static overview alongside it. It explains operations and tensor shapes; no model inference, molecular coordinates or measured attention values are presented. Keep the diagrams, accessible labels and numerical examples aligned with the pinned official sources. Preserve the page's silent presentation and check its controls and text at desktop and phone widths.

The homepage navigation opens [Digital Biology Workspace](https://tianjingsteve123.github.io/digital-biology/workspace/) directly. Bookmarks at [#workspace](https://tianjingsteve123.github.io/#workspace) and `#demos` resolve to the same page. The two research topics and the three GitHub projects also appear in the static homepage fallback.

Edit `editorial/workspace.json` for the cofolding and industry links. Keep the collection title aligned with `editorial/digital-biology/research-notes/research-2027.json`. Run `python3 tools/render_research_collection.py` after editing that collection, then `python3 tools/sync_workspace.py` for both static directories, search indexes and stylesheet versions. The daily previews appear on the homepage profile.

Edit the project cards in `editorial/workspace-projects.html` and run the same sync command. Each card links to its demo, source directory and study. Older bookmarks still open the RFD4, OpenMM and cardiac mapping studies. The workspace keeps the project notes, run records and backup tools under `#lab/Projects`. Existing backups retain earlier record types, including industry notes.

- [RFdiffusion4 / RFD4-Proteina](https://tianjingsteve123.github.io/demos/rfd4/): an interactive replay of six backbone designs from a scaled-down reference model trained on synthetic geometry. The original Chinese viewer is copied from the public `digital-bio` project with its MIT licence.
- [cuPotential × OpenMM](https://tianjingsteve123.github.io/demos/cupotential/?lang=en&mode=workbench&autoplay=0): a Workbench, Story and Report built exclusively from the project's public synthetic sample. Its values are illustrative and do not report measured performance.
- [3D cardiac mapping](https://tianjingsteve123.github.io/demos/cardiac-eam/) connects the ARGO left ventricular map to 157 recordings at 132 sites. The viewer includes synchronized electrograms and ECG, a voltage window, an activation replay, a registration offset test and a directed graph. See the [experiments](site/demos/cardiac-eam/experiments.md) for reproduction instructions. See the [rendering instructions and data license](site/demos/cardiac-eam/PREVIEW.md).

The two molecular projects live in [digital-bio](https://github.com/tianjingsteve123/digital-bio). The exact source revision, data scope and notices are recorded in [sources](docs/sources.md). The Pages workflow checks the example package and renders the two daily links. Training, simulations, benchmarks and the demo frontend build run separately.

## Project preview assets

The project previews use silent H.264 loops with WebP posters in `site/assets/demos/`.
Previews play in view unless the visitor prefers reduced motion or data saving. The homepage keeps the same cards in a `noscript` fallback so the profile does not fetch the videos.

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

