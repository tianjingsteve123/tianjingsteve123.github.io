# Comparing folding models, from a CIF file to a reproducible experiment

The workbench analyzes model outputs you import. It keeps confidence estimates separate from measured accuracy. Moving a slider does not generate a prediction. The browser and the bundled macOS WebView use the same data and computation backend.

## 1. Launch the workbench and check the installation

In the workspace root, double-click `launch.command` or run the following command.

```bash
bash launch.command
```

On macOS, the launcher opens `desktop/Tianjing Molecular Systems.app`. On other systems, you can run `app/server.py` directly and open `http://127.0.0.1:8765` in a browser. To set up a separate environment, run these commands.

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r evaluation/requirements-validated.txt
.venv/bin/python app/server.py --port 8765
```

**Start with two models that tied.** Double-click `app/paired.html` to compare published results offline. In the full workbench, choose **View a tied example** to open [FoldBench protein–RNA](/digital-biology/workspace/cofold/?benchmark=protein_rna). AlphaFold 3 and Boltz-1 each reached DockQ ≥ 0.23 on 30/46 interfaces. They succeeded on 29 of the same interfaces. Only the first model passed on 8EY8. Only the second passed on 8EY7. The overall percentages conceal both differences.

To compare established and more recent models, jump to [Section 8](#8). **AlphaFold 3 × Protenix** compares the versions in the FoldBench paper. **Protenix v1 × v2** compares their overlapping historical records in CoFold Arena. Check the denominator on the page before counting the additional interfaces where the second model succeeded.

### Ten experimental structures in the library

Open a case, choose **Locate interface**, then select a residue on the right. The viewer highlights the two closest heavy atoms and their separation. Each row reports the shortest distance from that receptor residue to the component in focus. Only distances strictly below 5 Å qualify. The calculation uses non-water atoms with positive occupancy in the first coordinate model. For the receptor it uses only ATOM records from the designated chain, without expanding crystal symmetry. Coordinates come from the RCSB PDB. The workbench keeps separate predictions and evaluations for each reference you select. Export them before refreshing the page.

| Experimental reference | Region to examine | What to check |
|---|---|---|
| [1CKA](https://www.rcsb.org/structure/1CKA) | c-Crk SH3 chain A and C3G peptide chain B | B10 has no coordinates. Sequence length alone cannot give the denominator for atom matching. |
| [3PTB](https://www.rcsb.org/structure/3PTB) | Trypsin A and BEN A1 on the same chain | There are zero interchain contacts, yet 17 residues lie near the ligand in the pocket. Handle calcium A480 separately. |
| [1CWA](https://www.rcsb.org/structure/1CWA) | Cyclophilin chain A and cyclosporin chain C | The 11 residues in chain C span ATOM and HETATM records. Check the original LINK record for ring closure. |
| [1LMB](https://www.rcsb.org/structure/1LMB) | DNA chains 1/2 and repressor chains 3/4 | Select heavy atoms. Cα mode omits DNA. |
| [2PTC](https://www.rcsb.org/structure/2PTC) | Trypsin E and BPTI I | Check insertion codes at 184A, 188A and 221A on chain E. |
| [9LAD](https://www.rcsb.org/structure/9LAD) | VHH B and NPTX2 C | Only OpenDDE-v2 passes under the default Arena settings. |
| [9PUO](https://www.rcsb.org/structure/9PUO) | Fab A/B and leptin C | Only OFold-High passes under the same settings. The full structure also contains D/E/F. |
| [9PI9](https://www.rcsb.org/structure/9PI9) | Fab A/B and TROP2 E/F | The structure also contains a second Fab C/D and glycans. Raise the cutoff from 0.23 to 0.49 and see how the result changes. |
| [9GVN](https://www.rcsb.org/structure/9GVN) | Fab C/D and IL-5 dimer A/B | With MSA enabled, Mol-1 scores 0.7744 DockQ and ESMFold2 scores 0.0194. This interface analysis excludes the second Fab E/F. |
| [8VTD](https://www.rcsb.org/structure/8VTD) | Fab B/A and TIGIT C | In the same mode, Mol-1 scores 0.0591 and ESMFold2 scores 0.7310. At a fixed threshold of 0.49, the model that passes changes from the one that passed on 9GVN. |

**3D** opens the experimental structure. The published scores beside it refer to the interface selected under the benchmark protocol. If predicted coordinates are unavailable, the scores alone cannot identify which residue the model misplaced. Import the original predictions to examine disagreements at atomic resolution.

In the full local workbench, open [1CKA](/digital-biology/workspace/cofold/?case=1CKA), expand **Check metrics with known displacements**, generate three controls and open **Local evaluation**. A global fit removes a 3 Å translation of the entire structure. When only chain B moves, the measured global heavy-atom RMSD is about 0.965 Å. After fitting chain A alone, chain B has an RMSD of 3.000 Å. Select controls and real samples separately. Results containing controls can only be archived as method validation. In 3PTB, receptor and ligand share a chain, so the interface view does not preset a receptor-chain fit.

On the structure page, check rotation and zoom. Switch between cartoon, sticks, spheres and the solvent-accessible surface (SAS). Select chains and nonprotein components. Clicking an atom should show the chain, residue and atom name. In distance mode, selecting two atoms should display their separation in Å. The pinned version of 3Dmol draws the SAS. This display gives neither a quantitative per-residue solvent-accessible area nor an electrostatic potential.

## 2. Test the backend with geometric controls that have known outcomes

```bash
.venv/bin/python evaluation/run_controls.py \
  --output-dir runs/evaluation-controls --dockq
