# How much of AF3-like training can we reproduce?

A model can accept your structures, update its weights and still leave its original training data or selection procedure undocumented. Use the four questions below to choose a codebase. For a concrete check, compare what happens when Mol-1 starts without a checkpoint with what the OpenDDE fine-tuning runner does. Then trace the loss used by OFold. Which predictions actually contribute a gradient?

## 1. What the audit covers

**AF3-like training releases reviewed on 2027-01-01**

A shortlist of OpenFold3, OFold and Mol-1 alone misses two important options. OpenFold3, Protenix-v1 and Boltz-1 all merit consideration for their public pretraining implementations. Both OFold and Mol-1 provide code paths for training and random initialization. The completeness of their published pretraining recipes and datasets needs separate assessment. Mol-1 stands out for clear instructions on fine-tuning with your own data.

The review covered official public releases at pinned GitHub commits. It examined documentation, training entry points, checkpoint branches, losses, data descriptions, versions and licenses. The reviewers did not install dependencies, run training, download the full large datasets or recalculate the papers’ results. “Yes” identifies evidence in the public implementation. Local execution remains untested. “Not found” applies only to the official versions inspected and leaves open what community forks may provide.

The audit asks four independent questions. **L1** asks whether a training entry point exists. **L2** asks whether users can fine-tune on their own data. **L3** asks whether a model can start training with randomly initialized weights. **L4** asks whether others can reconstruct the authors’ full pretraining data and staged recipe and reproduce the scores. At L3, distinguish a usable training implementation from one that also supplies a complete initial training configuration. At L4, distinguish having all the materials from having completed a reproduction.

## 2. Twelve model and version entries

| Model or version | L1 Training entry | L2 Custom-data fine-tuning | L3 Random initialization | L4 Original pretraining and results |
|---|---|---|---|---|
| OpenFold3, separating preview from the current OpenBind-0 | Yes | Accepts data in the required formats. General non-PDB workflow pending | Initial and staged training configs | Strong release evidence for preview data. OpenBind-0 needs its own review. Scores unreplicated |
| Protenix-v1 | Yes | CIF, MSA and template workflows available | Yes, the default permits starting without a checkpoint | Gaps remain in matching the authors’ distillation datasets to the full mixture recipe |
| Protenix-v2 | Relevant configs in shared code | Complete public v2 workflow unconfirmed. Original weights closed | Full v2 training path unconfirmed | v1 evidence cannot be carried over |
| OFold Medium/High | Yes | Runner accepts custom structures and pretrained weights | Yes, the code explicitly builds a new model | Default EDM training differs materially from the full published losses and curriculum |
| Mol-1 | Yes | Clear official small-scale workflow | Yes, checkpoint optional | Full original pretraining data, synthetic data and procedure unaccounted for |
| Boltz-1 | Yes, with outdated class paths in the current configs | Data processing and pretrained loading available | Yes | Structure and confidence training and key datasets released. Exact reproduction unverified |
| Boltz-2 | Some training components public | Complete official end-to-end workflow not found | Complete official pretraining launch recipe not found | Official training update still marked “coming soon” |
| OpenDDE-v1 | Shared fine-tuning runner | Yes, with restrictions | Supplied runner requires a checkpoint | Full original pretraining release not found |
| OpenDDE-v2 | Shared fine-tuning runner | Yes, with restrictions | Same runner restriction. Separate test code optimizes a tiny randomly initialized model | Tiny test cannot establish full pretraining reproduction |
| IntelliFold-v1 | Supported entry not found | Supported workflow not found | Full workflow not found | Unverified |
| IntelliFold-v2 | Supported entry not found | Supported workflow not found | Full workflow not found | Unverified |
| Chai-1 | Supported entry not found | Supported workflow not found | Full workflow not found | Unverified |

## 3. Version and implementation details that change the conclusions

### 3.1 OpenFold3 and the preview datasets

