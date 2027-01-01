# AF3 learning and experiment paths

Start with a prediction you can explain, trace training and inference through the source, and use paired results to decide whether another model adds value. The three paths are **AlphaFold Server, OpenFold3 code and multi-model evaluation**. Each detailed lesson has a complete Chinese and English edition; use the language switch in the header.

## 01 · Understand AlphaFold Server

Read the [paragraph companion](../server-guide-en/), then follow the [module-by-module architecture lesson](../architecture-en/) from input molecules to coordinates and confidence. Click a module in the diagram to reach its explanation and pinned source references in official AF3 and OpenFold3.

Learn how protein, DNA/RNA, ligand and covalent-bond inputs differ; why token and atom counts differ; what evidence MSAs and templates contribute; and what pLDDT, PAE, ipTM and ranking scores can establish. Differences between the older Guide and newer FAQ appear beside the relevant passages.

**Completion check:** explain how input, seed, sample, confidence and coordinate files relate in a downloaded result archive. Explain why high confidence cannot establish binding or efficacy.

## 02 · Run training and inference through OpenFold3 code

The [training and data lab](../openfold3-guide-en/) covers installation, pinned checkpoints, data preparation, initial training, resumption, fine-tuning and prediction. The [execution lesson](../model-walkthrough-en/) traces `forward`, loss, `detach`, `backward` and checkpoints.

| Question | Lesson |
|---|---|
| How do seeds, trunk passes, recycles, samples and diffusion steps relate? | [Loops and GPU execution](../runtime-en/) |
| Why can final-pass gradients train a shared update? How does this compare with Looped Transformers? | [Architecture sections 12 and 20–22](../architecture-en/) and [execution paths](../model-walkthrough-en/) |
| Where do BioIR, cuEq and Fold-CP operate? | [Runtime and parallelism](../runtime-en/) |
| Which training base should I choose, and what material remains unavailable? | [Four-level audit of 12 models and versions](../training-audit-en/) |
| Where are a function's inputs, returns and control flow? | [OF3 source explorer](../source/) and [official AF3 explorer](../af3-source/) |

The explorers index 5,176 function definitions across both repositories, with 111 dedicated explanations of core paths. Indexing does not mean every function has received an individual expert interpretation. Each entry shows whether an annotation is available. Both source explorers use Chinese navigation and annotations, and display the original code and identifiers in English.

**Completion check:** save the effective configuration, code SHA, checkpoint, inputs and outputs. Explain why earlier passes retain values but truncate gradients. Distinguish independent training noise samples, sequential inference updates and candidate structures.

## 03 · Answer practical questions with multi-model evaluation

Open the [evaluation workbench](../), choose two models evaluated on shared targets, and use the [evaluation lesson](../evaluation-en/) to check atom correspondence, metrics and cost. Begin with a tied pair, then examine targets solved by only one model. The experimental structure library includes protein–peptide, protein–small-molecule, cyclic-peptide, DNA and several antibody interfaces.

Fix the target denominator, checkpoint, MSA/template settings, sampling budget, selection policy and failure count. Oracle union coverage describes potential complementarity among candidates. It is not the accuracy of a deployable selector that lacks ground truth. Displayed experimental coordinates are not model predictions.

**Completion check:** export paired target-level CSV results and report both successful, A only, B only and neither. Explain incremental coverage and extra GPU cost without changing the denominator.

## Delivery and validation boundaries

This review checked source locations, mathematical and geometric controls, configuration, website interactions and links. The local package includes deployment instructions and Slurm workflows. No AF3-like GPU training, inference or cluster-throughput experiment was executed. Full pretraining reproduction requires separate validation of the data, mixture recipe, environment and reported evaluation results.

The Chinese [AF3 models deep dive overview](../deep-dive/) retains the six-part research outline. The complete bilingual lessons expand its mechanisms, code and evaluation. Return here through the workbench's course menu.