```

This command extracts chains A and E from the bundled 9PI9 structure, writes three explicitly labeled controls and runs the actual evaluator and official DockQ. It runs no folding model. To pass, the geometric measurements must agree with the transformations below. A successful process exit alone is insufficient.

| Control | Global heavy-atom RMSD | `lddt_pair_mean` | Chain A RMSD after fitting E | DockQ |
|---|---:|---:|---:|---:|
| mmCIF against itself | ≈ 0 | 1 | ≈ 0 | ≈ 1 |
| Rotate and translate the entire complex, rename the predicted chains P/Q | 0.000408 Å | 1 | 0.000409 Å | 0.99999998 |
| Translate A by 3 Å relative to E, then rotate and translate the complex | 0.926945 Å | 0.978660 | 3.000007 Å | 0.689924 |

Rounding PDB coordinates to three decimal places accounts for the small residuals. **In the third row, a chain is displaced by 3 Å, yet the global RMSD stays below 1 Å and the local distance score remains close to 0.98.** Many intrachain distances did not change. A global score alone cannot establish whether the antibody interface is correct. DockQ and the displacement measured after fitting the receptor help answer that question.

The recorded local run used NumPy 1.26.4, Gemmi 0.7.5 and DockQ 2.1.3. See `evaluation/validation.json`. These results validate the evaluation software and carry no model performance claim.

## 3. Import a real prediction

Download the full results ZIP from AlphaFold Server or locate the OpenFold3 output directory. Preserve the original archive. Extract coordinates and confidence files into an experiment directory organized by `target/model/checkpoint/seed/sample`.

Follow these steps in the structure library and local evaluation views.

1. Choose an experimental case or import a custom reference. Select the model and enter its checkpoint, seed, sample_index and input notes under **Model name, version and sampling details**. A label like “AF3” alone would conflate versions or sampling settings.
2. Import one or more PDB or mmCIF files. The backend reads the first coordinate model and excludes water and atoms with occupancy ≤ 0. For alternate locations, it selects by occupancy for each atom. It does not yet reconstruct a chemically consistent alternate conformer as a whole.
3. Switch the model label for the same target and import the second set of predictions. If the reference also comes from a model, check **Reference is a prediction**. RMSD and lDDT then measure agreement between predictions. For checks without a reference, clear **Use current reference** in **Local evaluation**.
4. Choose `heavy`, `ca` or `all`. Heavy atoms are usually a good starting point for all-atom evaluation. Including all hydrogens can be misleading if H/D/T atoms are missing or protonation states differ. Cα mode covers only the protein backbone and cannot assess ligands, metals, DNA/RNA atoms or side chains.
5. Set the chain map. For predicted P/Q corresponding to reference A/E, use `{"P":"A","Q":"E"}`. Matching atoms must also agree on residue number, insertion code, residue name, atom name and element.
6. In an antibody–antigen example, set E as the anchor chain for fitting. If the antigen is a multichain assembly, enter the relevant list of chains. The anchors need enough noncollinear matched atoms.
7. Run the evaluation. Check status and coverage before interpreting scores. Keep errors or null values for failed mappings and missing references. Never replace them with 0.
8. Inspect the global superposition, the receptor-aligned superposition, per-chain errors and per-residue errors. Click a local error or contact map to locate the region in 3D. Examine more than the single view chosen by automatic focus.
9. Export JSON to preserve local results and provenance. The home page CSV export includes every paired row for the selected benchmark and model pair. Register results under **Models and experiments** to retain them across sessions.

## 4. An auditable CLI manifest

Create `inputs/eval-manifest.json` in the workspace. Paths in this example are relative to the directory containing that JSON file.

```json
{
  "samples": [
    {
      "sample_id": "target01_modelA_seed101_sample0",
      "model": "modelA",
      "checkpoint": "exact_checkpoint_or_hash",
      "seed": 101,
      "sample_index": 0,
      "prediction": "../runs/target01/model.cif",
      "reference": "../references/target01.cif",
      "selection": "heavy",
      "chain_map": {"P": "A", "Q": "E"},
      "fit_reference_chains": ["E"],
      "dockq_mapping": "PQ:AE",
      "confidence": {"iptm": 0.81},
      "timing": {
        "wall_seconds": 900,
        "gpu_count": 1,
        "includes_preprocessing": false,
        "includes_failed_candidates": true
      }
    }
  ]
}
```

Replace the illustrative `iptm: 0.81` with the actual output. It plays no part in the geometry calculations. Use `dockq_mapping` to specify a separate mapping for official DockQ. It does not automatically inherit the evaluator’s `chain_map`.

```bash
.venv/bin/python evaluation/eval.py \
  --manifest inputs/eval-manifest.json \
  --output-dir runs/target01/evaluation \
  --dockq-executable .venv/bin/DockQ