OpenFold3 combines an integrated training implementation with a public preview dataset release. Its initial training configuration lists weighted PDB, long and short monomers, disordered PDB, RNA distillation and their sampling weights. Separate configurations cover successive fine-tuning stages. The AWS registry explicitly lists OpenFold3-preview training data, including around 13 million long MGnify monomers. The current default checkpoint is OpenBind-0. It has a different training cutoff and architecture, so match versions independently. Custom data must also meet requirements for CIF, full sequences, unresolved residues, MSAs and caches. The README still lists a general non-PDB training workflow under “Upcoming.” [Training guide][of3train] · [Initial configuration][of3config] · [Data registry][of3data] · [Current model description][of3readme]

### 3.2 Protenix-v1 qualifies for the shortlist, with gaps at L4

`train_demo` starts without loading a checkpoint and `finetune_demo` explicitly loads v1 parameters. Preprocessing, MSA, template and RNA MSA workflows are public. Appendix A of the v1 report describes about 13 million monomer distillation examples and 14,000 disordered distillation examples in the original training run. The current default `weightedPDB` configuration and the `full` download list do not establish a complete correspondence between those two datasets and the published mixture recipe. The review could not locate a complete release within its scope. Other locations may contain additional material. [Training guide][ptxtrain] · [Download script][ptxdata] · [v1 report][ptxpaper]

### 3.3 OFold’s training loss and the auxiliary heads

The public Runner fixes the objective to `denoising_criterion`, which computes the EDM coordinate loss, and defaults to `compute_auxiliary_heads=False`. Turning on the auxiliary forward pass alone provides no evidence that the objective includes distogram or confidence losses or supervision from a detached 20-step mini-rollout. The full published recipe would require integrating those objectives, scheduling them and verifying their effects. During training, `forward` uses the configured recycle count by default. With no `msa_indices`, it consumes all prepared MSA rows. The README’s per-pass MSA sampling describes `predict`. Check the training path separately. [Runner][ofoldrunner] · [Criterion][ofoldloss] · [Model][ofoldmodel]

Table 5 of the technical report pairs 512-token crops with 64 noise samples in stage one and 768-token crops with 32 noise samples in stage two. Both stages draw trunk depth from U{1…10}. Stage two adds EDR and a detached 20-step confidence rollout. ERMA denotes ERM-aware domain reweighting. EMA denotes an exponential moving average of model parameters. The report supports these distinctions. [Technical report, PDF pages 18–19][ofoldpaper]

### 3.4 Mol-1 can fine-tune and start from random weights

The trainer first constructs `Mol(config)` and loads parameters only if the checkpoint setting is nonempty. Fine-tuning is therefore one of several possible training paths. The best documented workflow takes a custom CIF through preprocessing, protein MSA generation, fine-tuning and prediction. It generates unpaired protein MSAs, disables RNA MSA and templates and has no validation set by default. The authors say the default fine-tuning configuration, with 384-token crops and 48 diffusion samples per structure, fits on a single 95 GiB GPU. The figure describes the GPU’s memory capacity. The audit did not measure peak memory use. Training noise instances and inference output samples have different roles. The data documentation explicitly excludes structure mmCIF files, bioassembly dictionaries and training indices from the auxiliary archive. The review also found insufficient evidence of a complete public release of the synthetic pretraining data. [Fine-tuning guide][molft] · [Trainer][moltrain] · [Data description][moldata]

### 3.5 Boltz-1 and Boltz-2 have different training releases

Boltz-1 provides structure and confidence training, PDB data, OpenFold distillation data and processing for custom mmCIF files. Three current YAML files still refer to `boltz.model.model.Boltz1`. The class has moved to `boltz.model.models.boltz1.Boltz1`. This discrepancy is visible by inspecting the code. Boltz-2 includes `training_step`, structure losses and a v2 data module. The README still marks the complete training update as “coming soon,” and the existing guide covers Boltz-1. These components alone cannot establish that a complete workflow covering structure and affinity training has shipped. [Training guide][boltztrain] · [Configuration][boltzconfig] · [README][boltzreadme]

### 3.6 OpenDDE-v1 and v2 share a minimal fine-tuning runner

