# Left ventricular activation replay

Adapted from Orrù et al., [ARGO v1.0.0](https://doi.org/10.13026/8gh2-e660), [PhysioNet](https://physionet.org/content/argo/1.0.0/). Source data and these adapted renders are shared under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/).

The replay reprojects the Pt1 left ventricular surface during sinus rhythm before ablation. It animates local activation times from a map assembled across beats. It cannot show heart wall motion, simultaneous recordings, or the patient's ventricular tachycardia circuit.

The clock sweeps from −145 through +110 ms relative to the reference beat, then resets. As in the viewer, the source LAT field is interpreted in milliseconds by convention. Blue regions have yet to activate. Yellow shows the ±6 ms window around the clock. Orange marks activation over 6 but under 21 ms ago. Teal marks activation at least 21 ms ago. Gray represents missing data.

All 4,268 original vertices and 8,742 triangles retain their geometry. The orthographic camera rotates gently. On triangles with three known times, linear interpolation smooths the visual transition between vertices. Otherwise the largest barycentric weight selects a single vertex, preserving the 617 missing values. This is a display convention. The interactive replay follows the same rule. The voltage and timing views blend vertex colors on fully covered triangles.

## Render

From this directory, run `python3 render.py index.html`. The input must contain the original ARGO Pt1 data under `script#data`. Requires Python 3.9+, NumPy, Pillow 9.1+, a C++17 compiler named `c++`, FFmpeg with libx264, and ffprobe. The renderer uses Avenir Next and Menlo on macOS, with DejaVu as the fallback. Output files are written beside the script. Move the two MP4s to `../../assets/demos/` and copy the poster there as `cardiac-eam-poster-preview.jpg`. Run the homepage preview tool to produce the WebP poster and update fingerprints in the homepage.

Both MP4s contain 165 silent frames at 30 fps (5.5 s). The desktop version is 960 × 600, the smaller version 640 × 400. The JPEG poster uses zero-based frame 87, displayed at −10 ms. The contact sheet samples 12 decoded desktop frames.