```

Expect `results.json` and `summary.csv`. When DockQ is enabled, the evaluator also saves its JSON, stdout and stderr. If some samples fail, the CLI still writes the remaining results and exits with a nonzero status. Cluster workflows should read the failure records during aggregation. Preserve the nonzero exit status so a partial run cannot be reported as a complete success.

## 5. Matching atoms and handling missing coordinates

Strict matching is the default. If matching fails, check chain IDs, residue numbering, insertion codes, chemical components and atom names before enabling partial matching.

For explicit renumbering, add this field to the manifest.

```json
"residue_map": [
  {"prediction": ["P", "1", ""], "reference": ["A", "101", ""]}
]
```

`--allow-partial` scores only the intersection of atom sets and reports coverage. Missing atoms incur no penalty, so deleting difficult side chains, disordered residues or parts of a ligand can artificially improve a score. Report partial matches separately from strict all-atom results. The workbench does not automatically search permutations of homologous chains or enumerate symmetry-equivalent ligand atoms. Resolve these ambiguities with chemically constrained mappings or specialized tools.

## 6. What each metric measures

| Output | Calculation | Limits |
|---|---|---|
| `rmsd_angstrom` | Root mean square deviation of all matched atoms after a single Kabsch fit using a proper rotation and translation | This is a global measure. It gives neither iRMSD nor proof that a particular chain is correctly positioned. |
| `chain_metrics` | Each chain’s RMSD after fitting the whole complex and again after refitting the chain alone | Independent chain fitting removes docking displacement. |
| `anchor_fit` | Fit only the specified receptor chains, then apply the same transformation to the other chains | The user defines the anchors. This calculation does not identify receptor and ligand automatically or compute DockQ. |
| `residue_metrics` | Local RMSD after global fitting and distance-pair scores involving that residue | Measured local error and predicted pLDDT answer different questions. |
| `lddt_pair_mean` | For unordered atom pairs from different residues with reference distance < 15 Å, average the fractions with errors < 0.5, 1, 2 and 4 Å | Equivalence to OpenStructure lDDT has not been established. This metric cannot test chirality. |
| `contacts` | Count a residue contact if any interchain heavy-atom pair is < 5 Å apart | Proximity alone cannot establish hydrogen bonds, salt bridges, π stacking or binding energy. |
| `interchain_close_contacts` | Count interchain heavy-atom pairs < 2 Å apart | Omits intrachain clashes and applies no bond-graph exemptions. This count differs from a MolProbity clashscore. |
| `dockq` | Official DockQ output, including version, mapping and details | The default protein-interface protocol does not generalize automatically to every ligand or nucleic acid. |
| `cost.gpu_hours` | Actual or allocated GPU-seconds divided by 3600, within the recorded accounting scope | Host MaxRSS cannot establish peak GPU memory. Wall time alone cannot establish utilization. |

Reflecting a structure can preserve every interatomic distance while reversing chirality. A distance-based lDDT can therefore be 1 even with incorrect stereochemistry. The tests include this counterexample. For small molecules, macrocycles and noncanonical peptides, separately verify the molecular graph, chirality, bond lengths and angles, valence, protonation and ring closure. A convincing stick rendering cannot establish these properties.

Partial matching introduces another blind spot. If chain B is deleted entirely and only the remaining chain A is scored, RMSD can approach 0 and lDDT can reach 1. In an independent six-atom control, prediction coverage was 100% while reference coverage was only 66.7%. Inspect coverage in both directions alongside the reference chains and the chains that actually contributed to the score. Matching by atom name also leaves ligand symmetry unresolved. Swapping two labels for atoms of the same element can change RMSD even when the set of coordinates is identical. See the the local package review `research/GPT63_REVIEW.zh.md`.

Record `reference_kind` for every reference used in selection. Experimental coordinates, another model’s prediction, a generated design and a method control have different interpretations. `require_reference` only establishes that a comparison file exists. Low RMSD between a design and a subsequent prediction measures self-consistency. Experimental accuracy requires experimental evidence. A formal interface-selection policy should specify the reference category, coverage in both directions, required reference chains and whether the DockQ calculation actually succeeded.

## 7. Checks for antibodies, peptides and macrocycles

**Antibody–antigen complexes.** Preserve the identities of the heavy chain, light chain, antigen and glycans. Use consistent domain and CDR numbering. Report DockQ for the target interface, antibody displacement after antigen fitting, CDR contacts and coverage. Large Fab constant domains can dilute a local paratope error. Define any Fv or CDR subset before inspecting the reference so the choice cannot favor a result.

**Linear peptides.** Record terminal groups, modifications, actual peptide length and docking coverage. A free peptide and its bound form may adopt different conformations. Low RMSD after independently fitting the peptide does not establish that it occupies the right site.

**Cyclic peptides.** Distinguish head-to-tail amide closure, side-chain bridges, disulfides and multiring topologies. Head-to-tail closure plus a Cys–Cys disulfide gives a bicyclic peptide. Confirm that the input and output both preserve the specified atom endpoints. Close termini alone cannot establish the intended covalent bond.

**Macrocycles.** Retain the full isomeric SMILES, SDF or CCD identity and a reference atom map. A label such as “31-membered ring” omits the bond graph. Symmetry-related atom numbering can affect global RMSD. Explain separately how you assessed the receptor-aligned pose, ring conformation and chemical validity. Only report ΔG if you ran an actual energy calculation.

## 8. Which model performs best?

Fix the BenchmarkSpec before running any model. At minimum, record the target set, experimental structure version, training cutoff, homology filtering, MSA and template policy, any use of a reference pocket, seeds × samples, recycles and steps, checkpoint, numerical precision, failure handling, selection rule and compute budget.

Use the target as the statistical unit. A target’s 25 samples do not provide 25 independent biological observations. Report the deployable top-1 result separately from the best-of-N result that requires access to the reference. Models’ ipTM and pLDDT values do not automatically share a calibration. Applying the same raw confidence threshold across models can distort the ranking.

For CoFold Arena, check the version, date window and exact checkpoint. The OpenFold3 preview2 leaderboard entry cannot be transferred to the OpenBind-0 checkpoint in this workspace. Mean DockQ, the fraction above an interface quality threshold, failure rates in the tail and cost can all produce different rankings. If the evaluation window overlaps a model’s training period, examine a stricter subset released after the cutoff.

The workbench keeps public benchmark sources and local results. **It excludes method controls, teaching structures and incomplete protocols from automatic overall rankings.** A defensible ranking also needs target-level pairing, a selection policy declared in advance, denominators that account for failures and uncertainty intervals.

### How the official top five were determined

The default [CoFold Arena](https://cofoldarena.ai/) leaderboard was checked on 2027-01-01. After direct browser access failed, the site assets were downloaded again and replayed offline under the same domain to recover the filters and ranks. Each entry was then recalculated. The site listed 2026-12-25 as its update date, and the latest batch of targets had been released on 2026-12-16. The table preserves this snapshot for comparison with subsequent weekly updates.

The default task was antibodies against protein antigens, including both Fab and VHH. The **Unseen** window ran from 2025-07-01 through 2026-12-25. **MSA**, **Group lineages** and **Rank lineages** were enabled, with **Mean DockQ** sorted in descending order. Each model family occupied a single rank. The last three columns count the targets meeting each threshold out of 277. One target can contribute to all three columns.

| Official rank | Model | Mean DockQ | ≥ 0.23 | ≥ 0.49 | ≥ 0.80 |
|---:|---|---:|---:|---:|---:|
| 1 | OFold-High | 0.39642 | 141 | 124 | 66 |
| 2 | OpenDDE-v2 | 0.38692 | 145 | 120 | 61 |
| 3 | [Mol-1](https://github.com/molence/Mol-1) | 0.34883 | 133 | 104 | 41 |
| 4 | [Promera-2](https://github.com/DivergenceLabs/promera2) | 0.32151 | 120 | 94 | 45 |
| 5 | [ESMFold2](https://huggingface.co/biohub/ESMFold2) | 0.25822 | 94 | 80 | 26 |

Click a top-five model on the home page to start a paired comparison. Expanding the raw table to show individual members of each family also reveals OpenDDE and OpenDDE-AbAg. In that per-model ranking, Promera-2 and ESMFold2 move to sixth and seventh. The complete 440-target window also overlaps some models’ training periods. Keep the grouping rule and time window attached to the official ranks.

### Where does a second model recover failures of the first?

The [Arena protocol](https://cofoldarena.ai/methodology) specifies 10 trunk passes, 1 seed and 5 diffusion samples for AF3-like models. Each model uses its own confidence scores to choose its top-1 result. In shared-MSA mode, models receive the same unpaired MSA and handle cross-chain pairing themselves. The 277 targets come from 276 PDB entries. Because 9YXV contains two antibody entries, the pairing key must include the antibody ID. The workbench pairs results within the same input mode. Among 22 active models, 21 have MSA scores and all 22 have scores without MSA. [ESMFold2-Fast](https://huggingface.co/biohub/ESMFold2-Fast) has scores only without MSA. [ESMFold2.1](https://huggingface.co/biohub/ESMFold2.1) is tracked as a separate version with its own results, independent of 2.0.

| DockQ threshold | Both pass | OFold-High only | OpenDDE-v2 only | Neither passes |
|---|---:|---:|---:|---:|
| ≥ 0.23 | 105 | 36 | 40 | 96 |
| ≥ 0.49 | 84 | 40 | 36 | 117 |
| ≥ 0.80 | 32 | 34 | 29 | 182 |

Every row uses the same targets and shared MSA. In the middle row, A passes on 124 targets and B on 120. Adding B provides a passing candidate for 36 targets that A missed. At least one candidate passes on 160/277 targets, or 57.8%. **This is the upper bound on coverage if the correct answer is known.** A selector can make errors when only one structure may be delivered. Compare the two-model approach with additional sampling from a single model at equal GPU-hours. Freeze the selection rule on an independent validation set, then report top-1 performance, failure rate and cost on held-out targets. Taking the highest raw confidence across different models is unreliable.

Next choose **Mol-1 × ESMFold2**, keeping MSA enabled and DockQ ≥ 0.49. They pass on 104 and 80 targets, respectively, with 58 in common. Mol-1 alone passes on 46, ESMFold2 alone on 22 and neither on 151. Together they cover 104 + 22 = 126 targets. Despite ranking fifth by mean score, ESMFold2 recovers 22 of the 173 targets missed by Mol-1. Open 9GVN and 8VTD to inspect the experimental interfaces for the two directions of disagreement.

### Can Protenix v1 and v2 be compared directly?

Choose **Protenix v1 × v2** and check the training cutoffs. Arena lists two v1 entries for [Protenix](https://github.com/bytedance/Protenix). In this snapshot [v2](https://github.com/bytedance/Protenix/blob/85767b811c40ed46e73a9b39519cf6bfca8701ba/docs/PX2.pdf) was marked `retired`, with no explanation on the site. The last target with a v2 score was released on 2026-11-04. Scores are missing for the next 13 targets. A historical comparison of all three versions must use the **264/277 targets they share**. Keep the other 13 values missing. A missing score must never be recorded as 0. The table uses MSA and a fixed DockQ threshold of ≥ 0.49.

| Arena version | Training cutoff | Scored out of 277 | Mean DockQ on 264 shared targets | Passes on 264 shared targets |
|---|---|---:|---:|---:|
| Protenix-v1 | 2021-09-30 | 277 | 0.22110 | 56 |
| Protenix-v1-20250630 | 2025-06-30 | 277 | 0.23052 | 60 |
| Protenix-v2 · historical | 2021-09-30 | 264 | 0.32199 | 93 |

For v1 and v2 with the same training cutoff, both pass on 45 targets, only v1 on 11, only v2 on 48, and neither on 160. Using the v1 model with the 2025 cutoff gives 48, 12, 45 and 159 in the same order. Although v2 passes on more targets overall, switching to v2 still loses some targets that v1 handled correctly. Matching the training cutoff leaves differences in architecture, data processing and sample selection uncontrolled.

**How much does a third model add?** Restricting Mol-1 and ESMFold2 to the same 264 targets yields 100 and 77 passes, with a union of 121. Adding v2 raises coverage to 134, a unique contribution of 13 targets. Subtracting the earlier 126 from 134 would mix the effect of changing the target set with the contribution of the model, because the earlier count used 277 targets.

### Original AlphaFold 3 and the Protenix version in the paper

Choose **AlphaFold 3 × Protenix**. The workbench treats `AF3-TF` as an alias for [Google DeepMind AlphaFold 3](https://github.com/google-deepmind/alphafold3). The [official inference code](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/run_alphafold.py#L381-L403) uses JAX and Haiku. Arena currently lacks a comparable official AF3 record, so this comparison uses FoldBench v1. The paper’s [Supplementary Table 2](https://static-content.springer.com/esm/art%3A10.1038%2Fs41467-025-67127-3/MediaObjects/41467_2025_67127_MOESM1_ESM.pdf) identifies [AF3 commit 948827f](https://github.com/google-deepmind/alphafold3/tree/948827f41128675d170dcddb0606bc9b62f2d62f) and [Protenix commit ca0170c](https://github.com/bytedance/Protenix/tree/ca0170c256cc1e39ac2b4f330401a6419f0e97f3). We keep the original table’s Protenix label. The scores cannot be assigned to Arena v1 or v2.

FoldBench used 5 seeds × 5 samples, reported 10 recycles and chose the top-1 prediction using each model’s own score. Both rows use DockQ ≥ 0.23.

| Task | Shared interfaces | Both pass | AF3 only | Protenix only | Neither passes |
|---|---:|---:|---:|---:|---:|
| Antibody–antigen | 160 | 44 | 34 | 13 | 69 |
| Protein–peptide | 35 | 27 | 2 | 3 | 3 |

On antibody–antigen interfaces, AF3 succeeds on 78 and Protenix on 57. Protenix still adds 13 successes. On protein–peptide interfaces the counts are 29 and 30, a difference of just one interface. Choosing a model for one task using another task’s ranking can conceal this change. The 35 interfaces are also too few to establish a stable advantage.

The comparison uses Supplementary Table 3 in the [FoldBench paper’s](https://doi.org/10.1038/s41467-025-67127-3) [source workbook](https://static-content.springer.com/esm/art%3A10.1038%2Fs41467-025-67127-3/MediaObjects/41467_2025_67127_MOESM4_ESM.xlsx). Match each assembly and its two native chains first, then restrict the comparison to interfaces that all five models could score. There are 237 protein–protein, 160 antibody–antigen, 441 protein–ligand, 35 protein–peptide, 274 protein–DNA and 46 protein–RNA interfaces in common. Across the six tasks this gives 1,193 interfaces, some from the same assembly. Excluding missing results may overstate performance. **Sources, missing data and comparison methods** preserves the paper’s original percentages based on the rows each model could score.

The FoldBench ligand task requires both LRMSD < 2 Å and lDDT-PLI > 0.8. Other interfaces use DockQ ≥ 0.23. The page uses the paper’s v1 results throughout and keeps the later v1.1 scoring rules from the [official repository](https://github.com/BEAM-Labs/FoldBench) separate. The two benchmarks use different sampling budgets, targets and scoring procedures. Compare results within each panel.

### Verification and product references

Run these commands in the workspace root. The first checks hashes, interface distances in every bundled structure, group counts and model summaries offline. If you downloaded the paper’s workbook, the second recomputes paired results from the original table and verifies the reported percentages. The third rebuilds the offline comparison page after a local JSON update.

```bash
.venv/bin/python evaluation/check_library.py
.venv/bin/python evaluation/verify_foldbench.py data.xlsx --output foldbench-check.json
python3 scripts/build_comparison.py
```

Product information for [Schrödinger Life Science Suite 2026-4](https://www.schrodinger.com/life-science/download/release-notes/) and [CCG MOE 2026.10](https://www.chemcomp.com/en/index.htm#latestrelease) was checked on 2027-01-01. Drawing on linked selections in [Maestro](https://www.schrodinger.com/platform/products/maestro/) and contact analysis in [MOE](https://www.chemcomp.com/en/Products.htm#Structure-Based_Design), the workbench brings the residue list, atom highlighting and distance measurement into one view. These distances describe geometry. Bond order, hydrogen-bond type, affinity and binding energy require separate validation.

## 9. Experiment records and weekly updates

Register results directly from local evaluation under **Models and experiments**. Experiments with complete protocols receive a comparison group ID. Importing identical content again leaves the record unchanged. New content creates a new record. The SQLite database lives at `runs/registry.sqlite3`. Use JSON exports for backup and migration.

```bash
.venv/bin/python workflow/registry.py import \
  --input runs/evaluation-controls/registry-import.json