By default, the runner trains only diffusion. The `all` setting extends updates to the trunk and distogram. Confidence remains frozen, as does `constraint_embedder` in v2. This runner disables MSA, templates and RNA MSA and always loads a checkpoint. These restrictions describe the fine-tuning entry point. They say nothing about whether the model can use MSAs or templates during inference. The v2 source includes a test that takes a single optimization step on a tiny randomly initialized model. The reviewers did not run it. Even a successful test would leave full-scale pretraining of the original model unverified. [Fine-tuning runner][ddefinetune] · [Model registry][dderegistry]

### 3.7 IntelliFold-v1, IntelliFold-v2 and Chai-1 as inference controls

For all three, the audit confirmed public inference and found no supported end-to-end training workflow. IntelliFold includes training data components. The current CLI focuses on v2 JAX inference, and the historical v1 README and repository tree also lack a complete training release. The older PyTorch runner still supports v1 and v2 inference. Chai-1 loads TorchScript core modules. The official source tree and documents examined provide no complete training or fine-tuning runner. Third parties could still develop training support. [Current IntelliFold][intellireadme] · [Historical IntelliFold v1][intelliv1] · [Chai-1][chai]

## 4. Which license applies to each artifact?

- The official Protenix-v2 statement explicitly calls the weights proprietary and confidential and excludes them from open-source licensing. The general Apache statement at the bottom of the page cannot override that exception. [v2 statement][ptxlicense]
- According to the OpenDDE README, Apache-2.0 covers the code and v1 weights. A separate Community License covers v2 weights and derivative models. [License details][ddelicense]
- The current OFold repository uses MIT. At the pinned revisions, both official Medium and High model cards explicitly release their weights under MIT. Historical mirrors require separate checks. [Code license][ofoldlicense] · [Medium card][mediumcard] · [High card][highcard]
- OpenFold3 code and parameters use Apache-2.0. The preview data uses CC BY 4.0. The review confirmed Apache-2.0 for Mol-1 code and did not independently audit all weight and upstream data licenses. A repository’s top-level LICENSE cannot establish the terms of the entire data supply chain.

## 5. Choose a codebase for the question

- **Architecture changes or large-scale pretraining research.** Start with OpenFold3 and Protenix-v1. Boltz-1 also provides a well-documented baseline once the current template compatibility issue is resolved.
- **Fine-tuning on your structures.** Mol-1 and Protenix-v1 provide clear workflows. OFold also has a configurable Runner. First identify which losses and modules the task needs.
- **Limited adaptation of diffusion or trunk.** OpenDDE-v1 and v2 have a direct entry point. Review the limits on MSA, templates and confidence, then decide which gaps you would need to address.
- **Retraining the original model and reproducing its results.** The review cannot award an unconditional L4 to any of these projects. The OpenFold3-preview data release has unusually strong supporting evidence. Mapping the current OpenBind-0 version still requires independent verification.

## 6. Pinned revisions

| Repository | Commit reviewed |
|---|---|
| aqlaboratory/openfold-3 | 914f5877c2bbd93f4edfb35d9dfab51319f2611d |
| bytedance/Protenix | 85767b811c40ed46e73a9b39519cf6bfca8701ba |
| valhalla-technology/OFold | b0dec8457f9fe354817ac2a6efc5405640cd7bb6 |
| molence/Mol-1 | 442a4df50f0b299c52dc89d0fd30491cae39f0a8 |
| jwohlwend/boltz | b1ebfc46ecf57f5414e0d1a6f9027bbb122c53bc |
| aurekaresearch/OpenDDE | 41f404af54df1a810c22d256cc9f314dbbf9a149 |
| IntelliGen-AI/IntelliFold | 9c131b2aa5874e78196deb0e559cd1b934c6bb3e |
| chaidiscovery/chai-lab | 27e6055bed9e2abeb455674108aaec453a42d84e |

