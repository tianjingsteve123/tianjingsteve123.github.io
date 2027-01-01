# OpenFold3 lab | From one weight update to an auditable structure prediction

If one ubiquitin sequence produces five structures, does that prove training succeeded? Three different checks are needed. For inference, inspect the coordinates and confidence estimates. For training, verify that parameters change and that a saved checkpoint can restore the run. To reproduce a paper, also match the data versions, sampling budget, ranking rules and evaluation denominators. This course traces all three checks through the same source revision.

We checked 18 pages of the [official OpenFold3 documentation](https://openfold-3.readthedocs.io/en/latest/index.html). At retrieval, all 18 Markdown sources matched [pinned commit 914f587](https://github.com/aqlaboratory/openfold-3/tree/914f5877c2bbd93f4edfb35d9dfab51319f2611d) byte for byte. The `latest` documentation can change. The implementation details below apply to this commit. The commands are provided for verification on suitable hardware. This course reports a source review and makes no claim of having run the GPU experiments.

## 1. Pin the version before choosing the first experiment

The [installation guide](https://openfold-3.readthedocs.io/en/latest/Installation.html) and [Pixi environment notes](https://openfold-3.readthedocs.io/en/latest/modern-conda-environments-with-pixi.html) recommend matching the environment to the hardware. These instructions assume a Linux host with Git, Pixi and access to an NVIDIA GPU. Keep `pixi.lock` and record the driver version and device model. The original planning baseline in the documentation was CUDA 12.1 and 32 GB of GPU memory. Actual memory requirements depend on token count, MSA depth, the number of parallel diffusion samples and the kernels used. An input that fits on one GPU during inference may exceed its memory during backpropagation.

```bash
git clone https://github.com/aqlaboratory/openfold-3.git
cd openfold-3
git checkout --detach 914f5877c2bbd93f4edfb35d9dfab51319f2611d
export OPENFOLD_CACHE="$PWD/.of3-cache"
mkdir -p "$OPENFOLD_CACHE"
nvidia-smi
pixi run -e openfold3-cuda12 python -c 'import torch; print(torch.__version__, torch.version.cuda, torch.cuda.is_available())'
pixi run -e openfold3-cuda12 run_openfold train --help
pixi run -e openfold3-cuda12 run_openfold predict --help
```

In Pixi, a feature describes a set of dependencies. An environment combines features. Use `openfold3-cuda13` for CUDA 13, the matching ROCm environment for AMD, and `openfold3-base` for CPU or Apple Silicon MPS. For pip, pin package versions in a separate environment. For Docker, record the image digest and mount points. When environments share data, confirm that every worker node can read the inputs and write to the output directory. If JIT compilation cannot find `nvcc`, inspect `CUDA_HOME`. A linker error for `-lcurand` points to the compile-time `LIBRARY_PATH`. For shared libraries missing at runtime, check `LD_LIBRARY_PATH`.

### 1.1 Record the checkpoint as an experimental condition

Configure the weights before inference. The interactive [setup script, L114–128](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/setup_openfold.py#L114-L128), starts from the default user directory. Accepting that prompt may select a different path from the `OPENFOLD_CACHE` you just exported. The commands below use the same absolute path for both directories and then [load that configuration](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/setup_openfold.py#L331-L371), so setup and inference agree on where to find the weights.

```bash
pixi run -e openfold3-cuda12 python - <<'PY'
import json, os
from pathlib import Path
cache = str(Path(os.environ["OPENFOLD_CACHE"]).resolve())
config = {"openfold_cache": cache, "param_directory": cache,
          "selected_parameters": "default", "run_integration_tests": False}
Path("of3-setup.json").write_text(json.dumps(config, indent=2))
PY
pixi run -e openfold3-cuda12 setup_openfold --config of3-setup.json
cat "$OPENFOLD_CACHE/ckpt_root"
test -s "$OPENFOLD_CACHE/of3-ob-2025-06-30-174k.pt"
```

Under `OPENFOLD_CACHE`, `ckpt_root` points to the parameter directory. A `runner.yml` there can also affect later predictions. If you open another terminal, export the same environment variable again from the repository root. You can test training from scratch without downloading pretrained weights first.

| Series | Registry name and file | Version constraint at this commit |
|---|---|---|
| OF3p / p1 | `openfold3-p1`, `of3_ft3_v1.pt` | `<0.4`, legacy |
| OF3p2 | `openfold3-p2-145k` or `openfold3-p2-155k`, corresponding to `of3-p2-145k.pt` or `of3-p2-155k.pt` | `>=0.4,<0.4.4dev0`, legacy |
| OpenBind-0 | `openbind-2025-06-30-174k`, `of3-ob-2025-06-30-174k.pt` | `>=0.5.0`, default at this commit |

The table and flowchart in the [parameter guide](https://openfold-3.readthedocs.io/en/latest/parameters_reference.html) disagree on versions. The [registry, L39–58](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/entry_points/parameters.py#L39-L58), sets a narrower compatibility range for p2 than the overview shows and marks both p1 and p2 as legacy. To reproduce p2, retain a compatible older environment and the file checksums. Choose either `--inference-ckpt-name` or `--inference-ckpt-path`. An explicit path locates a file, but you still need to check architecture and tensor compatibility. See [checkpoint validation, L524–649](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/entry_points/validator.py#L524-L649).

## 2. From one batch to a training run you can resume

[Sections 1–2 of the training guide](https://openfold-3.readthedocs.io/en/latest/training.html) describe two routes. For the first exercise, use the official subset with 8 training structures, 4 validation structures and their features. The full-data route synchronizes the preprocessed PDB from S3. The PDB download alone omits the distillation data needed for the full training mixture.

```bash
pixi run -e openfold3-cuda12 setup-pdb-subset
test -s datasets/train_pdb_subset.yaml
pixi run -e openfold3-cuda12 pytest -v -rs openfold3/tests/test_training_full.py -k smoke
```

The [integration test](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/tests/test_training_full.py#L15-L106) generates a temporary configuration and runs the real CLI. The smoke test sets training and validation workers to 0 and both `epoch_len` and `max_epochs` to 1. It requires a successful subprocess exit and a `*.ckpt` file. Distinguish `PASSED` from `SKIPPED`. Missing GPU access, the CLI or the subset may cause a skip. Avoid relying on temporary checkpoints for long-term storage. Subset preparation may download the full index first, so check available disk space and network access.

For a longer exercise with a defined endpoint, start with the [full subset configuration](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/scripts/datasets/pdb_subset_helpers.py#L493-L618) generated by the script. Run the following commands from the repository root. Use a new output directory on the first run so `last` cannot pick up an older experiment.

```bash
pixi run -e openfold3-cuda12 python - <<'PY'
from pathlib import Path
import yaml
from openfold3.entry_points.validator import TrainingExperimentConfig
cfg = yaml.safe_load(Path("datasets/train_pdb_subset.yaml").read_text())
out = Path("runs/subset-a")
if out.exists():
    raise SystemExit("Choose a new output directory")
cfg["experiment_settings"].update(output_dir=str(out), restart_checkpoint_path=None)
cfg["data_module_args"].update(epoch_len=4, num_workers=0, num_workers_validation=0)
cfg["pl_trainer_args"].update(max_epochs=2, log_every_n_steps=1,
                              check_val_every_n_epoch=1)
cfg["checkpoint_config"].update(every_n_epochs=1, save_last=True, save_top_k=-1)
TrainingExperimentConfig.model_validate(cfg)
Path("subset-a.yml").write_text(yaml.safe_dump(cfg, sort_keys=False))
PY
pixi run -e openfold3-cuda12 run_openfold train --runner-yaml subset-a.yml --seed 42 --data-seed 137
ls -lh runs/subset-a/checkpoints/
```

With a per-device batch size of 1, one GPU and no gradient accumulation, expect 4 optimizer updates per epoch and 8 across two epochs. `epoch_len` counts draws. It can differ from the number of distinct structures in the cache. Validation runs once per epoch, and Lightning may perform an initial sanity check. Confirm that the step count increases across two complete epochs, the loss stays finite, the number of valid validation samples exceeds 0 and the last checkpoint lets you resume. The first batch log alone is insufficient evidence of a parameter update. The learning rate may start at zero during warmup.

### 2.1 Read the runner file

[Section 3 of the training guide](https://openfold-3.readthedocs.io/en/latest/training.html) shows a single-GPU configuration. [initial_training.yml](../source/?file=examples/training_yamls/initial_training.yml) is a distributed template for multiple datasets. The [train entry point](../source/?symbol=openfold3/run_openfold.py:train) reads the specified YAML, applies the CLI values of `--seed`, `--data-seed` and numerical precision, then passes the configuration to `TrainingExperimentConfig` for validation before starting the runner. The [CLI, L76–126](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/run_openfold.py#L76-L126), accepts both spellings of the runner option.

| Configuration group | What you choose | What to check |
|---|---|---|
| `experiment_settings` | Output directory, training seed and resume policy | Use a fresh directory for a new experiment and the original directory to resume. |
| `data_module_args` | Batch per device, draws per epoch, data seed and loader processes | The data seed defaults to the training seed. Even with a fixed data seed, check the distributed data partitions. |
| `dataset_configs.train` and `validation` | Sampling strategy, cropping, MSA, templates and loss weights | Training and validation need different sampling policies. |
| `dataset_paths` | Files for each dataset alias | Match each alias exactly and verify access from every node. |
| `model_update` | `presets: [train]` plus `custom` overrides | Some fields belong under `settings.memory.train` and others under `architecture.shared`. |
| `pl_trainer_args` | Devices per node, node count, maximum epochs, precision and validation frequency | `max_epochs: -1` requires another stopping condition. Bound the first experiment. |
| `logging_config` and `checkpoint_config` | Log destination, checkpoint frequency and retention | Without W&B, set `wandb_config: null` and remove template placeholders. |

### 2.2 Convert step counts when moving from one GPU to 256

With even partitions, exact division and no dropped batches, samples per optimizer update are approximately the product of batch per device × GPUs per node × nodes × gradient accumulation steps. In the single-GPU example, `epoch_len=500` gives about 500 steps. The initial training template gives `128000 ÷ (1 × 8 × 32 × 1) = 500` steps. Switching that template directly to one GPU would increase the gap between checkpoints to approximately 128000 steps. When reducing GPU count, recalculate epoch length from the desired number of updates, then check the global step count.

The multi-node commands in [Sections 4–5 of the training guide](https://openfold-3.readthedocs.io/en/latest/training.html) require a matching process launcher. With `cluster_environment: auto`, Slurm manages ranks when launched through `srun`. If the CLI runs directly in an sbatch script, the program launches local processes. When explicitly delegating launch to Slurm, match `--ntasks-per-node` to `devices` and confirm the world size to avoid launching ranks twice. W&B is optional. If enabled, supply the project and entity and log the actual learning rate, gradient norm, training step, validation time and count of valid structures at regular intervals.

### 2.3 Saving, resuming, changing stages and exporting

| Goal | Configuration | State used |
|---|---|---|
| Train from scratch | `restart_checkpoint_path: null` | Random model initialization and a fresh optimizer |
| Resume interrupted training | `restart_checkpoint_path: last` or an explicit full checkpoint path, with manual loading off by default | Lightning restores saved model, optimizer, learning-rate scheduler and training loop state. |
| Start a new fine-tuning stage | Specify an existing compatible file and enable manual loading. | Load the model and exponential moving average (EMA), optionally preserve step counters, and construct a new optimizer. |
| Release inference parameters | Extract EMA weights from a trusted full training checkpoint. | Inference parameters alone cannot restore the optimizer state saved in a training checkpoint. |

The short example in [Sections 6–7 of the training guide](https://openfold-3.readthedocs.io/en/latest/training.html) specifies only a path. To start a new stage from EMA weights with a fresh optimizer and reset time counters, replace the following section in an existing training YAML and point it at a file that exists.

```yaml
experiment_settings:
  mode: train
  output_dir: ./runs/subset-b
  restart_checkpoint_path: ./runs/subset-a/checkpoints/last.ckpt
  ckpt_load_settings:
    manual_checkpoint_loading: true
    init_from_ema_weights: true
    restore_lr_scheduler: false
    restore_time_step: false
    strict_loading: true
```

The [experiment runner, L566–627](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/entry_points/experiment_runner.py#L566-L627), passes `None` for the Lightning `ckpt_path` during manual loading. `restore_lr_scheduler` reads `global_step` to reconstruct the position in the learning-rate schedule. `restore_time_step` requires `loops.fit_loop` and restores the data module when its state is available. Inference-only parameters lack these keys. The [loader, L42–78](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/utils/checkpoint_loading_utils.py#L42-L78), distinguishes bare parameter dictionaries, DeepSpeed and Lightning files. Load only files from trusted sources. Manual loading reads the path literally, so the string `last` will not automatically locate the checkpoint.

The [checkpoint rules, L58–89](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/entry_points/validator.py#L58-L89), prohibit saving mid-epoch by step count or elapsed wall time. Use `every_n_epochs: 1` and `save_last: true`, then adjust `epoch_len` to control how much work you might have to repeat. `save_top_k: -1` retains every checkpoint, so budget disk space for long runs. Enabling `preemption_safe_resume` also requires W&B and a stable run ID. An existing run takes the full restore path first. See [validation, L469–521](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/entry_points/validator.py#L469-L521).

```bash
pixi run -e openfold3-cuda12 python scripts/dev/convert_ckpt_to_ema_only.py runs/subset-a/checkpoints/last.ckpt runs/subset-a/inference.ckpt
pixi run -e openfold3-cuda12 run_openfold predict --inference-ckpt-path runs/subset-a/inference.ckpt --query-json examples/example_inference_inputs/query_ubiquitin.json --use-msa-server false --use-templates false --output-dir runs/subset-a/prediction
```

The [export script](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/scripts/dev/convert_ckpt_to_ema_only.py) extracts `ema.params`, creates a temporary file and then writes the versioned output. Keep the original training checkpoint. This prediction checks the interface and file formats. Eight training steps provide no basis for a claim about biological accuracy.

## 3. How data files become a training sample

The [data pipeline](https://openfold-3.readthedocs.io/en/latest/data_pipeline_reference.html) begins with a PDB snapshot, the Chemical Component Dictionary (CCD) and sequence alignments. The [cache guide](https://openfold-3.readthedocs.io/en/latest/understanding_dataset_caches.html) explains what the DataLoader retrieves through four kinds of index, covering structures, chains, interfaces and reference molecules. Trace one structure through the steps below before scaling up to the whole dataset.

```text
mmCIF + CCD → masked structure NPZ, reference molecule SDF, FASTA, metadata.json
FASTA → MSA for each unique sequence → representative sequence map + alignment NPZ
Metadata + representative map → training cache → validation cache filtered for homology to training data
Template mmCIF → per-chain NPZ + molecule type index
Template hits + dates + per-chain NPZ → training and validation caches with template IDs
Final caches + arrays + reference molecules → sampling → cropping → feature tensors → model
```

### 3.1 Download preprocessed data or rebuild from mmCIF

The official full-data location is `s3://openfold3-data/pdb_training_set/`. Inspect the volume before deciding whether to synchronize. The current bucket inventory and mirror integrity were not verified here.

```bash
aws s3 sync s3://openfold3-data/pdb_training_set/ ./datasets/pdb_training_set/ --no-sign-request --dryrun
```

When rebuilding, ensure unique filename stems and pin the release date and CCD snapshot. Use the [CCD converter](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/scripts/data_preprocessing/preprocess_ccd_biotite.py) and [structure preprocessor](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/scripts/data_preprocessing/preprocess_pdb_of3.py). Read `pdbx_seq_one_letter_code_can` and `_entity_poly_seq` alongside the experimentally resolved atoms. Suppose a full chain has 100 residues and residues 19 and 20 are missing. Residue 21 still belongs at position 21 of the full sequence. Renumbering resolved residues consecutively can shift all subsequent alignments, templates and supervision by two positions. Mask unresolved atoms out of the loss.

Audit the documentation example `4ws7` by hand. Both the protein and the ligand have author chain ID A, but their label chain IDs are A and B. The cache uses numeric keys 1 and 2. Grouping by author chain letter alone would mistakenly merge two entities. `metadata.json` also records success, skip or failure status, experimental method, resolution, release date, token count and interfaces with minimum interchain heavy-atom separation below 5 Å. This distance defines an interface for indexing. DockQ success uses a separate criterion.

### 3.2 Distinguish the reference molecule from the target conformation

Standard single-component molecules are indexed by CCD code. Multiresidue references such as glycans can use the combination of structure ID and entity number. Preprocessing caches the conformer-generation strategy that succeeded. Training can still generate conformers dynamically. The strategies are tried in order, starting with RDKit ETKDG, followed by random initialization, ideal CCD coordinates and CCD model coordinates. Verify that the SDF field `atom_annot_atom_name` matches the target array’s atom names, then check `atom_annot_used_atom_mask`. Exclude atoms missing from fallback coordinates from valid geometric observations. Keep canonical SMILES for clustering and the reference molecular graph for atom identity.

### 3.3 Representative sequences, clustering and denominators

After [collecting the FASTA files](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/scripts/data_preprocessing/collect_preprocessed_fastas.py), compute one alignment for each unique sequence. [Build the representative sequence map](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/scripts/utils/generate_representatives_from_msa_directory.py) and then [preparse the alignments](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/scripts/data_preprocessing/preparse_alignments_of3.py). In the documentation example `1a3n`, protein chain 1 points to `7pch_A`. The alignment is in `7pch_A.npz`. Constructing its filename from the target structure ID would lead to the wrong file. Ligand chain 2 points to HEM, so a null MSA pointer is expected.

| Stage | How it is built | What to retain for audit |
|---|---|---|
| [Training cache](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/scripts/data_preprocessing/create_pdb-weighted_training_dataset_cache.py) | Filter by date, resolution and other criteria. The documented resolution limit is 9 Å. Cluster regular proteins at 40% sequence identity, peptides shorter than 10 residues and nucleic acids by exact identity, and ligands by canonical SMILES. | Cluster ID and size for each chain, MSA representative, and interface cluster formed from sorted chain cluster IDs |
| [Validation cache](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/scripts/data_preprocessing/create_pdb_validation_dataset_cache.py) | Read the training cache first. Tighten the resolution limit to 4.5 Å and check token count and homology. | Keep `low_homology`, `metric_eligible` and `use_metrics` separate. For ligands, also retain experimental model fit `ranking_model_fit`. |
| [Template arrays](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/scripts/data_preprocessing/preprocess_template_structures_of3.py) | Write NPZ files by entry and label chain ID. | Retain `chain_id_to_moltype.npz` in the same directory. Without it, the precache step may omit the whole entry. |
| [Template alignment cache](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/scripts/data_preprocessing/preprocess_template_alignments_new_of3.py) | Process training and validation separately. Look up `colabfold_template.m8` by representative ID and record hits, ranks, release dates and residue mappings. | Use the updated JSON with template IDs as the final index. In the example, `min_release_date_diff: 60` requires each template to have been released at least 60 days earlier. |

Examples of low homology in validation include protein sequence identity below 40% and ligand Tanimoto similarity below 0.85. Balanced sampling can exclude otherwise eligible entries from reporting. Suppose validation contains 80 interfaces, 50 marked `metric_eligible` and 30 marked `use_metrics`. If that last flag defines the reported set, start with those 30 and list how many failed or lacked valid values. Publishing the denominator prevents model failures from silently shrinking the evaluation set.

### 3.4 Verify the directories used by the YAML

Paths below are relative to the preprocessed PDB root. Compare the [path construction code, L493–518](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/scripts/datasets/pdb_subset_helpers.py#L493-L518), with the [initial training example, L177–260](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/examples/training_yamls/initial_training.yml#L177-L260). Files from your own cache generation may have different names. Check the IDs inside them and the accompanying arrays.

| YAML field | PDB data directory or file |
|---|---|
| `alignment_array_directory` | `alignment_arrays/`, indexed by representative sequence |
| `dataset_cache_file` | `dataset_caches/training_cache_with_templates.json` or `validation_cache_with_templates.json` |
| `target_structures_directory` | `preprocessed_pdb_data/standard/structure_files/` in `npz` format |
| `reference_molecule_directory` | `preprocessed_pdb_data/standard/reference_mols/` |
| `template_cache_directory` | `templates/train_template_cache/` or `templates/val_template_cache/` |
| `template_structure_array_directory` | `templates/template_structure_arrays/` in `npz` format |

Rebuild affected downstream indexes whenever the snapshot, representative sequences, template dates or clustering policy change. If no representatives have template alignments, check ID conventions and paths first. If only a few are missing, record the missing fraction and check which molecule types may be disproportionately affected.

## 4. How much computation happens in one training forward pass?

### 4.1 What each training stage optimizes

| Repository example | Token budget | Noisy training views per structure | Main changes |
|---|---|---|---|
| [Initial training](../source/?file=examples/training_yamls/initial_training.yml) | 384 | 48 | Mix multiple sources. The PDB weights for contiguous, spatial and spatial-interface crops are 0.2, 0.4 and 0.4, respectively. |
| [FT1](../source/?file=examples/training_yamls/finetune_1.yml) | 640 | 32 | Set the bond loss weight to 4 and the smooth lDDT weight to 0. Switch to the fine-tuning model selection scheme. |
| [FT2](../source/?file=examples/training_yamls/finetune_2.yml) | 768 | 32 | Retain the loss settings, expand the context and raise the disordered PDB weight from 0.01 in FT1 to 0.02. |
| [FT3](../source/?file=examples/training_yamls/finetune_3.yml) | 768 | Skip the training denoising branch | Train confidence only, use only weighted PDB, enable PAE and restrict the EMA update scope. This is a p1-style stage. |

Correct two placeholder settings before launching the [FT3 template, L1–25](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/examples/training_yamls/finetune_3.yml#L1-L25). Preemption recovery is enabled, but the W&B ID is empty. If you are not using W&B, disable `preemption_safe_resume` and set `wandb_config` to null. For manual loading, also replace `last` with an actual checkpoint path. Keeping `restore_time_step: true` requires a file with full training state.

The initial training template assigns relative weights of 0.5, 0.495, 0.005, 0.02 and 0.05 to PDB, long-monomer distillation, short-monomer distillation, disordered PDB and RNA, respectively. These sum to 1.07. The [data module, L359–383](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/data/framework/data_module.py#L359-L383), normalizes them, giving weighted PDB approximately 46.73% of the mixture. If this is the only remaining source, a weight of 0.5 becomes an effective share of 100%. When removing a dataset, also remove its path references.

Monomer distillation samples do not require interface crops. Contiguous and spatial crops receive weights of 0.25 and 0.75. Some distilled and disordered sources set confidence loss weights to zero, so a particular head may receive no supervision from that batch. The validation configuration disables token cropping and data-stage subsampling of the main MSA, and takes the four highest-ranked templates. Training can select four templates at random. Validation can sometimes require more GPU memory than training. In FT1 and FT2, `swiglu_seq_chunk_size=1024` and diffusion loss `chunk_size=2` control chunking. A separate field, `architecture.shared.diffusion.no_samples=32`, sets the number of noisy training views.

### 4.2 From atoms and tokens to a state the model can recycle

The [model dimensions and layer counts](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/config/model_config.py#L172-L425) give the single representation `s` a width of 384 and the pair representation `z` a width of 128. Let N be the number of tokens, A the number of atoms and M the number of MSA rows. A standard amino acid usually contributes one token, while a ligand can be tokenized by atom. N can therefore differ from protein sequence length. One BF16 array of shape `[N,N,128]` takes about 36 MiB at N=384 and 144 MiB at N=768. This excludes attention intermediates, gradients and optimizer state.

```text
Reference atoms, sequence and chain relationships → input_embedder → s_input, s_init, z_init
                                                                          ↓
Zero initial state → normalize and project the recycled state → add initial representations
                             ↓
Template stack (2 blocks) → MSA module (4 blocks) → Pairformer (48 blocks) → s, z
                             ↑                                              │
                             └──────────── recycle until the final pass ─────┘
Final s, z ──→ sample coordinates without gradients → confidence heads, permute equivalent reference chains
           └─→ add noise to the aligned reference → predict denoised coordinates with gradients → loss
```

[run_trunk, L208–325](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/model.py#L208-L325), computes input representations once outside the loop. The initial state is zero, and the pair mask is the outer product of the token mask. Each pass re-embeds the MSA, computes template updates and runs the same stack of Pairformer blocks. The 48 blocks specify the depth of one pass. They do not imply 48 recycles. In this implementation, the 3 atom encoder blocks, 24 token Transformer blocks and 3 atom decoder blocks describe the internal depth of the denoiser. These counts alone provide no evidence for a separate token-refiner loop specific to another model.

### 4.3 Why can the model learn repeated refinement from gradients on the final pass?

During training, [forward, L650–726](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/model.py#L650-L726), draws the number of additional recycles R using a synchronized random stream. The [distributed configuration, L546–548](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/entry_points/experiment_runner.py#L546-L548), overrides shared.sync_seed with the experiment seed so all ranks use the same recycling depth. With the default upper bound of 3, R is drawn uniformly from 0, 1, 2 and 3. The actual number of calls is K=R+1, averaging 2.5. Let `h=(s,z)`, x be the input and ξ the randomness within a pass. Every call uses the same parameters θ. For K=3, the first two passes produce numerical outputs that the final pass treats as constant input.

```text
Forward    h0 ──Fθ──→ h1 ──Fθ──→ h2 ──Fθ──→ h3 ──→ loss
Backward   no graph on first two   ⊣    ↑─────────────┘
           gradient stops here         θ receives a gradient
Next batch updated θ is used on calls 1, 2, 3 and so on
```

At K=1 the model learns to produce a usable representation from an empty state. At K=3 it learns to process the intermediate result left by two previous passes. Random depth exposes the same parameters to input states of varying quality. Because all passes share parameters, the update from the final pass also affects the first pass on the next batch. The initial embedding outside the loop can still receive gradients through its direct connection to the final pass. Confidence-only training disables gradients for the final trunk pass as well.

A scalar example shows the cost of truncation. Set `h₀=1`, `hₖ=θhₖ₋₁` and `θ=2`. Run two passes with loss `L=(h₂−3)²/2`. The forward values are 2 and 4. With truncation, the derivative is `(4−3)×2=2`. With full backpropagation, `h₂=θ²` and the derivative is `(4−3)×2θ=4`. The forward values agree exactly, but the full gradient is twice as large. In general, even the direction can differ. Truncation saves activation memory at the cost of losing the gradient through earlier choices that shaped later states. It guarantees neither an improvement from extra passes nor convergence to a fixed point.

A Looped Transformer can also reuse parameters across repeated calls. The name leaves the gradient policy open. Full backpropagation through time (BPTT) accumulates each shared call’s contribution to the final loss. Truncation to the last k steps keeps a window, while per-pass supervision adds local losses to intermediate states. The OpenFold3 final-pass policy corresponds to a window of length 1. For a controlled comparison, match inputs, randomness, training compute and inference depth. Report accuracy, memory and latency at each K alongside the parameter count.

### 4.4 Coordinate sampling, denoising supervision and confidence

During training, the [sampler, L363–435](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/model.py#L363-L435), runs a small rollout of 1 sample over 20 steps without gradients. The model then calls the auxiliary heads outside that no-gradient region. When a reference is available, the predicted coordinates determine how to permute equivalent chains before aligning the reference and its masks. If two identical chains swap labels, a direct comparison by chain letter can penalize an equivalent conformation.

The [training denoising branch, L470–513](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/model.py#L470-L513), creates copies of the same reference, centers them, applies random rigid-body transformations and draws a separate noise level for each copy. The formula is `t = 16 × exp(−1.2 + 1.5n)`, with n drawn from a standard normal distribution. For n=0, t is about 4.82 Å. Independent coordinate noise with standard deviation t is added to each copy. One parallel prediction produces `[B,S,A,3]`. Here S=48 counts noisy training views. The value 16 is a noise scale parameter. It cannot establish that another architecture uses that value as a gate.

The initial training example sets `use_confidence_emb_prob=0.8` and `use_conditioning_prob=0.8`. The first controls whether the confidence branch receives the pair representation z. It still receives the single representation s when z is disabled. The second controls conditioning for training denoising. The [head computation, L166–205](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/model/heads/head_modules.py#L166-L205), first predicts a distogram from z, then detaches the trunk representations and coordinates entering the confidence branch from the gradient graph. The confidence loss trains the confidence head without directly updating the trunk through this path. Validation and inference default to full sampling, with 5 samples and 200 steps, and skip the training denoising branch.

### 4.5 What happens after backward?

Read the [optimizer configuration, L142–188](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/config/model_config.py#L142-L188), together with the [runner’s manual optimization path, L388–478](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/runner.py#L388-L478). The default path clears gradients at the start of each microbatch, runs local backpropagation and clips gradients per sample at a threshold of 10. Across multiple GPUs, it temporarily suppresses automatic DDP synchronization. At the accumulation boundary it synchronizes and averages gradients, steps the optimizer and learning-rate scheduler, then clears the accumulator. Averaging before clipping would change the result. Manual accumulation is controlled by `settings.manual_optimization.accumulate_grad_batches`, which defaults to 1.

[Adam and the scheduler, L861–899](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/runner.py#L861-L899), use a peak learning rate of 0.0018, β values of 0.9 and 0.95, and ε of 10⁻⁸. The learning rate warms up from 0 over 1000 steps. The decay start and interval are both set to 50000 steps, and the factor is 0.95. [EMA updates, L770–779](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/runner.py#L770-L779), occur only after an actual optimizer update, with a default decay of 0.999. At [validation start, L595–608](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/runner.py#L595-L608), the model switches to smoothed weights when available. State which weights produced each curve when comparing training with validation.

## 5. Inference experiment with six structures and three ways to allocate the budget

The [inference guide](https://openfold-3.readthedocs.io/en/latest/inference.html) and [input format](https://openfold-3.readthedocs.io/en/latest/input_format_reference.html) place one biological assembly under each key in `queries`. A single JSON file can hold multiple queries. Begin with the repository’s ubiquitin example to remove network and database-version effects, then introduce precomputed alignments. The following configuration fixes two model seeds and three diffusion samples per seed.

```bash
cat > two-seeds.yml <<'YAML'
experiment_settings:
  seeds: [42, 137]
  use_msa_server: false
  use_templates: false
data_module_args:
  data_seed: 42
model_update:
  presets: [predict]
  custom:
    architecture:
      shared:
        num_recycles: 3
        diffusion:
          no_full_rollout_samples: 3
          no_full_rollout_steps: 200
YAML
pixi run -e openfold3-cuda12 run_openfold predict \
  --query-json examples/example_inference_inputs/query_ubiquitin.json \
  --runner-yaml two-seeds.yml --output-dir runs/ubq-2x3
```

[Configuration merging, L260–314](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/run_openfold.py#L260-L314), first reads the cached `runner.yml`, merges the explicit runner file, applies command-line arguments and finally validates the result. In the [configuration reference](https://openfold-3.readthedocs.io/en/latest/configuration_reference.html), nested models with fixed fields supply defaults for omitted settings. Provide complete lists and open-ended dictionaries because these can replace the defaults wholesale. If you declare presets explicitly, retain `predict`. The training command reads its own configuration. Do not assume that the cached inference configuration also affects training.

### 5.1 How many forward passes produce six candidates?

| One query, R=3, 200 steps | Model forwards | Total trunk calls | Candidates | Denoising steps per candidate |
|---|---|---|---|---|
| 1 seed × 6 samples | 1 | 4 | 6 | 200 |
| 2 seeds × 3 samples | 2 | 8 | 6 | 200 |
| 6 seeds × 1 sample | 6 | 24 | 6 | 200 |

For Q queries, M distinct seeds and S samples per seed, a complete run yields Q×M×S candidates and Q×M×(R+1) trunk calls. The S samples for one seed share the trunk conditions. Summing steps across all trajectories gives 1200 for each row. Several samples can run in parallel, so 1200 does not count serial network calls or imply equal wall time.

[Model seed validation](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/entry_points/validator.py#L353-L398) distinguishes `seeds: [42]` from `seeds: 42` with `num_seeds: 1`. The first uses 42 itself. The second draws one value from a pseudorandom number generator initialized with 42. The option `--num-model-seeds N` uses the second method and overrides both seed fields in the YAML. An explicit list cannot be combined with `num_seeds`. Set model seeds in the runner or CLI. The [query model](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/config/inference_query_format.py#L240-L249) has its own default [42]. The [query log](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/utils/callbacks.py#L317-L329) may still record that value even when the [inference dataset configuration](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/entry_points/experiment_runner.py#L905-L911) uses the experiment seeds. Cross-check `experiment_settings.seeds` in `experiment_config.json` against the actual seed directories. Unless separately fixed, the data seed defaults to the first model seed. Changing the seed list can therefore alter data-side randomness too.

The [prediction step, L933–981](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/runner.py#L933-L981), reseeds the model before each call. The base code defaults to R=3, giving 4 fixed trunk calls in inference. The p2 report used a deeper evaluation configuration. To isolate recycling depth, hold the input alignments, templates and explicit seed list constant. Change only `num_recycles` and record the actual tensors or random streams. An extra pass can consume additional random numbers. Using the same integer seed cannot guarantee elementwise-identical initial diffusion noise. A precisely paired ablation requires separate control or recording of the random streams for each branch.

### 5.2 Two sources of randomness in MSA subsampling

The guides to [generating alignments](https://openfold-3.readthedocs.io/en/latest/precomputed_msa_generation_how_to.html), [loading precomputed files](https://openfold-3.readthedocs.io/en/latest/precomputed_msa_how_to.html) and [processing MSAs inside the model](https://openfold-3.readthedocs.io/en/latest/precomputed_msa_explanation.html) address what to search, what to read and which rows each pass sees.

1. **Retrieval and pairing.** Public ColabFold mode sends protein sequences to an external service. **A query-level use_msas setting of false can still allow sequence uploads.** The [data module, L703–723](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/data/framework/data_module.py#L703-L723), decides whether to make requests from use_msa_server. The [server input preparation code, L599–628](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/data/tools/colabfold_msa_server.py#L599-L628), iterates over protein chains. Set `--use-msa-server false` explicitly for local processing. The offline example also disables templates. Prepare weights, CCD and any required alignments in advance. RNA can use a locally precomputed MSA. Columns for DNA and ligands are masked. Heteromers with distinct protein sequences can pair rows by species, favoring rows covering more chains. Homomers with identical sequences share the main MSA and are implicitly paired. A shared species gives a pairing clue without guaranteeing the correct pairing of paralogs.
2. **Data-stage row selection.** Results from multiple databases are stacked vertically in order. Chains are concatenated horizontally along the token axis. [MSASettings](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/config/dataset_config_components.py#L53-L116) caps the total at 16384 rows and paired rows at 8191. The field `dataset_config_kwargs.msa.subsample_main` controls data-stage subsampling of the main MSA. It is [on by default for training and off for validation and inference](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/config/dataset_config_components.py#L117-L147). At query level, `use_msas: false` falls back to a query-only alignment. Use `use_main_msas` and `use_paired_msas` to control the two sources individually.
3. **Row selection inside each trunk pass.** The default embedder concatenates a one-hot residue code, a deletion indicator and the deletion value into a 34-dimensional feature. Following the [configuration, L262–265](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/config/model_config.py#L262-L265), it samples valid rows from the combined main and paired alignment to a target depth of 1024. Every trunk pass calls this embedder. The [valid-row selection code, L389–422](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/model/feature_embedders/input_embedders.py#L389-L422), keeps all valid rows if fewer are available, filling with masked rows where needed. Repeated recycling cannot create new homology information from a lone query sequence.

The ubiquitin example checks the counts. It cannot demonstrate the benefit of subsampling a deep MSA. To test that benefit, supply a fixed deep alignment for the same public structure, record the overlap in valid row IDs between passes, and compare structural variation within and between groups.

### 5.3 Check that your alignments were actually read

| Route | Inputs and settings | What to verify |
|---|---|---|
| Query the service once, reuse the results | For an input cleared for public submission, run `run_openfold align-msa-server --query-json examples/example_inference_inputs/query_ubiquitin.json --output-dir runs/align`. | Pass `runs/align/query_msa.json` to predict with `--use-msa-server false`. Placing files in a directory alone does not trigger automatic cache reuse. |
| Generate alignments locally | Set FASTA, databases, environment, temporary directory and thread counts in the [Snakemake workflow](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/scripts/snakemake_msa/MSA_Snakefile). From its directory, check the edited configuration with `snakemake -np -s MSA_Snakefile --configfile example_msa_config_protein.json`. | Expect STO or A3M files per unique sequence. The documentation estimates about 330 GB for the base protein databases, an additional 2.3 TB for BFD or 1.5 TB for CFDB, and about 27 GB for the RNA databases. |
| Supply existing files | Disable the service, set the chain’s `main_msa_file_paths` and supply `paired_msa_file_paths` if pre-paired results exist. | Use file lists, per-chain directories or preparsed NPZ files. Each first row should match its chain, and pre-paired rows must follow the same order across chains. |

For a raw file to contribute to the main MSA, its name without the extension must be allowed in `max_seq_counts` and appear in `aln_order`. NPZ arrays can be read directly, but concatenation order and explicit zero-row limits still apply. `msas_to_pair` controls which sources supply species pairing, and `paired_msa_order` controls pre-paired inputs. If all you have is `uniprot_hits`, you may have configured only a pairing source. A replacement `max_seq_counts` must list every required name.

The saved main MSA can be deduplicated by sequence. Cross-chain pairing results must also be tied to the complex’s chain composition and stoichiometry. Set the service with `msa_computation_settings.server_url`. The options `save_openfold_outputs` and `save_colabfold_outputs` control the organized files and raw records, while `msa_file_format` selects NPZ or A3M. Keep the associations between sequences, representative IDs and queries in `mappings`. Archive them first because reusing an explicit output directory can overwrite some mappings.

### 5.4 Limits of templates, modifications and constraints

The [template guide](https://openfold-3.readthedocs.io/en/latest/template_how_to.html) describes two routes. The [template background page](https://openfold-3.readthedocs.io/en/latest/template_explanation.html) is still a placeholder in this version. The conventional route accepts STO, A3M or M8 template hits and their matching structures. The direct route accepts CIF or compressed CIF files in `template_cif_paths`, aligns them with Kalign and chooses a chain by sequence identity multiplied by coverage. The optional `template_cif_chain_ids` list must have the same length. A null entry requests automatic selection. Choose one route for each chain.

The template precache stores metadata such as release dates and chain sequences. The template cache stores validated hits and positional mappings. The structure arrays contain the atomic coordinates. For historical evaluations, retain at least the template list and cutoff date to rule out access to a later release of the same structure.

Protein `non_canonical_residues` uses positions starting at 1. Retrieval still uses the underlying sequence. Specify a ligand with either SMILES or a CCD code. Prefer mmCIF for storage because legacy PDB can truncate ligand names to three characters. The documentation still lists limitations for interchain covalent bonds, polymeric ligands and protein–RNA pairing. A string in an input file cannot by itself establish that the model built the intended chemical bond. A `pocket_constraint` identifies a ligand chain and pocket residues, with a default contact distance of 4 Å. This conditioning changes sampling, so present constrained and unconstrained predictions in separate columns.

### 5.5 Check for missing results before reading the ranking

```bash
python3 - <<'PY'
from pathlib import Path
import json
run = Path("runs/ubq-2x3")
settings = json.loads((run / "experiment_config.json").read_text())["experiment_settings"]
if settings["seeds"] != [42, 137]:
    raise SystemExit(f"Unexpected seeds: {settings}")
for seed in settings["seeds"]:
    folder = run / "ubiquitin" / f"seed_{seed}"
    files = sorted(folder.glob("*_model.cif"))
    if len(files) != 3:
        raise SystemExit(f"{folder} has {len(files)} models, expected 3")
    for model in files:
        scores = model.with_name(model.name.replace("_model.cif", "_confidences_aggregated.json"))
        metrics = json.loads(scores.read_text())
        print(model.name, metrics["avg_plddt"], metrics["ptm"])
PY
```

According to the [output guide](https://openfold-3.readthedocs.io/en/latest/inference.html#model-outputs), `*_model.cif` stores coordinates, `*_confidences.json` contains pLDDT, PAE and PDE, and the aggregate JSON provides pTM, ipTM, interface scores, a clash flag and the sample ranking score. Use pLDDT to locate local uncertainty. Inspect cross-domain or cross-chain blocks in PAE. PDE describes pairwise distance error. Where reference structures are available, evaluate lDDT, DockQ or RMSD separately from model confidence. The `has_clash` flag also leaves ligand chirality and bond plausibility to be checked separately.

Setting `write_full_confidence_scores: false` saves space but limits later per-atom and PAE audits. Use `write_latent_outputs: true` to save single and pair embeddings. Estimate the N² storage requirement before deciding. The file `timing.json` excludes MSA time. An end-to-end report should also capture queuing, retrieval, preprocessing, first compilation, inference, evaluation and retries after failures.

The [prediction exception handler](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/runner.py#L955-L990) can catch an out-of-memory error for one query and record it in `predict_err_rank*.log`. A successful process exit cannot guarantee complete outputs. For resumption with `skip_existing: true`, keep the seed list and sample count unchanged. A seed is skipped only when all its coordinate files exist. The skip check does not validate every metric file. Before resuming, back up `experiment_config.json`, `model_config.json`, `inference_query_set.json` and `summary.txt` because the new run can overwrite them.

### 5.6 Kernels and debugging

The [kernel guide](https://openfold-3.readthedocs.io/en/latest/kernels.html) describes cuEquivariance acceleration for triangle multiplicative updates and triangle attention. The inference switch is `model_update.custom.settings.memory.eval.use_cueq_triangle_kernels`. DeepSpeed can serve as a fallback when enabled. Otherwise, the fallback is PyTorch. The environment variable `CUEQ_TRIATTN_FALLBACK_THRESHOLD` controls the short-sequence threshold. Relevant shapes with hidden widths above 128 may also fall back. Installing cuEq alone gives no basis for attributing all denoising speedups to it.

The [preset combination](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/config/model_setting_presets.yml) `[predict, low_mem]` can reduce peak memory, at the cost of serializing some multisample work. AMD can use Triton. Measure cold compilation separately from warm-cache execution. MPS uses unified memory and has its own defaults. To compare speed and accuracy, fix inputs, weights, seed, R, S and step count. Collect actual kernel traces, peak device memory and repeated timings. Distributing independent queries across GPUs is distinct from applying context parallelism to a single long sequence.

For [container debugging](https://openfold-3.readthedocs.io/en/latest/debugging_how_to.html), use debugpy with path mappings and bind the port only to localhost or a controlled tunnel. Reproduce a failure in a single process first, recording the resolved paths, shapes, mask statistics and first nonfinite value. Then investigate multi-GPU communication. The [contribution guide](https://openfold-3.readthedocs.io/en/latest/contribution.html) asks developers to review changes, supply tests and use pytest, Ruff and a Markdown formatter. Check the additional rules for tasks reserved for first-time contributors before submitting changes upstream.

## 6. Reading the technical reports figure by figure | Which numbers can we compare?

### 6.1 The 78,000 steps of OF3p

[The first report, pages 1–2](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/assets/of3p1_technical_report.pdf), documents the architectural changes and the training process separately. Algorithm 31 uses 38 equal-width bins spanning 3.25–50.75 Å, with an additional bin for longer distances. The authors added LayerNorm before the final projection of the confidence head, removed the bias from LayerNorm in diffusion, and omitted the MSA update in the final MSA block because it has no effect on the returned pair representation. Initial training, FT1, FT2 and FT3 ran for 74,250, 1,750, 250 and 1,750 steps, respectively. Model selection metrics determined when each stage ended. This run did not use a nucleic acid self-distillation dataset.

- **Figure 1, page 3.** Standard evaluation used 5 MSA seeds with 5 diffusion samples each. The antibody experiment started with 50 seeds and subsampled 5. It kept paired rows and subsampled only unpaired rows. CASP16 aggregates multiple interfaces at the structure level. FoldBench and antibody results count individual interfaces. Averaging those bars directly would mix units of analysis.
- **Figures 2–3, pages 3–4.** In the RNA comparison, using an MSA improved RMSD for 8TJU by approximately 23 Å. One striking case cannot establish 23 Å as the average gain across RNA targets.
- **Figure 4, pages 4–5.** Runs N’ Poses stratifies targets by pocket similarity to the training set using SuCOS-pocket. Success requires ligand RMSD below 2 Å and lDDT-PLI above 0.8. AF3 used templates here, although the other AF3 comparisons in the report generally disabled templates. For ranking, the authors used chain-pair ipTM for ordinary interfaces, bespoke ipTM for antibodies and the sample ranking score for monomers. For p1, there is a substantial gap between the best sample generated and the sample selected.

### 6.2 Training data and the three stages of OF3p2

[The second report, pages 1–2](https://portal.openfold.io/reports/of3p2_technical_report.pdf), describes three key changes. First, the team drew representatives only from clusters with at least 3 members in MGnify 2025_03. Roughly 5 million sequences went through JackHMMer and HHblits and another 10 million through ColabFold / MMseqs2. The latter pipeline filtered out sequences with Neff at or below 4, leaving about 8 million. For each of the roughly 13 million sequences in total, the team ran predictions with and without templates using OpenFold’s AF2 weights and retained the structure with higher confidence. The 13 million count refers to distillation examples. It cannot be used as a count of experimentally determined PDB structures.

Second, the RNA pipeline used RFAM 15.1 clusters with at least 3 members and generated predictions with OF3p. Approximately 125,000 had a mean PDE below 2. The report discloses lower chemical validity in the MI300A / rocBLASLt version used for training. The team recomputed the public data using rocBLAS to correct this issue. The revised download supports a review of the method, although the inputs differ slightly from the original training run.

Finally, initial training ran for 131,500 steps on 256 H100 GPUs, FT1 for 8,000 steps and FT2 for 15,500 steps, totaling 155,000 steps. Including PAE from the start of initial training eliminated the separate FT3 stage. The p2 code fixed three issues involving multiplication of chain IDs in the template chain mask, a missing filter on the fraction of unresolved residues and incorrect use of the 15 Å inclusion criterion for pLDDT. Replacing the weights in the older implementation alone cannot reproduce these fixes.

### 6.3 Comparison conditions in p2 Figures 1–6

Unless otherwise specified, page 2 of the report states that the authors used 1,024 MSA rows, structural templates, “10 trunk recycles” in the authors’ own terminology, and 5 MSA seeds × 5 diffusion samples. The common subsets in the tables include only targets that all models in the comparison successfully predicted and evaluated. The authors evaluated OF3p2 on MI300A using a Triton implementation adapted from MegaFold. Other models used NVIDIA hardware or previously available results. The accuracy tables cannot answer questions about performance on identical hardware.

**Figures 1–2, pages 2–4.** The authors evaluated RnP with OpenStructure and ranked predictions by mean ipTM between the ligand and its contacting chains. They organized comparisons separately by the training cutoff dates of AF3 and Boltz-2. The latter group also required unchanged similarity bins. Compared with AF3, p2 has a larger gap after ranking than under oracle selection. The results highlight the difficulty of both covering enough relevant poses and selecting a good candidate from the pool.

**Figures 3–4, pages 5–6.** FoldBench evaluates monomers using lDDT and TM-score. Its interface plots show the fraction of cases with DockQ ≥ 0.23. Model selection uses the sample ranking score. The table transcribes the counts below the figures. Each cell gives the common evaluable count followed by the original total. Use these counts to assess coverage. Accuracy requires separate results. The authors subsampled Protenix-v1 from 20 seeds to 5 and reported no protein–peptide result for that model. Leave that entry blank. Boltz-2 used its default inference settings.

| FoldBench modality | Subset for the AF3 cutoff | Subset for the Boltz-2 cutoff |
|---|---|---|
| Protein monomer | 316 / 334 | 231 / 247 |
| RNA monomer | 15 / 15 | 9 / 9 |
| DNA monomer | 14 / 14 | 11 / 11 |
| Protein–protein | 244 / 275 | 186 / 205 |
| Protein–peptide | 41 / 51 | 34 / 38 |
| Protein–DNA | 301 / 330 | 256 / 271 |
| Protein–RNA | 54 / 70 | 47 / 61 |

**Figures 5–6, pages 6–8.** The antibody–antigen evaluation used the AF3 test set and complete biological assemblies. The MSA seed pools contained 1,000 seeds each for p2, Protenix-v1 and AF3, 600 for Boltz-1 and 300 for Chai-1. The authors used subsampling and bootstrapping to estimate mean DockQ and success rates at each quality threshold under different budgets. As seed count increased, p2 outperformed Protenix-v1 under oracle selection, but the latter performed better after ranking by model confidence. AF3 scaled better overall. The largest seed pool does not define a default budget per run across these models.

### 6.4 Separating OpenBind-0 results from current evaluations

[The OpenBind-0 announcement](https://openbind.uk/news/blog-openbind-0-advancing-open-molecular-structure-prediction/) describes a separate model with a training cutoff of June 30, 2025. On the RnP test set released after that date, inference guidance raised the fraction of predictions meeting both pose accuracy and PoseBusters chemical validity criteria from 48% to 61%, a gain of 13 percentage points. This figure applies to the specified data, joint criterion and sampling conditions. It cannot serve as an accuracy estimate for p2 or for complexes in general.

When entering these results into the evaluation workbench, record at least the model and weights, training cutoff, test set version, target ID, unit of analysis, template and MSA sources, seed list, sample count, recycle count, denoising steps, selection method and failure reasons. Keep historical papers, the live [CoFold Arena](https://cofoldarena.ai/) leaderboard and local reruns separate. If a model has a high oracle score and a low top-ranked success rate, inspect ranking first. If both are low, review input coverage, structural validity and sampling budget in turn. Without an experimental reference, report confidence, consistency and geometric checks only. The true oracle score is unavailable.

## 7. Course completion checks

1. Start with the pinned commit and the training subset. Save checkpoints for two epochs and confirm that the step count increases and at least one trainable floating-point parameter changes. Then increase the maximum epoch count to 3 in the same configuration, set `restart_checkpoint_path` to `last` and check that the step counter continues from the saved position.
2. Export the EMA weights and check the interface on the public ubiquitin example. Restore the matching pretrained weights and verify six structures and six sets of aggregate metrics under the 2×3 inference plan. Keep the same candidate budget and test 1×6 and 6×1. Record elapsed time and within-group variation for each plan.
3. Trace the `1a3n` cache back to the representative sequences and reference molecules. Explain why a single author chain ID can map to different label chain IDs. Identify a stage where a template date could leak future information.
4. Produce an auditable evaluation table with planned, completed and commonly evaluable counts, top-ranked performance and the best achievable result among the generated candidates. Attach the version, unit of analysis and source to each number.