.venv/bin/python workflow/registry.py export \
  --output runs/registry-backup.json
```

Every Monday at 10:00 Shanghai time, the workbench checks the top five on the official default leaderboard and continues tracking AlphaFold 3, both Protenix-v1 entries, Protenix-v2, Mol-1 and ESMFold2. Preserve the previous snapshot on each update and record entries, exits, rank changes and version changes. When the window or target count changes, recalculate both snapshots on their shared targets before interpreting movement. If the official site cannot be verified, keep the most recent successful snapshot and its date.

Use this command in the workspace root to verify the current snapshot offline.

```bash
python3 scripts/track_arena.py
```

The script only reads local files for this check. To update, first save the official default filters and ranks to `research/arena-default.json`. Update `catalog/external-benchmarks.json` and `app/data/arena.json` from the same version of the official data. Confirm the source hashes match, then run these commands.

```bash
python3 scripts/track_arena.py --save
python3 scripts/track_arena.py
.venv/bin/python evaluation/check_library.py
python3 scripts/build_comparison.py
```

`--save` verifies filters, family ranks, sample size, means and success rates at all three thresholds. It writes a record to `catalog/arena-history/` under the date on the official site and synchronizes the home page. A substantive change to a snapshot for an existing date stops the script. Check the site’s revision history before continuing. For each model update, separately preserve the repository, license, paper, checkpoint and configuration. Change the baseline used for actual runs only after independent testing.

## 10. What has been verified

The local research workbench has execution evidence for WebGL rendering, PDB/mmCIF handling, geometry calculations, DockQ, candidate comparisons, Slurm planning and local records. No GPU model predictions or live cluster throughput measurements were performed. The workbench does not implement the full quantum chemistry, free-energy and molecular preparation capabilities of commercial suites, enterprise access control and auditing, remote multitenant job services, or validated `.mae`/`.ph4` interoperability.

The bundled React teaching lab illustrates synthetic geometry, seed and sample numbering, and loop mechanics. Its PAE-style matrices, surface coloring, preset contact labels and animations are excluded from the evaluation backend and model rankings.