[of3train]: https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/docs/source/training.md
[of3config]: https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/examples/training_yamls/initial_training.yml
[of3data]: https://registry.opendata.aws/openfold3/
[of3readme]: https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/README.md
[ptxtrain]: https://github.com/bytedance/Protenix/blob/85767b811c40ed46e73a9b39519cf6bfca8701ba/docs/training_inference_instructions.md
[ptxdata]: https://github.com/bytedance/Protenix/blob/85767b811c40ed46e73a9b39519cf6bfca8701ba/scripts/database/download_protenix_data.sh
[ptxpaper]: https://github.com/bytedance/Protenix/blob/85767b811c40ed46e73a9b39519cf6bfca8701ba/docs/PTX_V1_Technical_Report_202602042356.pdf
[ofoldrunner]: https://github.com/valhalla-technology/OFold/blob/b0dec8457f9fe354817ac2a6efc5405640cd7bb6/ofold/runners/runner.py#L192
[ofoldloss]: https://github.com/valhalla-technology/OFold/blob/b0dec8457f9fe354817ac2a6efc5405640cd7bb6/ofold/model/training.py
[ofoldmodel]: https://github.com/valhalla-technology/OFold/blob/b0dec8457f9fe354817ac2a6efc5405640cd7bb6/ofold/model/model.py
[ofoldpaper]: https://github.com/valhalla-technology/OFold/blob/b0dec8457f9fe354817ac2a6efc5405640cd7bb6/report/OFold-Technical-Report.pdf
[molft]: https://github.com/molence/Mol-1/blob/442a4df50f0b299c52dc89d0fd30491cae39f0a8/docs/finetune.md
[moltrain]: https://github.com/molence/Mol-1/blob/442a4df50f0b299c52dc89d0fd30491cae39f0a8/mol/runner/train.py
[moldata]: https://github.com/molence/Mol-1/blob/442a4df50f0b299c52dc89d0fd30491cae39f0a8/docs/data_sources.md
[boltztrain]: https://github.com/jwohlwend/boltz/blob/b1ebfc46ecf57f5414e0d1a6f9027bbb122c53bc/docs/training.md
[boltzconfig]: https://github.com/jwohlwend/boltz/blob/b1ebfc46ecf57f5414e0d1a6f9027bbb122c53bc/scripts/train/configs/structure.yaml#L78
[boltzreadme]: https://github.com/jwohlwend/boltz/blob/b1ebfc46ecf57f5414e0d1a6f9027bbb122c53bc/README.md
[ddefinetune]: https://github.com/aurekaresearch/OpenDDE/blob/41f404af54df1a810c22d256cc9f314dbbf9a149/runner/finetune.py
[dderegistry]: https://github.com/aurekaresearch/OpenDDE/blob/41f404af54df1a810c22d256cc9f314dbbf9a149/opendde/config/model_registry.py
[ddelicense]: https://github.com/aurekaresearch/OpenDDE/blob/41f404af54df1a810c22d256cc9f314dbbf9a149/README.md
[intellireadme]: https://github.com/IntelliGen-AI/IntelliFold/blob/9c131b2aa5874e78196deb0e559cd1b934c6bb3e/README.md
[intelliv1]: https://github.com/IntelliGen-AI/IntelliFold/blob/98ce79cb336b8f13504b89440f8f564b404cfeef/README.md
[chai]: https://github.com/chaidiscovery/chai-lab/blob/27e6055bed9e2abeb455674108aaec453a42d84e/README.md
[ptxlicense]: https://github.com/bytedance/Protenix/blob/85767b811c40ed46e73a9b39519cf6bfca8701ba/README.md#L26
[ofoldlicense]: https://github.com/valhalla-technology/OFold/blob/b0dec8457f9fe354817ac2a6efc5405640cd7bb6/license.md
[mediumcard]: https://huggingface.co/valhalla-technology/ofold-medium/blob/acb7933ad183ba6bf834d9fba4e4a2d793b06390/README.md
[highcard]: https://huggingface.co/valhalla-technology/ofold-high/blob/b88d88a7b571958d939681bf6584ee93cffc6b75/README.md

