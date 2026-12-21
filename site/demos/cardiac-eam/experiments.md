# CARTO 3 research viewer · Reproduction notes

[Interactive viewer](https://tianjingsteve123.github.io/demos/cardiac-eam/) · [Engineering lab](https://tianjingsteve123.github.io/demos/cardiac-eam/#tools)

## ARGO Pt1

Use Python 3.9 or newer. Unzip the full package first. The following commands need only the standard library. Use a new filename for each export.

```sh
python3 workbench.py --export case.json
python3 -m unittest test_workbench
```

The two viewers embed the full JSON. The smaller starter.py exports four traces for the introductory example. The package contains 157 WFDB records with 15 channels each, consensus annotations, five tables and the source README. SHA-256 checks cover the 471 signal files and five tables. The code handles the specific Pt1 layout. General-purpose analysis should use WFDB.

* Join 157 IDs to 132 distinct vertices by exact XYZ equality in this case only. Convert triangle indices from one-based to zero-based.
* Read sample indices 1900 through 2200 inclusive at 1 kHz. The viewer shows the bipolar electrogram, first unipolar electrogram and surface lead II. Each row has a separate millivolt scale. For bipolar voltage subtract the minimum from the maximum within a window centered at sample 2050. Use the median at repeated sites. At P71 the full window yields 1.389 mV, versus 0.453 mV between 2010 and 2090. Consensus labels are P for physiological, A for abnormal and U for unknown. A bounds and LAT use different references.
* For coverage, keep published values at the 132 sites and interpolate using the four nearest sites along triangle edges with inverse squared weights. The radius limits the display. Missing values on the original map stay missing.
* To illustrate registration sensitivity, translate the sites along X and choose the nearest mesh vertex by Euclidean distance. The assignments change for 86 of 132 sites at +2 native units. This synthetic perturbation is independent of [Anser EMT](https://github.com/AnserEMT) and of device accuracy. See the [calibration guide](https://github.com/AnserEMT/Qt-Anser/blob/master/Anser_Manual.pdf) and [distortion study](https://pmc.ncbi.nlm.nih.gov/articles/PMC9463348/).
* For the ARGO graph, Dijkstra gives 314 distinct site pairs at edge-path length below 7 in native units. Exclude eight timing ties. Direct each remaining pair from the earlier published map LAT to the later one. The inclusive ratio range 0.2 to 2 keeps 197 edges touching 100 sites. These teaching thresholds have no established clinical meaning. The source tables omit units. The display assumes conventional mV and ms. A strict time order cannot form a directed cycle. Signals were collected during sinus rhythm.

### Check the interactive examples

* [Compare P71 with P1003](https://tianjingsteve123.github.io/demos/cardiac-eam/?record=71&compare=1003&window=80&map=pp#lab). Each row uses the same mV scale for both traces. The dashed trace is the reference. At 80 ms, subtracting the reference peak-to-peak voltage from the selected recording gives 0.453 − 0.540 = −0.087 mV. At 300 ms the difference is +0.849 mV. The two recordings are aligned by elapsed time since each recording began. This comparison cannot establish a conduction delay.
* [Trace a two-edge path](https://tianjingsteve123.github.io/demos/cardiac-eam/?view=graph&record=500&path=2737-2736-1040#lab). The displayed 6.83 ms is the absolute difference in published LAT between vertices 2737 and 1040, rounded after summing the two steps. Undo retraces visits. Increasing the lower threshold can remove a link and clear the path.
* Copy a view link to restore the selected records, cursor, measurement window, camera and graph path. The time in the activation replay refers to the map reference beat. The waveform cursor refers to the recording start.

## AugmentA geometry

Run `python3 atrial_check.py` online to read the pinned [left atrial example](https://github.com/KIT-IBT/AugmentA/blob/54e4abe92a4fa9f1b918479c5f1cc97c31d896e8/mesh/LA_EAM.vtp) into memory. This independent reader verifies 15,629 points, 31,314 polygons and four field ranges. It does not run modeling or pass a left ventricle into an atrial workflow. See the [paper](https://doi.org/10.1016/j.compmedimag.2023.102265) and [Academic Public License](https://github.com/KIT-IBT/AugmentA/blob/main/LICENSE.md) before using AugmentA.

## Data credits

Adapted from Orrù M, Baldazzi G, Zirolia D, Bertagnolli L, Viola G, Solinas MG and Pani D, [ARGO 1.0.0](https://doi.org/10.13026/8gh2-e660), [PhysioNet](https://physionet.org/content/argo/1.0.0/), [PLOS ONE 2026](https://doi.org/10.1371/journal.pone.0350993). The package includes original Pt1 files and locally generated educational software and text under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). Preserve attribution, use noncommercially and share adaptations alike. The other projects retain their own licenses. Their libraries and samples are installed or fetched separately. Research and education only.

# Recompute coverage with OpenEP-Py

The [OpenEP website](https://openep.io/) and [worked examples](https://openep.io/examples/) explain the MATLAB workflow. The Python implementation uses a converted version of [OpenEP example 2](https://github.com/openep/openep-examples), with the MATLAB triangulation stored as a plain struct. It cannot read the native CARTO export using load_openep_mat. See the [dataset notes](https://github.com/openep/openep-py/blob/367fd7c083d0b263e55865e05345e44a33f7b9ca/openep/_datasets/openep_datasets.py) and [reader](https://github.com/openep/openep-py/blob/367fd7c083d0b263e55865e05345e44a33f7b9ca/openep/io/readers.py#L94-L123). This example is separate from ARGO. It does not represent the 40-patient cohort in the paper.

The following commands assume a POSIX shell, uv, and local copies of openep_demo.py and requirements-openep.txt in a new directory. Fetch the source snapshot with the data from GitHub. This avoids installing the package via legacy setup.py and keeps the bundled MATLAB sample beside the code.

```sh
rev=367fd7c083d0b263e55865e05345e44a33f7b9ca
curl -fsSL "https://codeload.github.com/openep/openep-py/zip/$rev" -o openep.zip
unzip -q openep.zip
uv venv --python 3.11 .venv
uv pip install --python .venv/bin/python -r requirements-openep.txt
PYTHONPATH="$PWD/openep-py-$rev" .venv/bin/python openep_demo.py
```

[OpenEP-Py](https://github.com/openep/openep-py/tree/367fd7c083d0b263e55865e05345e44a33f7b9ca) reports 0.0.1, commit dated September 21, 2022. Its README warns about API changes. The Python source headers specify GPL v3 or later. The [MATLAB core](https://github.com/openep/openep-core) has its own Apache 2.0 license. This exercise does not redistribute the upstream package or data.

The [interpolation routine](https://github.com/openep/openep-py/blob/367fd7c083d0b263e55865e05345e44a33f7b9ca/openep/case/case_routines.py#L377-L509) subtracts each reference time, selects measurements using case.electric.include, and fits a multiquadric radial basis function. max_distance masks vertices by Euclidean distance to the nearest included recording. Vertices outside the triangle list are also masked. Distances are in the original coordinate units. The in-window count is a separate diagnostic. This experiment tests display coverage, not clinical accuracy.

## Verified on macOS arm64, Python 3.11.15

The pinned source loaded the bundled DATASET_2 and ran the interpolation without source changes. It imports pkg_resources and emits a deprecation warning, so keep setuptools below 81. I checked coverage independently by loading the MATLAB struct with scipy.io.loadmat and querying the nearest egmX recording with scipy.spatial.cKDTree for each referenced vertex. The three counts matched exactly.

```
XYZ rows, triangles: 14383 16942
Vertices referenced by triangles: 8848
Bipolar electrograms x samples: (800, 2500)
In-window annotations: 733
Cutoff, vertices with estimated LAT: 5 5572
Cutoff, vertices with estimated LAT: 10 8398
Cutoff, vertices with estimated LAT: 15 8765
```

With all 800 recordings included, extending the distance cutoff from 5 to 15 increases the number of colored vertices without adding any observations. Each estimate is evaluated on the same fitted surface. The denominator for vertex coverage is 8,848. The other 5,535 coordinate rows are not part of any triangle.

# Can one timing change break a directed cycle?

This small synthetic control calls `DirectedGraphMapping` and `CycleSearch` from [OpenDGM 0.5.2](https://pypi.org/project/opendgm/0.5.2/). The eight sites, timings and cutoffs belong to this example. It uses no patient data.

## Run it

From the directory containing `ring.py`, use a fresh environment. The following commands are for macOS or Linux with [uv](https://docs.astral.sh/uv/) available.

```sh
uv venv --python 3.12.13 .ring
uv pip install --python .ring/bin/python "opendgm==0.5.2"
uv pip check --python .ring/bin/python
.ring/bin/python -B ring.py
```

The package brings in scientific and visualization dependencies including VTK, even for this text-only test. No display or patient files are required. The tested environment used macOS arm64, Python 3.12.13, NumPy 2.4.6, SciPy 1.18.1, PyVista 0.49.3 and VTK 9.7.2. For an exact package snapshot on the same platform, substitute `uv pip install --python .ring/bin/python -r ring-requirements.txt` for the second command.

## Verify the result

The script checks every arrow and the library's cycle lengths. Excluding variable timings and progress bars, the result was

```text
OpenDGM 0.5.2
delay=0 ms | edges=8 | cycle lengths=[8]
  0->1  1->2  2->3  3->4  4->5  5->6  6->7  7->0
delay=16 ms | edges=7 | cycle lengths=[]
  0->1  1->2  2->3  4->5  5->6  6->7  7->0
```

The chord between neighbors is 10 mm. The 12 mm distance cutoff excludes all diagonals. The period is 160 ms. Sites 0 through 7 activate at 20 ms intervals. The step from 140 ms back to 0 ms takes 20 ms in the next cycle. Each link has a nominal speed of 0.5 mm/ms, within the selected 0.2–2 mm/ms interval.

Changing only site 3 from 60 to 76 ms lengthens the 2 → 3 delay to 36 ms and shortens 3 → 4 to 4 ms. The latter implies 2.5 mm/ms, so the algorithm drops that edge. The graph no longer closes. This tests sensitivity to a timing annotation. An absent arrow alone cannot establish tissue block.

## Implementation checks

The code converts milliseconds to phase in radians and uses [the library's signed incidence convention](https://gitlab.com/opendgm/opendgm/-/blob/398b66873718307e18cc71125120327884619f35/opendgm/algorithm/cycle_search.py) to read directed edges. A first check of raw endpoint order via `node_conn_t(0)` reported reversed pairs. The final script uses the same adjacency conversion as the cycle search and restores original site IDs after sampling.

At an exact cutoff, precision matters. The [complex stores phase as float16](https://gitlab.com/opendgm/opendgm/-/blob/398b66873718307e18cc71125120327884619f35/opendgm/topo/complex.py#L239-244). With a 15 ms delay, the nominal 5 ms interval became 4.99846 ms. The resulting 2.000616 mm/ms exceeded the [inclusive upper bound](https://gitlab.com/opendgm/opendgm/-/blob/398b66873718307e18cc71125120327884619f35/opendgm/algorithm/metrics.py#L71-85). To inspect the boundary separately, run

```sh
.ring/bin/python -B -c 'from ring import run; run(14); run(15); run(16)'
```

The observed cycle lengths were [8], [] and [] respectively. Compare the [15 ms boundary](https://tianjingsteve123.github.io/demos/cardiac-eam/?delay=15#cycle) against all 17 settings in the same environment.

```sh
.ring/bin/python -B ring.py --sweep
```

On the pinned build, OpenDGM found a cycle for delays 0–14 ms. The browser uses integer timing inputs and keeps the cycle for 0–15 ms. Both drop the 3 → 4 edge at 16 ms. An excluded edge does not demonstrate physiological block. The main comparison uses 0 and 16 ms to avoid this rounding boundary.

The [research group](https://opendgm.ugent.be/) and [repository license](https://gitlab.com/opendgm/opendgm/-/blob/398b66873718307e18cc71125120327884619f35/LICENSE) identify OpenDGM as GPLv3. Its wheel includes that license, despite a conflicting “Other/Proprietary” metadata classifier. The script imports the separately installed package.
