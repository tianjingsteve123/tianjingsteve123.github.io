# Content and image sources

## Chinese Pairformer and diffusion lesson — December 26, 2026

The [Chinese lesson](../site/digital-biology/pairformer-zh/index.html) uses a user-specified teaching example of a 120 aa VHH plus 280 aa antigen. No sequences were supplied and no model was run. Its tensor diagrams, triangle relations and workflow highlights are original instructional graphics, not measured embeddings, attention maps, predicted coordinates or experimental results.

Architecture and defaults were checked against [Abramson et al., Nature (2024)](https://www.nature.com/articles/s41586-024-07487-w) and official AlphaFold 3 source at commit `0b0f0aab26bae51b04298ab22fd4a45acad87873`: `model/model.py`, `model/network/evoformer.py`, `modules.py`, `diffusion_head.py`, `diffusion_transformer.py`, `atom_cross_attention.py`, `model/features.py` and `docs/output.md`. [Pinned source tree](https://github.com/google-deepmind/alphafold3/tree/0b0f0aab26bae51b04298ab22fd4a45acad87873/src/alphafold3). The [CoFold protocol](https://cofoldarena.ai/methodology) supplies the ten-trunk-pass, one-seed, five-sample benchmark setting. AF3's widths, 48 Pairformer blocks and 24 diffusion Transformer blocks are implementation-specific; they must not be generalized to OFold or every AF3-like model.

Standard unmodified protein residues and no additional molecules give 400 unpadded tokens. The atom count remains unspecified. Pair features are directed latent vectors, not distances or calibrated binding probabilities. Simplified equations omit normalization, masks, gates and projections where stated. Atom-local attention follows index windows, and the final atom decoder participates in a denoising step rather than directly delivering a solved experimental structure. The lesson remains silent and makes no external API calls.

Checked October 4, 2026. These notes document the public claims used in the homepage; they are not a full CV.

## Biography and career

[Tianjing Zhang's LinkedIn profile](https://www.linkedin.com/in/tianjing-z-steve/) and profile text supplied by its owner support the displayed role and career titles and dates. The owner supplied the education levels, project descriptions, and the account of his 2018 move into healthcare AI.

The Education entries follow LinkedIn’s school, degree, and date format. The degree fields and attendance dates come from [Tianjing Zhang’s ResearchGate profile](https://www.researchgate.net/profile/Tianjing-Zhang). His [BIO KOREA 2025 speaker CV](https://www.scribd.com/document/973084314/5-7-i-i-i-i-i-10i-i-i-Bio-Korea-2025-e-i-%25C2%25B5) also lists the degree levels, fields, and graduation years. LinkedIn’s detailed Education section was unavailable for comparison.

The named research workbenches in About use the product names published by their makers. [Claude Science](https://claude.com/product/claude-science) · [Rosalind Workbench](https://openai.com/rosalind/) · [Tencent Healthcare BioNexus](https://developer.cloud.tencent.com/article/2797277)

The owner supplied two additional career records on October 4, 2026: Cedars-Sinai, Research Associate II, 2012–2013, Greater Los Angeles Area, USA, pre-clinical MR imaging research; and Neusoft Medical, Intern, July–September 2009, Shenyang, China, a software engineering project. These support the added biography sentence and timeline rows. No Cedars-Sinai department is inferred. Later MRI publications corroborate collaboration with Cedars-Sinai researchers, but their author affiliations do not establish the earlier employment record.

[The exact Google Scholar profile](https://scholar.google.com/citations?user=bsWjq1UAAAAJ&hl=en) displays Tianjing Zhang, NVIDIA, a verified nvidia.com email domain, and a Homepage link to the same LinkedIn profile. It supports the profile identity and research selection. The actual email address is neither needed nor published.

## Selected coauthored research

1. **Automatic machine learning based on native T1 mapping can identify myocardial fibrosis in patients with hypertrophic cardiomyopathy.** Wan-Lin Peng, Tian-Jing Zhang, et al. [European Radiology](https://doi.org/10.1007/s00330-021-08228-7), 32(2), 1044–1053, 2022. The publisher's Additional information explicitly states: “Wan-Lin Peng and Tian-Jing Zhang contributed equally to this work and should be considered as co-first authors.” The published hyphenated author spelling matches the exact Scholar profile, Philips affiliation, title and DOI. Cite the 2022 issue year; online publication was September 3, 2021.
2. **Spontaneous Pneumomediastinum: A Probable Unusual Complication of Coronavirus Disease 2019 (COVID-19) Pneumonia.** Jing Wang et al. [Korean Journal of Radiology](https://doi.org/10.3348/kjr.2020.0281), 21(5), 627–628, 2020. [Journal-provided full text in PMC](https://pmc.ncbi.nlm.nih.gov/articles/PMC7183829/) and [PubMed](https://pubmed.ncbi.nlm.nih.gov/32323507/) name Tianjing Zhang, third of four authors, with Philips affiliation. This is a letter. The complete 71-record Scholar profile, with its load-more control disabled, showed 152 citations on October 4, 2026; the next highest record had 89. “Most cited” is limited to that profile and explicitly dated on the homepage. No lead-author role is claimed for this letter.
3. **Left Ventricular Myocardial Deformation on Cine MR Images: Relationship to Severity of Disease and Prognosis in Light-Chain Amyloidosis.** Ke Wan et al. [Radiology](https://doi.org/10.1148/radiol.2018172435), 288(1), 73–80, 2018. The complete [publisher-deposited author list](https://api.crossref.org/works/10.1148/radiol.2018172435) agrees with [PubMed](https://pubmed.ncbi.nlm.nih.gov/29664336/); Tianjing Zhang is author 9 of 13.
4. **A Cascaded Multi-Task Generative Framework for Detecting Aortic Dissection on 3-D Non-Contrast-Enhanced Computed Tomography.** Xiangyu Xiong et al. [IEEE Journal of Biomedical and Health Informatics](https://doi.org/10.1109/JBHI.2022.3190293), 26(10), 5177–5188, 2022. The complete [publisher-deposited author list](https://api.crossref.org/works/10.1109/JBHI.2022.3190293) agrees with [PubMed](https://pubmed.ncbi.nlm.nih.gov/35820011/); Tianjing Zhang is author 6 of 12. JBHI is the only verified IEEE journal venue in the inspected 71-record profile; CyberC, EMBC, and ICBECS entries are conference proceedings. The [official EMBS statistics page](https://www.embs.org/jbhi/statistics/) reports Journal Impact Factor 6.8 (2024), checked October 4, 2026. No newer dated value was established, and no impact-factor number or cross-journal ranking is displayed on the homepage.
5. **A fully automatic artificial intelligence–based CT image analysis system for accurate detection, diagnosis, and quantitative severity evaluation of pulmonary tuberculosis.** Chenggong Yan et al. [European Radiology](https://doi.org/10.1007/s00330-021-08365-z), 32(4), 2188–2199, 2022. Springer and its [Crossref record](https://api.crossref.org/works/10.1007/s00330-021-08365-z) include Tianjing Zhang. The issue year is 2022; the online-first date was November 29, 2021.
6. **Fold-CP: A Context Parallelism Framework for Biomolecular Modeling.** Dejun Lin et al., 2026. [arXiv:2603.14806](https://arxiv.org/abs/2603.14806). The primary author list includes Tianjing Zhang, and its full-text affiliation block identifies NVIDIA. Preprint status is retained.
7. **Latent generative search unlocks de novo design of untapped biomolecular interactions at scale.** Kieran Didi et al., 2026. [bioRxiv](https://doi.org/10.64898/2026.09.12.751118). The primary citation metadata and publisher-deposited [Crossref record](https://api.crossref.org/works/10.64898/2026.09.12.751118) include Tianjing Zhang with NVIDIA affiliation. Preprint status is retained. The DOI prefix is 10.64898, exactly as published.

The first two positions follow the owner's request: verified co-first authorship, then the most-cited Scholar record as of the check date. Published medical-imaging work precedes the two digital-biology preprints. Coauthorship is checked for every item. The co-first label is supported only for the native T1 mapping paper; contribution roles for the other papers are not inferred.

## Digital biology demos

Checked November 30, 2026 against the public [Digital Biology repository](https://github.com/tianjingsteve123/digital-bio) at commit `aee2d097e2df240fd4112a3235498a9184c1a62f`. Both projects were pushed on November 27, 2026. The homepage places these demos directly after the introduction and links each to its own public source directory.

- **RFdiffusion4 / RFD4-Proteina:** [project and reproduction notes](https://github.com/tianjingsteve123/digital-bio/tree/aee2d097e2df240fd4112a3235498a9184c1a62f/projects/26-rfd4-proteina), [demo guide](https://github.com/tianjingsteve123/digital-bio/blob/aee2d097e2df240fd4112a3235498a9184c1a62f/projects/26-rfd4-proteina/DEMO.md). The public, tracked `viz/denovo_design/index.html` is a self-contained replay with six designs, denoising trajectories and geometric scorecards. It records a scaled-down reference model trained on synthetic geometry, as documented by the project; it does not display official 435M-model design results or establish protein foldability. The homepage labels the original Chinese interface and recorded-run nature. The viewer is mirrored at `site/demos/rfd4/index.html` with its project MIT licence. Its source SHA-256 is `5162fceb6d178d3d9ca1d482252aa56d16b88e903081c2d34034a53e6a744933`. No private hosted link or local run data is used.
- **cuPotential × OpenMM:** [project and setup](https://github.com/tianjingsteve123/digital-bio/tree/aee2d097e2df240fd4112a3235498a9184c1a62f/projects/26-cupotential-openmm-md), [Workbench source and guide](https://github.com/tianjingsteve123/digital-bio/tree/aee2d097e2df240fd4112a3235498a9184c1a62f/projects/26-cupotential-openmm-md/viz/on_off_dashboard). The public source provides Workbench, Story and Report modes for molecular trajectories, ON/OFF comparisons and a relative binding free-energy workflow. The published preview is built only from the repository's synthetic sample. Its values are illustrative, not measurements or a speedup claim. The sample label and source notices are retained; the homepage link requests the supported English mode with autoplay off. No cuPotential simulation, inference or benchmark is run to produce this page.

The cuPotential frontend was built in an isolated checkout using the fixed dependency lockfile and `bash build.sh --sample`. The build's `src/data/results.json` is byte-identical to the tracked `src/data/sample.json` and declares `source=sample`. The self-contained page is 4,475,237 bytes with SHA-256 `bae84b7421b9a0825483c1b166decc32cd11faf96d6c6b0465e4b3ed25729e6e`. Third-party notices and the public source data's provenance/licences accompany it under `site/demos/cupotential/`. The source repository is unchanged.

### 3D cardiac mapping, December 19, 2026

The [English viewer](../site/demos/cardiac-eam/index.html) expands on the four waveforms in the [original project](https://github.com/tianjingsteve123/cardiac-eam-lab/tree/1fbc89378455da84f1d768cc8313ef34c58cc342). The author supplied the personal account of mentoring an intern and using GPT-6.3 Astra for research.

Orrù et al., [ARGO 1.0.0](https://doi.org/10.13026/8gh2-e660), [PhysioNet](https://physionet.org/content/argo/1.0.0/) and the [dataset paper](https://doi.org/10.1371/journal.pone.0350993) document the source. The public data and the adaptations, including the animation, poster, 157 three-channel waveform excerpts and interpolated map, are distributed under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). The [preview notes](../site/demos/cardiac-eam/PREVIEW.md) describe the rendering. The animation follows the published local activation times from sinus rhythm before ablation. It cannot identify a ventricular tachycardia circuit. The independent interpolation exercise and synthetic inverse problem are educational examples.

The expanded workbench uses all 157 records in [ARGO Pt1](https://physionet.org/files/argo/1.0.0/ARGODataset_Folder/Pt1/). See [examples and test conditions](../site/demos/cardiac-eam/experiments.md). The OpenEP coverage test uses a separate sample. The synthetic OpenDGM control uses an eight-site ring. The AugmentA check reads an atrial file independently. A synthetic offset illustrates registration sensitivity without measuring an electromagnetic tracker.

## Layout references

### Homepage animation adaptations — November 30, 2026

The homepage now uses rendered loops rather than embedding both complete
applications. The source JSON remains unchanged. The RFD4 viewer has an added
English compact/capture mode; its original upstream source hash above is a
provenance reference, not the hash of the adapted file. The adaptation directly
interpolates the 36 recorded frames of the first 96-residue design, uses a fixed
camera scale, and renders a 12-second loop with introductory and final holds.
It is a replay of the reference model, not a molecular-dynamics trajectory or
validation of foldability. The six-design full viewer remains available.

The cuPotential homepage loop uses the same Mol* complex renderer and synthetic
`structures.tyk2_site` input as the public Workbench. Its 16-second cycle rocks
the camera ±10° while the unique ligand groups fade with λ 0→1→0. This is an
illustrative transition between synthetic ligand states, not a simulation
trajectory. The full Workbench file is unchanged; its homepage link now selects
`sel=edge%3Acomplex`, as requested by the owner. Capture source and a reproducible
build script are distributed under `site/demos/cupotential/preview-source/`.

Both videos were captured from their actual browser-rendered canvases at
960×600, 30 fps, then encoded to H.264/yuv420p with no audio. No generative video,
invented molecular coordinates or new scientific run was used. Source licences
and third-party notices remain alongside the demos.

The December 2026 home page re-encode retained the original frame size, frame
rate and duration. Both previews scored above 0.996 full-frame SSIM against
the previous site encodes.

| Homepage asset | SHA-256 |
| --- | --- |
| RFD4 loop | `02c9bc3c951f1dcd05c101ba3fde4490ea7e74aa2555d98e15c40088ef62a064` |
| RFD4 poster | `4ad1c8437016aa5e250aa40fed8cb9a6c41df93694cb1f516f711af9038aca27` |
| cuPotential loop | `61c9d860f93cda2d38566b38c1a43458c07f28d6ec639a4ac428f7d1a4dc08a5` |
| cuPotential poster | `85eb75cb2638dca1da8cbb36c4e20e5088efeecca7681fc85cf70e11dfc147bb` |

### Reading layout

The owner requested small refinements inspired by engineering blogs. The rendered pages of [Andrej Karpathy](https://karpathy.ai/), [Simon Willison](https://simonwillison.net/), and [Julia Evans](https://jvns.ca/) were inspected on October 4, 2026. Visible link affordances and constrained reading widths informed subtle underlines on research and essay titles, local text-width caps, and a shorter Background paragraph. The existing warm-paper palette, photograph, numbered sections and static delivery are retained. These references are not an asserted popularity ranking.

## Images

- `site/assets/education/northwestern-linkedin.jpg`: purple and white [Academic N](https://www.northwestern.edu/brand/visual-identity/logos-lockups/academic-n/) avatar from [Northwestern University's official LinkedIn page](https://www.linkedin.com/school/northwestern-university/posts/?feedView=all).
- `site/assets/gallery/days-off/` contains seven images supplied by the author for “A Little Duo of Our Own”. The small WebP previews preserve the framing of the original JPEGs.
- `site/assets/gallery/`: the author's tennis and café photographs and videos, and his photographs of a drone show in Guangzhou. The archived `kilauea-mist.jpg` came from his [October Kīlauea visit](https://tianjingsteve123.github.io/kilauea/en/).
- `site/assets/education/northeastern-university-china.png`: official school badge from the [Northeastern University (China) English website](https://english.neu.edu.cn/).
- `site/assets/about/sport-music.jpg` and `site/assets/about/markets-engineering.jpg`: generated illustrations of the author’s interests.
- The digital biology workbench image was generated with built-in ImageGen. The diagram and panels are illustrative. [Image asset](../site/assets/about/digital-biology-workbench.jpg)

  **Generation prompt**

  > Use case: photorealistic-natural. Generate a new wide 3:2 editorial illustration for a modest sidebar image on an English engineering blog. Show a contemporary digital biology workbench: a matte monitor with a compact teal-and-amber protein ribbon diagram and a few understated analytical panels, beside a compact benchtop liquid-handling robot with a plate carrier. Both subjects must be readable even at 255 pixels wide. Compose one coherent laboratory still life at a slight diagonal, with the robot in the foreground and the monitor just behind it. Warm window light, muted cream, graphite, and brushed-metal details, softly blurred background, natural textures. Match the restrained feeling of documentary photography on warm paper. No people, logos, readable words, watermarks, or flashy science-fiction effects. The molecular graphic is an illustrative visual, not scientific data.
- `site/assets/tianjing-zhang.jpg`: the 256 × 256 original portrait from [Tianjing Zhang's public Google Scholar profile photo](https://scholar.googleusercontent.com/citations?view_op=medium_photo&user=bsWjq1UAAAAJ&citpid=5). Identity was checked through the profile's NVIDIA affiliation, name, and matching LinkedIn link, then the image was visually inspected. Reuse of the user's own profile portrait was authorized for this website. LinkedIn's own image could not be retrieved publicly; this is not claimed to be its current hosted photo. No image generation or retouching was used.
- `site/assets/kilauea.jpg`: USGS / K. Mulliken, July 28, 2026, public domain; reused from the published Kīlauea essay, which contains the original source and detailed media credits. The essay is presented as researched writing without implying a personal visit.
- `site/assets/kilauea-640.jpg`, `-960`, `-1280` and `-1644`; `site/coffee/coffee-setup-640.jpg`, `-960` and `-1280`; `site/assets/research/fold-cp-240.jpg` and `-360`; `site/assets/research/biomolecular-interactions-240.jpg` and `-360`: resized copies of the originals beside them, made for `srcset`. No cropping or retouching.
- `site/assets/og-card.jpg`: the 1200 × 630 link-preview card. A browser capture of the homepage masthead and introduction, using the author’s portrait and the site’s typography.
- `site/favicon.svg` and `site/apple-touch-icon.png`: the “TZ” monogram, drawn for this site.

## Luv(sic) Part 3, December 2026

The [Chinese essay](../site/luv-sic/index.html) and [English edition](../site/luv-sic/en/index.html) open with the existing homepage player caption. The personal reflection on digital biology, brain–computer interfaces and MRI comes from the author. Both editions link to Shing02’s lyrics, the Japanese translation, his remembrance of Nujabes and the three parts of the ARBAN interview. The listening cues use the three-verse recording on the official Nujabes channel. The site hosts no audio from either release.

The listening room and path on the [cover](../site/luv-sic/cover.jpg) are an original AI-generated illustration made for this essay with OpenAI image generation. The JPEG and three AVIF sizes use the same artwork.

