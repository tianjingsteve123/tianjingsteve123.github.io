# Reading AlphaFold Server, paragraph by paragraph

Why does one job produce five structures? Why might two chains be poorly positioned relative to each other even when a local region is entirely blue? Why might uploading one kind of MSA also change what happens to the other? These questions concern sampling, evaluation and the evidence in the input. Start with your own question, then return to the order of the original Guide.

**New to Server?** Start at G201 for inputs, G223 for submission and G290 for archiving results. **Studying how the model works?** Go to G065 for the trunk and diffusion, G081 for tokens and G102 for how the seed enters the loop. **Assessing reliability?** Start with the fields at G305, then pay particular attention to G316, G344, G353 and G367.

## Check which version you are reading

On 2027-01-01, we revisited the public [Guide](https://alphafoldserver.com/guides) and [FAQ](https://alphafoldserver.com/faq) pages and retrieved their underlying texts. The dates in the resource filenames are [2025-02-05](https://www.gstatic.com/alphafoldserver/app/app/components/learning/content/20250205-59521836-60cb-4b16-9b31-1d8a993487cc.md) and [2026-08-19](https://www.gstatic.com/alphafoldserver/app/app/components/faq/content/20260819-44486c4b-066f-4dc2-a1bd-3a674df83d89.md), respectively. The Guide still contains some descriptions from 2024. The newer FAQ available on the day of retrieval is the better source for checking service features. Your current account and the formal terms govern actual access and usage limits.

Each G number identifies a line in the pinned Guide text. G093 corresponds to line 93, counting blank lines. Figures, videos and their explanations have separate identifiers. An index at the end distinguishes the different sources of evidence. The calculations, counterexamples and suggested reading order are teaching aids. We did not submit jobs to Server, test buttons while signed in, rerun the model or recreate the original videos.

| Question | Earlier Guide | Newer official guidance and its implications |
|---|---|---|
| G192 Daily quota | 20 jobs per day | FAQ line 54 lists 30 per day. Separate limits apply to drafts, with 100 per file and 500 in the history. |
| G103, G190, G205 Additional ligands | Select from the service menu. | FAQ lines 65–83 and 195 allow valid CCD ligand codes. The service uses a particular dictionary version. Lists still govern ions and modifications. |
| G193 Custom inputs | Users cannot yet change MSAs or templates. | FAQ lines 86–103 and 292–318 support custom A3M files and protein templates. Uploading either kind of MSA can leave the other absent. |
| G274 Reproducibility with the same seed | Results are identical or very similar. | FAQ lines 175 and 320–328 discuss differences in compilation and search. Keep the actual search files for review. |
| G316 PAE key | `pae` | FAQ line 143 uses `full_pae`. Inspect the file and confirm the matrix dimensions and token order before plotting. |

## Three distinctions that often cause confusion

### What do search, recycling and sampling reuse?

Follow one forward pass through the [official local AF3 implementation](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/model.py#L285-L342). The model first builds target features from the input. The initial single and pair states for recycling are zero. Each pass splits a subkey from the random stream and feeds the previous representations into the trunk along with the input. Several diffusion samples share the final trunk representations. The confidence head then reads each candidate's atom positions and the trunk representations. Changing the seed can affect any stochastic stage, so its effect may extend well beyond the final noise tensor.

| Level | What happens in one job | How to count it |
|---|---|---|
| Homology search | Build the pool of sequence alignments and template material. | Each trunk pass can resample alignment rows without repeating the database search. |
| Trunk pass | Update the representations using the existing input and the previous single and pair states. | The [local default of 10 extra recycles](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/model.py#L232-L240) gives 11 passes. Five samples share that work. Multiplying the pass count by five to get 55 would overcount it. |
| Diffusion sample | Start from independent noise under the same trunk conditions. | The [local configuration of 200 steps for each of five samples](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/diffusion_head.py#L116-L128) gives 1,000 sample steps in all. Batching means these need not require 1,000 serial calls. |
| Ranking and archiving | Rank candidates by score and retain the separate identities of the job and seed. | Record rank, generation order and random seed separately. Rank 0 does not imply seed 0. |

The figures 11 and 200 describe the pinned local code. We have no independent confirmation of those settings from hosted service logs. Compare 5 seeds with 5 samples each against 1 seed with 25 samples. Both produce 25 candidates. At the same default recycling depth, the first requires 55 logical trunk passes and the second requires 11. With the same step count, both total 5,000 sample steps. Equal numbers of candidates can require different amounts of computation and explore different sets of conditioning features.

### Why might uploading an MSA reduce the available evidence?

According to [FAQ](https://alphafoldserver.com/faq) lines 86–103 and 270–288, the automatic unpaired protein alignment merges and deduplicates results from UniRef90, MGnify and Small BFD. The paired alignment comes from UniProt and supplies clues about coevolution by pairing sequences across chains. Two chains with many homologs each can still have few useful pairs. The first record must match the query sequence. Automatic pairing depends on recognizable sequence headers. Manual row pairing requires preserving row correspondences across files and accounting for deduplication.

Suppose A and B are protein chains. Uploading an unpaired A3M for A stops the automatic MSA search for A. Its paired alignment may be empty, and B may lose a pairing partner. Uploading only a paired alignment leaves A's unpaired alignment empty. Before explaining a difference from the defaults, inspect both types of A3M in the download, the query rows, sequence counts and actual pairings. The FAQ recommends making sure the unpaired alignment is present when supplying custom inputs. If both templates and MSAs change, the templates alone cannot account for the difference with any certainty.

The default cutoff date for protein template search is 2021-09-30. For each chain, you can change the date, disable the search or upload custom templates. FAQ lines 283–318 allow up to four templates per protein chain, each a single-chain mmCIF file. The web mapping file specifies the filename with `name` and gives a zero-based correspondence through two equal-length arrays, `queryIndices` and `templateIndices`. If the first 3 residues of the template lack coordinates, residue 4 in the full sequence still has index 3. Being the first visible residue does not make it index 0. The download may omit template files when the search finds no hits.

Server and the local implementation can retrieve different MSAs even with identical model weights. [FAQ](https://alphafoldserver.com/faq) lines 320–328 explain how the search-space correction differs between sharded Jackhmmer searches and a search of the entire database. In some cases, the domain-level significance filter is about 100 times more permissive. That factor describes a filtering criterion. It cannot be converted into a 100-fold gain in alignment depth or accuracy. The [official discussion of the discrepancy](https://github.com/google-deepmind/alphafold3/issues/492) gives a specific example.

### How do you avoid reading a PAE plot backward?

In this teaching example, chain A has two tokens and chain B has one. The first dimension of the table identifies the local frame used for alignment. The second identifies the position being scored. The numbers are hypothetical predicted errors in Å.

| Alignment frame ↓ / scored position → | A₁ | A₂ | B₁ |
|---|---:|---:|---:|
| A₁ | 0.6 | 1.2 | 4.0 |
| A₂ | 1.5 | 0.7 | 6.0 |
| B₁ | 11.0 | 10.0 | 0.9 |

Align on A₁ and score B₁ to read 4.0. Align on B₁ and score A₁ to read 11.0. On the **web plot axes** described in FAQ line 264, the first value is at A₁ on the horizontal axis and B₁ on the vertical axis. Using the **JSON array indices**, read `pae[0][2]`. If your plotting library places the first dimension on the vertical axis by default, transpose the matrix or adjust the axis labels to reproduce the web orientation. Check one asymmetric entry before interpreting a whole block.

## Follow the original Guide one paragraph at a time

The Guide link at the end of each entry opens the relevant section on the official site. Use its G number to locate the exact line in the pinned text. Numbers after FAQ refer to lines in the newer FAQ text.

## G002 · Work back from a prediction file to the evidence you need

Assessing how well a chain folds takes different evidence from assessing whether it sits in the right place relative to another chain. Write down what you want to judge first. When you reach the confidence estimates, you will know which row or plot to look for. [Guide G002](https://alphafoldserver.com/guides)

### G004 · Which molecular system does one job describe?

AlphaFold 3 (AF3) takes a system of specified composition. Adding nucleic acids, ions or small molecules gives the model a chance to adjust all the components' positions together. Acceptance of a ligand establishes that the service can process that input. It cannot establish the ligand's presence in your sample. The web service also imposes noncommercial use restrictions. [Guide G004](https://alphafoldserver.com/guides) · [FAQ lines 199–202](https://alphafoldserver.com/faq)

### G006 · Why start with confidence estimates in AF2?

In AF2, two domains can each fold well while a flexible region connecting them leaves their relative orientation uncertain. AF3 extends the same problem to relationships between chains and between different molecule types. For a first look at these measures, try the [EMBL-EBI introductory course](https://www.ebi.ac.uk/training/online/courses/alphafold/). [Guide G006](https://alphafoldserver.com/guides)

### G008 · What should you be able to produce after reading?

Connect the question, inputs, prediction and conditions for validation in a one-page record. Include at least the job name, system composition, candidate ID and metrics that support or weaken your conclusion. Another reader should be able to review why you chose that candidate without relying on a screenshot. [Guide G008](https://alphafoldserver.com/guides)

### G010 · Which conclusion could you test?

Coordinates let you examine how two chains might be arranged. Estimating the fraction bound in solution also requires information about concentrations, the environment and equilibrium. Recasting the latter question in terms of observable relative positions helps separate what the prediction establishes from what still needs experimental work. [Guide G010](https://alphafoldserver.com/guides)

### G011 · Give AF2 and AF3 comparable tasks

Past AF2 results can serve as a baseline for studying a known protein fold. If a question depends on DNA or a small molecule, removing it before comparing global scores changes the question. Start with the objects both models can represent, then explain what changes when you supply additional inputs. [Guide G011](https://alphafoldserver.com/guides)

### G012 · What records support a hosted prediction?

The input preview, actual random seed, results archive and terms of use all affect whether someone else can review or reuse the result. A saved draft establishes only that you filled in a request. Corresponding coordinates and confidence estimates become available only after you submit the job and it finishes. [Guide G012](https://alphafoldserver.com/guides) · [FAQ lines 163–175](https://alphafoldserver.com/faq)

### G013 · Make the conclusion testable

Instead of writing “the model is good,” try “positions within each chain are fairly stable, while the candidates disagree about the relative arrangement of two domains.” Check local confidence for the first claim and cross-domain errors and alternative candidates for the second. Without an experimental reference, retain wording such as “the model estimates.” [Guide G013](https://alphafoldserver.com/guides)

## G016 · Chapter One. From protein folding to multicomponent structures

First examine what the model can describe. Then follow those objects into the network. Understanding how tokens map to atoms will help you interpret the dimensions of each output. [Guide G016](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G018 · Define the scope of the task

Before comparing AF2 and AF3, settle on one structural question that the comparison can answer. Changing the inputs, evaluation target and candidate budget together makes it impossible to isolate the contribution of the architecture. [Guide G018](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G020 · Distinguish the method, the data and the service

AF3 is a prediction method. AlphaFold Server provides hosted access, while AlphaFold Database offers precomputed entries. Downloading an existing entry will not trigger a fresh prediction with extra components you specify. For a custom system, use an interface that can describe the whole system. [Guide G020](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ lines 218–222](https://alphafoldserver.com/faq)

### G022 · Follow the data through the architecture

Separate the chemical composition the user specifies from evidence retrieved from databases, internal network representations and final coordinates. For instance, an alignment of homologous sequences can change the prediction without introducing extra protein chains into the coordinate file. [Guide G022](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G024 · How one model represents different types of chemistry

Chain types, atomic identities and bonds specify which components are present and how they connect. Learned representations describe how they constrain one another. Phosphorylating a protein and placing a free phosphate ion nearby give different connectivity. Similar local atomic composition does not make the two inputs interchangeable. [Guide G024](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

## G026 · Composition is part of the question

A structural question needs at least a list of components, their copy numbers and their chemical states. The next entries examine what happens when you leave out a component, add one or change the criteria for evaluation. [Guide G026](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G028 · How much function can a single chain explain?

In a photosynthetic complex, the protein backbone may suggest where pigments could fit. The arrangement of the pigments themselves and the geometry of a metal relative to surrounding groups remain open questions. Glycosylation also changes how much space a region occupies. The protein fold alone can answer only part of the question. [Guide G028](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G030 · What makes a complex complete?

To discuss a pocket formed across two chains, include both chains in the system. Omitting one makes occupied space look empty. Even a complete list of components cannot make a single structure reveal population fractions or rates of change in the cellular environment. [Guide G030](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G032 · Which lessons from AF2 carry over?

Protein folding and the placement of multiple components both depend on many pairwise geometric constraints. The relationships of A to B and B to C limit the possible positions of A relative to C. This kind of reasoning transfers across tasks. Small molecules lack the evolutionary alignments available for protein sequences, so atomic and chemical information also matters. [Guide G032](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G034 · Comparing specialized and general-purpose models

[Metal3D](https://doi.org/10.1038/s41467-023-37870-6) focuses on metal positions. [RoseTTAFold All-Atom](https://doi.org/10.1126/science.adl2528) covers a wider range. If one method receives the experimental receptor structure while another must predict the receptor as well, differences in inputs contribute to the scores. Check the task and held-out set first, then examine [tests of chemical validity](https://doi.org/10.1039/D3SC04185A). [Guide G034](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G036 · What does coverage of PDB molecule types mean?

The work from Google DeepMind and Isomorphic Labs brings several molecule types into one framework. Coverage of a type does not extend to every atom of every entry. For example, you cannot expect Server to recover a bridging water seen in a crystal structure. Whether you can specify a particular modification also depends on service support. [Guide G036](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ lines 193–195](https://alphafoldserver.com/faq)

### G038 · A single molecule can be a question in its own right

You can predict a single protein chain or a single RNA strand on its own. Double-stranded DNA requires both strands, even when you refer to it as one piece of DNA. With a binding partner missing, the prediction concerns the conformation under the supplied conditions. It cannot stand in directly for the state within the complex. [Guide G038](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G040 · Date a performance claim and name the comparison methods

The Guide summarizes [comparisons made when AF3 was published](https://doi.org/10.1038/s41586-024-07487-w). Fully automated RNA prediction and prediction with human intervention operate under different competition conditions. When choosing a model today, check the data cutoff, leakage through homologs, sampling budget and how failures enter the denominator. An earlier ranking cannot carry across tasks unchanged. [Guide G040](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G043 · Figure 1. Start with the vertical axis

Find the task and vertical axis in the official figure before matching the colors to the methods. One panel may show the fraction reaching a threshold while another shows the mean of a continuous score. Subtracting the two bar heights would be meaningless. Compare methods within one task and metric at a time. [Guide G043](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G045 · Check ligand pose and chemical validity separately

Read the PoseBusters v1 findings alongside the evaluation protocol used at the time. A ligand with a small positional error can still have incorrect chirality. Recovering a covalent modification cannot guarantee valid geometry for an organic ligand. Look up how the [original paper](https://doi.org/10.1038/s41586-024-07487-w) defines success for each subtask. [Guide G045](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G049 · Identify the reference frame in the 7R6R overlay

First identify which layer shows the experimental structure, then determine what the display holds fixed. A rotating camera changes the viewpoint. An animated overlay cannot tell you how the molecule actually moves in solution. Compare with [PDB 7R6R](https://www.rcsb.org/structure/7R6R). [Guide G049](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G051 · Which agreement in 7R6R is most persuasive?

The Guide uses a blue protein, pink DNA and a gray experimental structure to show overall agreement. If the axis and helical phase of the DNA also agree after aligning the protein, that is stronger evidence for relative placement. Fitting the protein and DNA independently would remove the cross-chain error you want to measure. [Guide G051](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G053 · Examine the interfaces in 7PNM separately

The illustration of [PDB 7PNM](https://www.rcsb.org/structure/7PNM) shows the components in stages. Identify the antibody, carbohydrate and protein, then check the experimental reference for each. The order of the shots serves the explanation. It cannot establish the sequence of binding events. [Guide G053](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G055 · Keep local conclusions about 7PNM separate

The caption uses the OC43 protein as an example. The antibody can align well with the main structure while the local orientation of a carbohydrate still has substantial error. Describe the visible evidence for each interface separately. A single example cannot support extrapolation across viruses or establish therapeutic efficacy. [Guide G055](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G057 · Look closely at the small components of 7BBV

In the overlay of [PDB 7BBV](https://www.rcsb.org/structure/7BBV), the protein occupies most of the visible area. Zoom in on the ions and carbohydrates before judging their relative placement. Agreement in the global outline can hide deviations involving only a few atoms. [Guide G057](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G059 · What is missing between an enzyme structure and its function?

The caption uses a fungal enzyme, ions and carbohydrates to illustrate multicomponent prediction. Static coordinates can suggest an explanation that you can test geometrically. They do not give reaction rates, cellular conditions or agronomic performance. Treat any proposed application inferred from the structure as a hypothesis awaiting validation. [Guide G059](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

## G061 · The trunk infers relationships before diffusion generates coordinates

Track three quantities for one input. Each token has a representation of its own. Each token pair has a representation of their relationship. The final atom array gives positions in three dimensions. The three quantities have different shapes. Computing the first two does not yet yield a set of coordinates. [Guide G061](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G063 · An intuition shared by both generations of models

Some positions vary together across homologous sequences. This can reflect constraints imposed by folding or the effects of common ancestry. The network learns to interpret these correlations alongside other evidence. A strong correlation between two sites alone cannot prove direct atomic contact. [Guide G063](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G065 · From an MSA to a pair representation

In a multiple sequence alignment (MSA), rows correspond to related sequences and columns to query positions. With T tokens, the single representation has T rows. The pair representation has T × T positions, each with many channels. Both feed subsequent modules. The internal pair tensor and the square PAE output represent different quantities. [Guide G065](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G067 · What can sharing parameters across molecule types achieve?

Related questions about three-dimensional proximity arise around proteins, nucleic acids and small molecules. Shared modules can learn constraints from several kinds of training structures, though examples of rare functional groups may remain scarce. A claim of improved data efficiency requires learning curves under matched budgets. Final scores alone cannot establish it. [Guide G067](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G069 · Which path should you follow through Figure 2?

Follow the arrows from the input to the trunk. Find the loop back into the trunk, then the branches leading to diffusion and confidence estimation. The loop reuses representations, and multiple branches can consume the same result. Counting the boxes in the figure will not tell you how many forward calls occur. [Guide G069](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G071 · The colors in Figure 2 identify data types

The legend marks inputs in yellow, internal activations in blue and outputs in green. Spheres indicate coordinates. A relationship tensor drawn as a square does not reveal spatial directions directly. To answer how many Å separate two positions, consult coordinates or make clear that you are reading a predicted distance distribution. [Guide G071](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G073 · What evidence remains useful with less reliance on the MSA?

AF3 first uses a lighter MSA module to update pair information. The Pairformer then processes the single and pair representations. When cross-chain coevolution is weak, other clues can play a larger role. A protein chain can still benefit from a deep alignment of its own. Turning off the MSA changes several features at once, so one result cannot establish that the MSA has no value. [Guide G073](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G075 · What changes when the model generates atomic coordinates directly?

AF2 also outputs atomic coordinates, building them through intermediate residue-level rigid frames and torsion angles. AF3 works directly with atom positions, making it easier to represent small molecules that do not follow an amino acid backbone. That flexibility calls for extra checks, especially of local bond geometry and chirality. [Guide G075](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G077 · Why can the same input yield several structures?

Diffusion denoising learns which structures are plausible under the given conditions. Different random starting points can lead to different arrangements. Training data favor states that can be resolved in PDB structures. Even if one conformation appears in four of five predictions, that does not imply an 80% population in solution. [Guide G077](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G078 · Add noise during training and remove it gradually at inference

A simplified teaching equation is xσ = x₀ + σε, where ε is random noise and σ controls the scale of the perturbation. Clean coordinates provide a reference for each training example. The model learns to estimate them from inputs at different values of σ. Inference starts from noise and updates the coordinates repeatedly. One supervised training example need not backpropagate through an entire unrolled sampling trajectory. [Guide G078](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G079 · The sequence provides a condition and the coordinates provide supervision

The model also receives atom identities, connectivity, trunk representations and the noise level. The sequence specifies what the model is given. During training, clean coordinates show which way to correct the estimate. Calling both of them labels can suggest that a sequence alone defines coordinate error, or that prediction requires a known structure in advance. [Guide G079](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G081 · Why give only some atoms their own tokens?

Doubling the length of a representation quadruples the number of pair positions. Suppose each protein residue has an average of eight atoms to model. Assigning a separate token to every atom would increase the number of pair positions roughly 64-fold. Mixed resolution keeps most of the computation on a shorter sequence while local modules still receive atomic information. [Guide G081](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G083 · Standard amino acids take one position per residue

An unmodified protein chain of 76 standard residues has 76 tokens. Residues with long and short side chains each get one token despite having different atom counts. PAE can therefore have 76 rows while per-atom pLDDT usually has far more than 76 entries. [Guide G083](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ lines 41–48](https://alphafoldserver.com/faq)

### G085 · Count standard nucleotides by their positions

A standard double-stranded DNA segment of 12 base pairs contains two strands of 12 nucleotides each, for 24 tokens in all. A pair describes complementarity. Each of the two sequence positions retains its own token. Recalculate the count under the appropriate rules after modification. [Guide G085](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ lines 41–48](https://alphafoldserver.com/faq)

### G087 · One ligand can occupy many rows

If the input representation contains 20 modeled ligand atoms, the PAE matrix reserves 20 token positions for that ligand. Check the atom sets and order before comparing two models. Collapsing every ligand into one cell by default would lose that correspondence. [Guide G087](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ lines 41–48](https://alphafoldserver.com/faq)

### G089 · Count ions independently of charge

One monatomic divalent ion occupies one token. Two such ions occupy two tokens. Valence describes chemical identity and does not double the count. An isolated ion has difficulty defining a three-dimensional orientation by itself, so some scores that require a local reference frame may be missing. [Guide G089](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ lines 41–48](https://alphafoldserver.com/faq)

### G091 · A modification replaces the entire site, with glycans counted separately

If an ordinary modification replaces one standard position with k atom tokens, the net increase is k−1. The FAQ explicitly treats glycosylation as an exception. The original attachment residue keeps its one token and the atoms of the glycan add their own. Counting only the newly added group would underestimate the length for a typical modification. [Guide G091](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ lines 47–48](https://alphafoldserver.com/faq)

### G093 · Break a 120-token example into matrix blocks

A protein with 100 standard residues plus a ligand with 20 atoms gives 120 tokens. The 14,400 PAE entries comprise 10,000 within the protein, 400 within the ligand and two cross-component blocks of 2,000 each. The two blocks reverse which component supplies the alignment frame and which one is scored. You cannot simply substitute one for the other. [Guide G093](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G095 · What can the paper and the released code each establish?

The [paper and supplementary material](https://doi.org/10.1038/s41586-024-07487-w) explain the training scheme. The [public inference code](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/model.py#L288-L340) lets you check the recycle count and output order. The published inference loop cannot establish the live configuration of the hosted service or take the place of a training computation graph for backpropagation. [Guide G095](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

## G098 · Record input identities and the level of each output

A reliable record includes at least the system and chemical identities, MSA and template sources, actual seed, every candidate and its metrics. With only the top-ranked coordinates, it is hard to tell later whether a discrepancy came from the input, randomness or ranking. [Guide G098](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G100 · What do SMILES, CCD codes and sequences specify?

A sequence gives the order of units in a polymer. SMILES describes a molecular graph. A CCD code refers to a particular entry in the [Chemical Component Dictionary](https://www.wwpdb.org/data/ccd). The ligand representations available in [local AF3](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/docs/input.md) differ from those in the Server form. Even if a paper reports SMILES support, check the interface you intend to use. [Guide G100](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ lines 65–83](https://alphafoldserver.com/faq)

### G101 · MSAs and templates provide different prior information

Proteins and RNA can use sequence alignments. A protein template also supplies a known structure and a mapping to the query sequence. Changing the template can favor another conformation, but homology signals also affect the prediction. To interpret a difference, first keep the seed and MSA fixed and examine the template condition on its own. [Guide G101](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ lines 86–103](https://alphafoldserver.com/faq)

### G102 · How a seed changes the inference trajectory

A seed initializes a pseudorandom stream. The [trunk in the released AF3 code](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/model.py#L288-L325) splits off a subkey on each pass, and the [MSA module](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/evoformer.py#L217-L222) shuffles and selects from existing rows. Changing the seed can affect both the evidence seen by the trunk and the diffusion noise. With a shallow alignment, the selected set of rows may stay exactly the same. [Guide G102](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ lines 157–161](https://alphafoldserver.com/faq)

### G103 · Updating an earlier release announcement

The Guide describes the release planned for late 2024. The [official repository](https://github.com/google-deepmind/alphafold3) now provides an inference implementation, with a separate application for parameters. The FAQ also expands the range of valid CCD ligand inputs. Access and usage conditions still differ for the hosted web interface, inference code and weights. [Guide G103](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ lines 193–195, 214–216](https://alphafoldserver.com/faq)

### G104 · How one trunk representation can yield five candidates

Once the trunk has finished in the public implementation, the [sampler](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/diffusion_head.py#L359-L380) assigns random initial states and subkeys to individual samples. Five samples share structural conditions while retaining their own atom positions and confidence estimates. Downloading five mmCIF files does not imply that the trunk ran independently with five seeds. [Guide G104](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ lines 117–123](https://alphafoldserver.com/faq)

### G105 · Identify what each metric describes

A scalar may describe a whole complex. A matrix might index chains or tokens. A vector may index atoms. Even if two files each have 120 entries, check the meaning of the fields before subtracting entries one by one. Matching lengths alone cannot establish a correspondence. [Guide G105](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ lines 125–147](https://alphafoldserver.com/faq)

### G106 · How reliable is the local structure?

pLDDT estimates the reliability of an atom's local geometry relative to surrounding polymers. Even two internally reliable domains may have different relative orientations across candidates. For an interdomain question, inspect the cross-domain PAE blocks next. [Guide G106](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ line 109](https://alphafoldserver.com/faq)

### G107 · How reliable is relative placement?

PAE estimates how far one position could deviate after alignment using the local frame of another position. A flexible linker may allow a small swing of a distant domain. Predicted errors at its far end can reach several Å even when the domain itself has a stable fold. [Guide G107](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ line 110](https://alphafoldserver.com/faq)

### G108 · How reliable is the overall shape?

pTM summarizes the model's assessment of the overall fold. Many high-confidence positions on a long chain can support a good global score while the placement of a smaller component remains uncertain. If a short chain matters to your question, examine the global score alongside error blocks involving that chain. [Guide G108](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ line 111](https://alphafoldserver.com/faq)

### G109 · How reliable is placement across chains?

ipTM summarizes cross-chain relationships. A three-chain complex has three unordered pairs of chains, which may differ greatly in reliability. The global ipTM does not tell you which pair drove a good score, and it cannot be converted into a binding constant. [Guide G109](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ line 111](https://alphafoldserver.com/faq)

### G110 · Narrow a global assessment to one chain pair

To compare how chain A itself folds, look at `chain_ptm`. For the relative placement of A and C, consult the corresponding off-diagonal entry of `chain_pair_iptm`. The diagonal has a different definition. The largest diagonal value cannot identify the best interface. [Guide G110](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ lines 136–139](https://alphafoldserver.com/faq)

## G112 · Check fairness before interpreting independent validation

For each study, identify the evaluation target, reference, sampling budget and success criterion. A specialized tool may receive extra prior information. The evaluator may also use the ground truth to choose a candidate. Either choice changes what it means for one model to perform better. [Guide G112](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G114 · Reading early preprints in context

This passage reflects the evidence available in July 2024. AF3 had only recently appeared, and there were few external studies. Later evaluations such as [FoldBench](https://doi.org/10.1038/s41467-025-67127-3) can supplement the early evidence. Label the dataset, model version and publication stage of each study so experiments from different years do not appear to be one competition. [Guide G114](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G115 · Check metal coordination even if the position agrees

An [early study by Dürr and Rothlisberger](https://doi.org/10.1101/2024.05.28.596236) examined structure prediction for metals and proteins. A small error in the metal center can coexist with incorrect choices of coordinating atoms. Check the coordination number, distances and elemental identities separately. A structural score cannot directly determine oxidation state or metal occupancy. [Guide G115](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G116 · When one method gets 1,000 candidates and another gets 5

An [early study by Wu and colleagues](https://doi.org/10.1101/2024.05.21.595215) compared methods on specific TCR complexes. The Guide lists budgets of 25 or 200 candidates for AF2.3, 1,000 for TCRmodel2 and 5 from 1 seed for AF3. More candidates give a method more chances to encounter a good solution. Whether the ranking can identify it is a separate question. Report the first choice under a fixed budget separately from the best candidate identified in hindsight. [Guide G116](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G117 · A correct position can have the wrong explanation

A [counterfactual study by Masters and colleagues](https://doi.org/10.1101/2024.06.03.597219) found that a model may retain a familiar ligand position after the local chemical evidence changes. This suggests a possible conflict between prior expectations about the overall fold and local evidence. Resemblance to a historical structure alone cannot show that the model has learned interaction energies. [Guide G117](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G118 · Can structural information help estimate free energy?

The [SKEMPI analysis by Lu and colleagues](https://doi.org/10.1101/2024.05.25.595871) tested how structural information helped with a separate prediction task. Useful auxiliary features do not establish that AF3 directly outputs binding free energy. For a study of ΔΔG, report experimental labels, units, test splits and errors separately. [Guide G118](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

## G120 · Which failures can an attractive structure hide?

The next entries distinguish four problems. A model may choose the wrong conformation, fill a poorly constrained region with regular structure, reverse stereochemistry or place two chains in the same space. Each problem requires its own evidence. A single ranking score cannot rule them all out. [Guide G120](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G122 · More molecule types make confidence calibration harder

Common protein fragments and rare modifications have different amounts of support in the training data. If both receive a score of 85, check the actual errors in that score range on each group's validation set. A rule of thumb for the protein backbone may transfer poorly to an unusual system. [Guide G122](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ lines 183–185](https://alphafoldserver.com/faq)

### G124 · Why repeated predictions do not form a dynamics trajectory

Each candidate is a set of static coordinates. There is no defined physical time interval between sample 0 and sample 1. The order of diffusion steps also has no kinetic interpretation. Changing the seed or MSA may increase structural diversity. Candidate frequencies cannot establish equilibrium populations, free energy differences or transition rates. [Guide G124](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G126 · The same conformation with and without a ligand

The Guide cites the paper's example of an E3 ubiquitin ligase. Suppose experimental structures show an open or closed state depending on the ligand, but the model returns the closed state in both runs. The key failure is the lack of response to a change in conditions. Looking only at one prediction's overall match to a closed reference would miss the problem. This example cannot characterize every E3. [Guide G126](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G128 · When can more seeds help?

An orphan protein lacks close homologs. Repeating the run cannot create new homology evidence. Some antibody benchmarks, however, have found that the first-ranked result can still improve as the number of seeds grows large. Ask separately whether sampling covers a good solution, whether ranking recognizes it and whether the gain justifies the cost. The paper's 1,000 seeds describe the scale of that study. They cannot establish a general recommendation. [Guide G128](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ line 185](https://alphafoldserver.com/faq)

### G130 · A well-formed helix can still be uncertain

AF3 sometimes draws a regular-looking helix in a disordered region. If its pLDDT is well below 50 and candidates disagree substantially in orientation or secondary structure, mark the region as uncertain. Low confidence may also reflect insufficient information. Color alone cannot establish an experimental annotation of disorder. [Guide G130](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ lines 181–189](https://alphafoldserver.com/faq)

### G132 · What is the denominator behind 4.4%?

The 4.4% in the Guide is the chirality violation rate in the PoseBusters evaluation at the time. A mirror image can preserve many pairwise distances while reversing the orientation of a stereocenter. Check stereochemistry even if atomic distances agree. The reported proportion cannot serve as an individual risk estimate for an arbitrary new ligand. [Guide G132](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ line 191](https://alphafoldserver.com/faq)

### G134 · Interpreting clashes in large systems

The older Guide describes severe overlap in very large complexes as uncommon. The newer FAQ points to a concentration of cases in certain protein–nucleic acid systems with more than 100 nucleotides and over 2,000 residues in total. One statement concerns overall frequency, the other the distribution of cases. Their denominators and counting units also differ. Check whether each chain occupies its own space. [Guide G134](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ line 187](https://alphafoldserver.com/faq)

## G136 · Choosing between AF2 and AF3

First exclude methods that cannot express the input, fall outside the permitted use or require resources you lack. Compare the reliability and cost of the remaining options on the same task. This order helps prevent inadvertently changing the research question to accommodate a model. [Guide G136](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G138 · Translate overall performance into a task-specific comparison

For a protein-only system, an existing AF2 baseline can help explain what changes when you switch models. For systems with nucleic acids or ligands, AF3 can represent more components directly. An overall advantage described in the Guide cannot guarantee greater accuracy for every sequence. [Guide G138](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ lines 177–185](https://alphafoldserver.com/faq)

### G140 · Which terms apply to which resource?

Apache 2.0 covers code in the [AF2 repository](https://github.com/google-deepmind/alphafold). Check the terms for its parameters and data separately. The [AF3 repository](https://github.com/google-deepmind/alphafold3) sets out its own code and parameter conditions. For Server, also check the [service terms](https://alphafoldserver.com/terms) and [output terms](https://alphafoldserver.com/output-terms). No single document covers all of these resources. [Guide G140](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ lines 197–202](https://alphafoldserver.com/faq)

### G142 · Can you reuse the output downstream?

The FAQ limits Server outputs to noncommercial use and describes restrictions on integration with docking or screening tools and on training biomolecular structure prediction technologies. Converting coordinates from CIF to PDB leaves their provenance unchanged. Check the latest written terms for the intended use and the way you obtained the files before passing them downstream. [Guide G142](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ lines 197–202](https://alphafoldserver.com/faq)

### G144 · Why an established local workflow may still be valuable

A large protein study may depend on existing databases, job queues, retry behavior and standard output formats. A local workflow allows you to record versions and costs for these stages. A hosted service manages concurrency and quotas itself. The browser's response time cannot be treated as GPU time. [Guide G144](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G146 · Adding a nonpolymer changes the hypothesis

If an experimental sample is known to contain an ion that stabilizes the structure, omitting it changes the input environment. A confidence change after adding the ion shows the model's sensitivity to that condition. Selecting the highest score from many arbitrary additions cannot establish that the sample must contain the winning component. [Guide G146](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G148 · What to record about maintenance commitments

The Guide records the publisher's position at the time on continued support for AF2. To reproduce an earlier study, still pin the code commit, parameter version, database dates and runtime configuration. Even if a project continues under the same name, its defaults and dependency versions can change. [Guide G148](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

## G150 · Chapter Two. Make the web request express the question accurately

The next steps follow a public example of a single chain with 76 residues. First confirm that you have one chain, one copy and the default search settings. Then look for places where you can change the conditions. The numbers illustrate the form and how to archive results. No job was submitted to an external service for this lesson. [Guide G150](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G152 · Distinguish three decisions

Can the form describe your system? Are you allowed to upload these data? Can you use the result as intended? These questions require separate judgments. Passing input validation answers only the first. [Guide G152](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G154 · Which steps does the service handle?

The browser collects the entities, modifications and sampling settings. The service organizes search, inference and ranking. You still need to confirm the system's biological identity and assess the evidence you receive. A job marked complete tells you only that processing reached the output stage. [Guide G154](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G156 · What to check from preview to download

Check components in the preview, job status in the history and the actual inputs and result identifiers in the download. Each location establishes something different. The final three-dimensional image alone cannot confirm whether a particular template was used. [Guide G156](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G158 · What work does the web interface save?

[AlphaFold Server](https://alphafoldserver.com/) maintains the computing environment, weights and databases. Viewing results in the browser does not mean that the model is installed on your computer. When recording performance, distinguish the time you spent waiting from the time a device spent computing. [Guide G158](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G159 · When to check service limits

Even if the AF3 architecture can represent a chemical entity, the web dictionary, form rules or data use conditions may restrict a request. Record rejection by the current interface as an input limitation. Counting it as a failed prediction would misrepresent model performance. [Guide G159](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 193–202](https://alphafoldserver.com/faq)

### G160 · Advanced features make requests easier to review

Saving a job description as JSON lets you compare two requests field by field to see whether only the seed differs. If both use automatic search, still check the actual A3M files and templates returned. Identical form text may leave part of the input evidence unspecified. [Guide G160](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 163–175, 270–288](https://alphafoldserver.com/faq)

## G162 · Read a complex from its list of entities

An entity describes a component's identity and sequence. Its copy count specifies how many times it occurs. One protein entity with two copies can produce two physical chains, which is why chain identifiers and entity identifiers serve different purposes. [Guide G162](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G164 · How joint modeling changes the question

Putting a protein and a nucleic acid in one job asks the model to infer their relative placement. Two separate monomer predictions allow you to examine their individual folds. The origins of their independent coordinate systems have no shared physical significance. [Guide G164](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G166 · Figure 3. Count entities, then check their types

In the input illustration, read across the columns for type, contents and quantity. Even with the correct category, an incorrect copy count asks the model to generate a structure for a different system. The token total in the preview can help identify a sequence pasted twice. [Guide G166](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G168 · Figure 3. Protein, DNA and two types of ions

The calcium and sodium in the caption have separate chemical identities. List both DNA strands and the number of copies of each ion separately. Replacing two monovalent ions with one divalent ion changes the chemical system and atom count even if the total charge stays the same. [Guide G168](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G170 · Signing in and the limits of free computation

The web service uses a Google account to manage jobs and quotas. Even free use sends the request to an external service. Public examples are suitable for teaching. Before using unpublished sequences, check your institution's authorization and the current privacy conditions. [Guide G170](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 218–222](https://alphafoldserver.com/faq)

### G171 · Determine eligibility from the purpose of the project

The Guide lists personal, university, research institution and other noncommercial contexts. Also consider who commissioned the work and what will happen to the output. A university account does not automatically authorize commercially commissioned research. Consult the [current service terms](https://alphafoldserver.com/terms). [Guide G171](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 197–202](https://alphafoldserver.com/faq)

### G172 · Choose the input method that fits the component

First distinguish polymers, separate chemical entities and modifications attached to a polymer. They require a sequence, a chemical identity or an attachment site, respectively. Entering an attached modification as a free molecule loses its connectivity. [Guide G172](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 2–37](https://alphafoldserver.com/faq)

### G173 · Define the extent of the protein construct

The chain sequence determines which residues the model receives. A full-length precursor in a public record can differ in length from a mature fragment in an experimental structure. Save the correspondence between their numbering schemes before comparing them so that construct differences do not count as structural errors. [Guide G173](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ line 58](https://alphafoldserver.com/faq)

### G174 · One DNA record corresponds to one strand

A double helix usually requires two DNA entities with the correct orientations. Writing “double-stranded” in the name will not supply the complementary strand. Only the entities listed in the preview participate in the request. [Guide G174](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ line 59](https://alphafoldserver.com/faq)

### G175 · RNA and DNA differ by more than one letter

Ribose in RNA and deoxyribose in DNA have different atomic compositions. You cannot determine the molecule type of a short fragment containing only A, C and G from those letters alone. Check the type even if the form accepts the input. [Guide G175](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ line 60](https://alphafoldserver.com/faq)

### G176 · Check the ligand against its dictionary entry

The standard menu includes compounds such as ATP. The newer FAQ also permits direct entry of a valid ligand CCD code from the supported dictionary. Check the chemical structure and stereochemical identity in the dictionary record. Similar common names can refer to different components. [Guide G176](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 34, 65–83, 195](https://alphafoldserver.com/faq)

### G177 · What does the ion field specify?

For example, `MG` and `ZN` are different components in the dictionary, and Cl⁻ denotes chloride. The count gives the number of copies. The supported entry determines chemical identity. Changing the count cannot specify another oxidation state. [Guide G177](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 10, 195](https://alphafoldserver.com/faq)

### G178 · A post-translational modification needs a specific residue

Saying that a protein is phosphorylated leaves the position and chain unspecified. If the experimental sequence lacks an initial segment, the absolute numbering in the literature may differ from positions in your input sequence. Map the positions first, then check that the residue at the site can carry the modification. [Guide G178](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 11–23](https://alphafoldserver.com/faq)

### G179 · Glycosylation has both a site and a branching pattern

The FAQ describes glycans as trees. The current limit is eight sugar residues with up to two downstream connections per node. MAN and BMA distinguish isomers. The service infers some glycosidic linkages from statistically common positions, and you cannot specify all bond endpoints. Verify connectivity separately when it matters precisely. [Guide G179](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 228–252](https://alphafoldserver.com/faq)

### G180 · Associate each nucleic acid modification with one strand

A methylated base and an unmodified base at the same position have different atomic environments. In a duplex, assign a modification to the specific strand and the position in that strand's input. Complementarity specifies base pairing. It cannot establish matching modifications on both sides. [Guide G180](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 24–33](https://alphafoldserver.com/faq)

### G181 · Considering every interaction does not guarantee every pair will touch

When A, B and C appear in one job, the network can represent the spatial relationships A–B, A–C and B–C simultaneously. A and C might also be positioned indirectly through B alone. To discuss direct contact, check the coordinates, interface errors and external evidence. [Guide G181](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ line 37](https://alphafoldserver.com/faq)

### G182 · Why the service limits the total token count

The FAQ limits each job to 5,000 tokens. A single full matrix of token pairs would contain 25,000,000 cells. At one float32 per cell, that is about 100 MB before additional channels, temporary tensors or batches. This calculation illustrates how storage grows. It cannot reveal the service's GPU memory allocation. [Guide G182](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 39–48](https://alphafoldserver.com/faq)

### G183 · Include copy numbers in the polymer budget

Two copies of a protein with 76 standard residues plus one unmodified RNA strand with 20 nucleotides give a base budget of 2 × 76 + 20 = 172. Repeated entities occupy distinct positions in the structure even when they can share some search results. [Guide G183](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 43–44](https://alphafoldserver.com/faq)

### G184 · Add nonpolymers and modifications to the total

Starting from 172, add one ligand counted as 12 atoms and one monatomic ion for a total of 185. If a single site on just one protein copy now uses 9 atom tokens, the new total is 185−1+9=193. Count glycosylation separately by adding the sugar atoms. Check the final figure against the service preview. [Guide G184](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 45–48](https://alphafoldserver.com/faq)

### G185 · A minimum chain length and a maximum job size are separate constraints

Each protein, DNA or RNA chain requires at least four residues or nucleotides. A large total cannot make a three-residue chain meet that requirement. A four-residue chain can pass the length check, but pTM still requires care for short chains. [Guide G185](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 50, 266–268](https://alphafoldserver.com/faq)

## G187 · Keep three kinds of limits distinct

Quotas reflect service capacity. The interface determines which inputs it accepts. The terms of use govern permitted purposes. An empty queue tells you neither whether a molecule type is supported nor whether a particular downstream use is authorized. [Guide G187](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G189 · What to retain when sharing results

According to the FAQ, you can share, publish or adapt outputs within the permissions of the [output terms](https://alphafoldserver.com/output-terms). Disclose the restrictions that continue to apply and any modifications you made. For a cropped figure, identify the selected candidate, the chains removed and how you processed it. Public visibility does not remove use restrictions. [Guide G189](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 197–202](https://alphafoldserver.com/faq)

### G190 · Which earlier restriction has changed?

The older Guide limited ligands to the menu as well. The newer FAQ allows valid ligand codes from the 2024-10-28 version of the CCD used by the service. Supported lists still govern ions and modifications. The service does not predict water or hydrogen atoms. The absence of a displayed water molecule cannot rule out a role for water. [Guide G190](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 65–83, 193–195](https://alphafoldserver.com/faq)

### G191 · Is there an input for the membrane plane?

Server has no explicit membrane plane. The lipid examples mentioned in the Guide are empirical reports. They cannot substitute for a physical model with a bilayer, orientation, ion gradients and solvent environment. The up and down directions in the coordinates alone cannot identify the intracellular side. [Guide G191](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ line 195](https://alphafoldserver.com/faq)

### G192 · How many jobs can you run per day?

The earlier Guide lists 20 jobs per day and the newer FAQ lists 30. A job produces several candidates, but the quota still counts jobs. If the remaining allowance is insufficient, you can save a draft. Use the reset time shown in the current account. Avoid hard-coding the time zone from an older description. [Guide G192](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 52–54](https://alphafoldserver.com/faq)

### G193 · Can you customize MSAs and templates?

The newer service accepts A3M files and templates per protein chain. Supplying either kind of custom MSA stops the automatic search for that chain. The other alignment may be empty if omitted, and pairing for other chains can also change. Custom templates require a single-chain mmCIF and a correspondence map. Retain the original default run as a control when changing these conditions. [Guide G193](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 86–103, 292–318](https://alphafoldserver.com/faq)

### G194 · Which model errors can persist on the hosted service?

The service manages software and compute resources, but the model can still make geometric errors. Even high-confidence candidates may contain incorrect ligand chirality. Complex systems also require a check for overlapping chains. Mark the unreliable regions before discussing the rest of the result. [Guide G194](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 183–191](https://alphafoldserver.com/faq)

### G195 · How to document a changing service

Keep the request date, visible version, FAQ snapshot identifier and downloaded archive. Suppose a script from a year ago depends on the ligand menu's allowlist. Applying those old rules today could discard valid requests. Give interface and terms changes priority in an annual review. [Guide G195](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G196 · From a planned release to public inference code

The [official AF3 repository](https://github.com/google-deepmind/alphafold3) now provides source code for local inference. Trained parameters require a separate application. Seeing the code grants neither access to the weights nor a complete workflow from data collection through pretraining. For research on training, check the source of the training implementation separately. [Guide G196](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 214–216](https://alphafoldserver.com/faq)

## G198 · From the editor to the job history

Follow one job through its life cycle. Before each action, ask whether it changes an entity, a draft or a submitted job. Editing one chain, copying an entire request and renaming a completed record have very different effects. [Guide G198](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G200 · Using the official demonstration video

The [demonstration video](https://www.youtube.com/watch?v=9ufplEgtq8w) helps you locate the input, preview, history and results views. Menus may have changed names since filming. On the current page, confirm a function by checking the actual entities in the preview and the request fields. A button's location in an old screenshot is a poor guide. [Guide G200](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G201 · Check a minimal input first

For the public teaching example of ubiquitin with 76 residues, check that the type is protein, the length is 76 and the copy count is 1, with no additional ligand. If the preview already shows two chains, look for a duplicate paste before carrying an input problem into the evaluation. [Guide G201](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G202 · Headers and letters in protein FASTA

A FASTA line starting with `>` describes the record. The sequence follows. The Guide requires the 20 standard amino acid codes. Letters such as B, J, O, U, X and Z cannot simply be carried over. Trace an unknown position back to the original record. Document any substitution because it changes the assumption. [Guide G202](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 58, 149–155](https://alphafoldserver.com/faq)

### G203 · Why write DNA consistently from 5′ to 3′?

Positions follow the direction of the input. In the teaching example 5′-AAGC-3′, complement each base and then reverse the order to write the other strand in the same direction, giving 5′-GCTT-3′. Use only A, C, G and T. Reversing the intended direction of the complementary strand changes the sequence itself. [Guide G203](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ line 59](https://alphafoldserver.com/faq)

### G204 · What does U tell you about RNA?

RNA uses A, C, G and U and also runs from 5′ to 3′ in the input. The coding DNA and transcript described in a paper may have different boundaries and processing states. Simply replacing every T with U cannot establish that you have the mature RNA of interest. [Guide G204](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ line 60](https://alphafoldserver.com/faq)

### G205 · How to check a ligand outside the menu

The newer form includes a CCD Code field for 1–5 letters or digits, with no case distinction. The FAQ uses `STI` as an example. Each ligand may have up to 50 copies, subject to the total token limit. Earlier Server JSON examples also use forms such as `CCD_ATP`. One old example does not establish that you should always add a prefix. [Guide G205](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 61–70, 75–83](https://alphafoldserver.com/faq)

### G206 · When can you use count?

Two protein copies with identical sequences and modifications can be expressed as a single entity with `count=2`. If their chemical states differ, check the identity of each copy. Pasting the same entry twice and then requesting two copies of each would actually request four. [Guide G206](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G207 · Review automatic parsing of a multi-record FASTA

Compare the original number of records, the number of entities shown on the page and the number of chains after expanding copies. Splitting multiple records automatically saves typing, but a short string containing only A, C and G can have several plausible interpretations. Check the type and direction of each entry. [Guide G207](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G208 · The two three-dot menus have different scopes

The menu to the right of an input row acts on that entity. The history menu acts on the whole job. To modify one chain, check the type and sequence in its row before opening the menu. The available options also vary by entity. [Guide G208](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G209 · What else changes when you delete an entity?

Deleting an entity with two copies can remove both chains at once. If later analysis extracts PAE blocks assuming an A, B, C order, removing an earlier chain may shift subsequent indices. Save the original request and verify the chain mapping again for the revised version. [Guide G209](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G210 · Why a protein modification can lock the sequence

A modification is attached to a sequence position. Inserting or deleting a residue earlier in the sequence shifts every later position. The Guide describes locking the sequence after saving a PTM. Correct the construct first, then select the site and an allowed modification and save it. If each copy carries different modifications, check how you divided them into entities. [Guide G210](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 11–23, 228–252](https://alphafoldserver.com/faq)

### G211 · How to check nucleic acid modification positions

Keep a position table for each nucleic acid strand. For a given site, you should be able to recover the input index, original base and intended chemical identity. The indexing conventions for modification fields may differ from template mappings. Subtracting one from every index before filling in all fields can introduce errors. [Guide G211](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 24–33](https://alphafoldserver.com/faq)

### G212 · Why the two strands of a duplex need separate entities

Complementary strands can have different chemical modifications, imperfect complementarity or overhangs. Specifying identity and direction separately lets you represent those differences. Two copies of the same sequence are equivalent to a reverse-complementary pair only in particular cases. [Guide G212](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G213 · The two operations behind Reverse complement

For DNA, Reverse complement substitutes complementary bases and reverses their order to produce an independent entity. With the earlier AAGC example, check that the result is GCTT. If the experimental duplex has overhangs, compare the automatically generated full-length complement against the experimental construct. [Guide G213](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ line 59](https://alphafoldserver.com/faq)

### G215 · Figure 4. What to check in the input view

Confirm that the generated second DNA strand appears on a new row and that the original first strand remains intact. Then check the direction, length and copy count of each. Two correct rows establish that you have described the input clearly. The structure of the double helix still awaits evaluation. [Guide G215](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G217 · Input order can differ from output chain order

Dragging entities can make the preview easier to read. The Guide notes that Server may place ligands and ions later in the output. Match results by the actual output chain IDs, molecular identities and atom mapping. Input row 3 need not always become output chain C, and the order in one export cannot be generalized to every mmCIF file. [Guide G217](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G219 · Clear affects the current editor contents

Before clearing the editor, check whether any sequences, sites or settings remain unsaved. If you want to start another job, keeping the old draft can help with later comparisons. Clearing the editor does not establish that a record has been deleted from the service history. [Guide G219](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G221 · Distinguish drafts, running jobs and completed jobs

A draft stores inputs. A running job has been submitted. Only a completed job has results. Use the status filters in History to find an entry. Including a target and version in the name helps, but the effective configuration in the download remains the authority. [Guide G221](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 163–167](https://alphafoldserver.com/faq)

### G223 · One last check before submission

In Continue and preview job, confirm the copy counts, modifications, job name and remaining quota. If the title says seed 101, turn off automatic selection and enter 101 in the field. Clicking Confirm and submit job consumes the job allowance. Save the job identifier afterward so that jobs with the same name stay distinct. [Guide G223](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 157–161](https://alphafoldserver.com/faq)

### G226 · Figure 5. Why the history view deserves a closer look

Treat History as a status table. Checking the job name, time and status icon on each row is more reliable than guessing from the order of the list. With filters enabled, an apparently missing row may just fall outside the current selection. [Guide G226](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G228 · What one running job and several completed jobs tell us

In the caption, the first row is still running while the other jobs have finished. This snapshot establishes that jobs occupy different stages. It cannot establish the service's concurrency limit or average throughput. Calculating queue time also requires submission, start and finish timestamps for each job. [Guide G228](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G230 · How to interpret an estimate of a few minutes

The earlier Guide gives examples of about 3–6 minutes for 1,000 tokens and 6–8 minutes for 3,600 tokens. Time spent waiting includes the queue, search, model execution and preparation of results. Two ranges cannot establish the network's computational complexity or serve as a present-day service guarantee. [Guide G230](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G232 · Four kinds of actions in the History menu

Check the job identifier to confirm the selected row first. Deleting and renaming manage records. Viewing and downloading retrieve results. Cloning creates editable input. When rerunning a job, preserve the link between the old and new jobs so that a count of interface actions does not become a count of independent experiments. [Guide G232](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G233 · What to save before deleting a record

Within the applicable retention permissions, check that you have archived the original package, request and actual seed. Deleting a row from History removes a convenient way to look it up. Consult the privacy terms for the full server-side retention policy. Disappearance from the interface cannot establish that every copy has been erased. [Guide G233](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G234 · Can renaming a job change its result?

A name is a human search aid. Keep the job ID as the identifier. Renaming a completed job “seed202” leaves both the coordinates already generated and the actual random seed unchanged. Check the request file for the value used. [Guide G234](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G235 · When to use the web view and when to download

Use the web view for an initial check of the main structure's completeness and the distribution of confidence. Download the ZIP to interpret lower-ranked candidates, per-atom values or specific chain pairs. A screenshot of the top candidate cannot reconstruct the others. [Guide G235](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 117–127](https://alphafoldserver.com/faq)

### G236 · What does cloning retain?

Clone and reuse copies a request for editing. The FAQ warns that the seed defaults back to automatic selection on cloning. To review an earlier result, check that you have specified the original seed again. To examine random variation, record each actual seed and whether all other inputs stayed the same. [Guide G236](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 157–175](https://alphafoldserver.com/faq)

### G238 · Identify the cause of a failed job first

The Guide cited a historical failure rate below 0.1%. It cannot predict the failure rate for a particular batch of inputs. Record the error, job ID and time. Follow the service guidance for transient system failures and observe its policies on explicit sequence restrictions. Keep failed jobs in the denominator when reporting results. [Guide G238](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G239 · What appears by default on the results page?

When opening the details, first identify the rank of the displayed candidate. Match the three-dimensional view, matrix, summary and inputs to that candidate. If only the first-ranked candidate appears, this view alone cannot establish stability across predictions. [Guide G239](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 117–123](https://alphafoldserver.com/faq)

### G240 · Backbone coloring addresses local reliability

In Mol*, first look at whether low-confidence regions lie in flexible tails or at the interface of interest. Then color by chain to identify the participants. Changing the coloring changes the interpretation of the view without recomputing the structure. A backbone display can also hide uncertainty in side chains. [Guide G240](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 258–260](https://alphafoldserver.com/faq)

### G241 · How the PAE plot links to the three-dimensional view

The FAQ assigns the alignment reference to the horizontal axis, highlighted in orange on selection. The vertical axis identifies the region being scored, highlighted in green. Overlap appears in magenta. Black lines separate chains or entities. Drag across a cross-chain block to check which structures are actually selected. A single click clears the selection. Matrix color encodes predicted error. It does not measure physical distance. [Guide G241](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 262–264](https://alphafoldserver.com/faq)

### G242 · Which question should global pTM address first?

Assess how well the evidence supports the fold and arrangement of the whole structure. If pTM is low, check whether a long disordered tail dominates the score. Dismissing every domain at once could discard locally reliable regions. [Guide G242](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ line 111](https://alphafoldserver.com/faq)

### G243 · How to record missing ipTM

A single chain has no cross-chain pairs to summarize. Record “no applicable interface.” Entering zero would misclassify the single chain as a failed complex. For multichain systems, also check the available reference frames and the specific chain pairs involved. [Guide G243](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 111, 136–139](https://alphafoldserver.com/faq)

### G244 · Why the displayed seed matters for review

Automatic selection still produces an actual seed value. Save it with the job ID, request version and candidate rank. If two candidates are both called rank 0, the seed and job information can help tell the two submissions apart. [Guide G244](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 157–161](https://alphafoldserver.com/faq)

### G245 · What do downloading and cloning preserve?

A download preserves the structures and scores already generated by this job. Cloning provides a starting point for the next one. Save the original outputs first so you can check whether a rerun changed the ranking of candidates instead of relying only on visual similarity. [Guide G245](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 169–175](https://alphafoldserver.com/faq)

### G246 · What to include in a problem report

According to the FAQ, feedback sent from the results page includes the corresponding job ID. Describing the steps to reproduce the problem, the affected field and the expected behavior can reduce follow-up questions. Before attaching an extra screenshot, check for inputs that should remain private. [Guide G246](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 208–212](https://alphafoldserver.com/faq)

### G248 · Figure 6. Match the views to the same candidate

When a molecular view and scores appear together, verify the object before interpreting the colors. If you just switched from another job, use chain count and entity identities to confirm that the correct result is open. Use the downloaded files with matching numbers for exact values. [Guide G248](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G250 · What can a sample screenshot establish?

The example shows where several kinds of evidence appear on the page. There is no statistical basis for copying its high score as a threshold for accepting a new job. Set evaluation criteria for the new task according to the object, its length and independent validation data. [Guide G250](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G252 · What else comes with a complete results archive?

Beyond coordinates, summaries and detailed confidence estimates, the FAQ describes downloads of the actual MSAs and template material. A search with no template hits may produce no corresponding CIF. Distinguish a search with no hits, a disabled template search and a missing file. Grouping all three under “no templates” loses useful information. [Guide G252](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 270–288](https://alphafoldserver.com/faq)

## G255 · How advanced options help with review

Turn manually entered inputs into comparable records before experimenting with a custom MSA, templates or seed. Each change should be traceable to a specific condition. Otherwise, it becomes difficult to explain why the result changed. [Guide G255](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G257 · Why start by recording the defaults?

Automatic processing saves the effort of supplying alignments and template mappings. On a first run, save the evidence the default configuration actually produced. You can then identify what changed in a custom version. The defaults describe the service settings for that run and need not be optimal for every system. [Guide G257](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G258 · What can you automate?

JSON supports offline input preparation, field checks and draft generation. The website still controls submission, quotas and conditions of use. Support for bulk draft uploads does not establish that a public, quota-free job API exists. [Guide G258](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 163–167](https://alphafoldserver.com/faq)

### G259 · How does Server JSON differ from local AF3 input?

The [Server format specification](https://github.com/google-deepmind/alphafold/blob/c77e5d2a8961d1a353632c462914ff0a32a950f6/server/README.md) requires a top-level list of jobs, even for a single job. The `dialect` is `alphafoldserver` and `modelSeeds` uses strings. The earlier Guide gave a screening example. Actual use must comply with the current restrictions on both the service and its outputs. [Guide G259](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 163–167, 197–202](https://alphafoldserver.com/faq)

### G260 · Account for the three limits separately

One JSON file can import up to 100 drafts. History can store up to 500 drafts. The FAQ lists an execution allowance of 30 jobs per day. If you already have 450 drafts, you have room for 50 more. The file limit of 100 does not guarantee sufficient storage. [Guide G260](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 52–54, 163–167](https://alphafoldserver.com/faq)

### G261 · Read the entity structure in an earlier request file

After extraction, find the file whose name ends in `_job_request.json`. Check the top-level list first, then read each job's `name`, `modelSeeds` and `sequences`. Preserve the original version with the fields actually present in the file. Standard JSON does not allow comments. Keep notes in a separate document. [Guide G261](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 163–167](https://alphafoldserver.com/faq)

### G262 · How to tell whether an imported job actually ran

After upload, check the number and contents of entries in Saved draft. A successful import means the service accepted the request. Running it still requires submission and consumes quota. If your records show only a draft, leave inference time and prediction results blank. [Guide G262](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 163–167](https://alphafoldserver.com/faq)

### G265 · Where can the benefit of extra runs come from?

A larger candidate pool raises the chance of finding a good solution, but the ranker may still miss it as the first choice. The Guide describes experience with about 20 seeds and research observations extending to 1,000 seeds. At five samples each, the former already gives 100 candidates. Neither scale establishes a universal minimum budget. In particular, candidates for one target cannot count as independent validation examples. [Guide G265](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 117–123, 183–185](https://alphafoldserver.com/faq)

### G267 · Five seeds and five samples count different things

The Guide describes the interactive workflow as one seed per job. Five independent seeds with five samples each give 25 candidates. A local configuration with a single seed and 25 samples gives the same count with only one set of trunk conditions. Server JSON represents seeds as a list. That format cannot guarantee that the web interface will execute an arbitrary number in one job. [Guide G267](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 117–123, 157–165](https://alphafoldserver.com/faq)

### G270 · Figure 7. Confirm the randomness settings

On the confirmation page, find the automatic selection switch and the numeric field. To review a historical job, check the actual value in that field. A number in the job name has no control over the seed. After saving, compare the value with the one in the results package. [Guide G270](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G272 · Automatic selection supports exploration and manual entry aids comparison

Automatic selection gives a cloned job a chance to follow a different random path. For manual entry, the FAQ permits integers from 0 to 4,294,967,295, including zero. When parsing the field in code, a truth-value test can incorrectly treat 0 as missing. [Guide G272](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 157–161](https://alphafoldserver.com/faq)

### G274 · Why results may differ with the same seed

Prioritize saving the original ZIP, request, actual A3M files, templates and mappings. The FAQ explicitly notes that compiler optimizations can affect reproducibility over time. It also explains how Server's sharded search differs from local whole-database search. If results differ, compare the actual inputs first, followed by rankings, coordinates and numerical tolerances. Before sharing a request, confirm that you may share its sequences and attachments. [Guide G274](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ lines 169–175, 270–288, 320–328](https://alphafoldserver.com/faq)

## G276 · Chapter Three. Cross-check coordinates and confidence in one prediction

First match files by job and candidate number. Then distinguish four levels of information, from atoms and tokens to chains and the complete system. Finally, choose a metric that addresses the question. Reversing that order risks attaching a high score from another structure to the image in front of you. [Guide G276](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server)

### G278 · From an observation to a testable conclusion

Suppose every candidate shows a compact core and a small domain whose position varies. Record that observation first. Then check local pLDDT, cross-domain PAE and differences between candidates separately. Even if the evidence agrees, identify the conclusion as a prediction. [Guide G278](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server)

### G280 · Decide which object you want to interpret

Begin with within-chain metrics when assessing how one chain folds. For the relative placement of two chains, read cross-chain errors and chain-pair scores. Combining all the metrics into a weighted average of your own can erase the distinction between these questions. [Guide G280](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server)

### G282 · Two points of reference for confidence

One source of evidence is the model's own estimate of uncertainty. Another is an independent experimental structure. Without an experimental reference, describe where the model is confident and whether its candidates agree. A claim of validated structural accuracy would go beyond that evidence. [Guide G282](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server)

### G284 · The same metric name can refer to a different level of detail

AF3 refines AF2's local residue score to the atom level and adds a chain-pair level for complex systems. If you pool the two types of files directly, larger side chains will contribute more atoms. Even a sound statistical analysis of research outputs cannot turn them into validated clinical evidence. [Guide G284](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ lines 105–115](https://alphafoldserver.com/faq)

## G286 · Make an inventory when you open the ZIP

Give each candidate three columns in your inventory, one each for coordinates, summary and detailed arrays. Keep the job request and terms at the job level. This layout makes missing companion files easy to spot even when filename prefixes change between versions. [Guide G286](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server)

### G288 · What do the five candidates share?

Five diffusion trajectories under a single seed share input conditions and have their own sampling noise. They represent five generations for one system. To estimate a success rate across systems, use independent targets or interfaces specified in advance as the denominator. [Guide G288](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ lines 117–119](https://alphafoldserver.com/faq)

### G289 · Why the first-ranked candidate may miss a local objective

The web page selects its first choice by the whole-system ranking_score. If A–B is stable but B–C is uncertain, the overall winner may lack the highest B–C chain-pair score. Decide which interface matters in advance. Retain both the official first choice and the candidate selected for the target interface. [Guide G289](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ lines 119–123](https://alphafoldserver.com/faq)

### G290 · Inventory files by their roles

The Guide describes five coordinate files, five summaries and five detailed data files, plus one request and one copy of the terms. That makes 17 core files. A newer ZIP may also contain search evidence. Requiring exactly 17 files is an inadequate completeness check. [Guide G290](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ lines 125–147, 270–288](https://alphafoldserver.com/faq)

### G291 · What does the number on a coordinate file mean?

In the Guide, N in `fold_<job>_model_<N>.cif` denotes rank from 0 to 4, with 0 the first choice. It cannot recover the original denoising order. On opening a structure, check the chain IDs, components and atom counts first, especially for candidates from different jobs. [Guide G291](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server)

### G292 · Which issues can a summary help locate?

The file `fold_<job>_summary_confidences_<N>.json` holds a sample summary. Match it to the CIF with the same N, then tabulate the five summaries. If global metrics agree closely but the score for a particular chain pair varies considerably, examine that pair's detailed PAE. A scalar alone cannot locate the affected positions. [Guide G292](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ lines 127–139](https://alphafoldserver.com/faq)

### G293 · How to match the detailed files

The file `fold_<job>_full_data_<N>.json` holds atom vectors and token matrices. Different candidates may have exactly the same matrix shapes, so a dimension check can miss a mismatch between candidates. The filename, job ID and rank must all agree. [Guide G293](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ lines 141–147](https://alphafoldserver.com/faq)

### G294 · Which variables does the request file explain?

The file `fold_<job>_job_request.json` lets you trace the original components, copies and actual seed. It describes the submitted request. To determine which homologs and templates the automatic search actually selected, also inspect the corresponding A3M files, template CIFs and index mappings. [Guide G294](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ lines 163–175, 270–288](https://alphafoldserver.com/faq)

### G295 · Why the terms belong in the research record

The file `terms_of_use.md` helps reconstruct the conditions that applied when you obtained the result. If you keep only processed coordinates, future users of the data may be unable to verify their origin. Disclose modifications and applicable terms when sharing and check the latest requirements. [Guide G295](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ lines 197–202](https://alphafoldserver.com/faq)

### G296 · Read JSON directly and validate the types

The value `false` in the text is a Boolean, while `"false"` is a string. An absent field, a null value and the number zero also represent different states. List the actual keys and types before parsing. Flag unrecognized formats, and never silently replace a missing confidence estimate with zero. [Guide G296](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server)

### G299 · Figure 8. Is this a summary or a set of full arrays?

Look at field names and array dimensions. A file with whole-system scalars and small matrices indexed by chain is usually a summary. Detailed localization requires the many per-atom values and full square token matrices. File size alone can be misleading for short chains. [Guide G299](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server)

### G301 · Infer the level of detail from the JSON example

Pick a scalar, a vector and a matrix and label their indices. With three chains, a chain vector has length 3 and a chain-pair matrix is 3 × 3. A 3 × 3 array alone still needs a key to tell you whether it contains minimum PAE values or chain-pair ipTM. [Guide G301](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server)

### G303 · Similar-looking numbers may measure different quantities

A pTM of 0.8 and a PAE of 0.8 Å use different scales. Higher values are better for the first, while lower values imply more confidence for the second. Ordering the two by numerical magnitude or converting both to a common percentage would lose units and meaning. [Guide G303](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server)

### G304 · Use three index levels for the summary table

Let C be the number of output chains. A whole-system field has one entry per candidate, a chain-level field has C entries and a chain-pair field has C². If the chain pairs carry directional information, preserve the full matrix before considering any reduction. Taking the upper triangle or averaging immediately would discard information. [Guide G304](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ lines 127–139](https://alphafoldserver.com/faq)

### G305 · How ptm summarizes global information

The [public inference implementation](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/confidences.py#L579-L632) aggregates error distributions weighted by the TM function across valid positions, then favors the better alignment over reference positions. pTM ranges from 0–1. A score of 0.8 does not mean that 80% of the atoms were predicted correctly. [Guide G305](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ line 131](https://alphafoldserver.com/faq)

### G306 · iptm uses a different mask

The public code retains only valid token pairs from different chains when computing the interface score. That mask changes the set of positions included in the summary, so a high pTM can coexist with a lower ipTM. If no valid cross-chain pairs exist, leave the score undefined. [Guide G306](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ line 132](https://alphafoldserver.com/faq)

### G307 · Where does fraction_disordered come from?

The [public implementation](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/confidences.py#L99-L138) estimates the fraction of disorder from windowed relative solvent accessibility across protein residues. The default criterion is a value above 0.581. This is an approximation derived from the candidate's geometry. It cannot tell you that this proportion of residues was moving in an experiment. [Guide G307](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ line 133](https://alphafoldserver.com/faq)

### G308 · What does has_clash actually check?

The [pinned revision](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/confidences.py#L140-L191) checks the 1.1 Å neighborhood of polymer atoms, ignoring atoms in the same or adjacent residues of the same chain. The flag can trigger if more than 100 atoms or more than half of the atoms in one chain overlap. This Boolean detects extreme problems. It cannot guarantee that the ligand and pocket are free of local clashes. [Guide G308](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ line 134](https://alphafoldserver.com/faq)

### G309 · Why ranking_score can exceed 1

After weighting the two confidence scores, the calculation adds a term for the disordered fraction and imposes a penalty for severe clashes. The formula ranges from −100 to 1.5. The positive contribution helps reduce a preference for spurious regular structure in disordered regions. Use this number for ranking candidates for the same input. It has no interpretation as a probability of success or a physical energy. [Guide G309](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ line 135](https://alphafoldserver.com/faq)

### G310 · Work through the formula

For a multichain case with valid scores, use `0.8 × ipTM + 0.2 × pTM + 0.5 × fraction_disordered − 100 × has_clash`. If the inputs to the first three terms are 0.75, 0.85 and 0.10, respectively, the result is 0.82 without a clash and −99.18 when the penalty triggers. If ipTM is undefined, the [public implementation](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/confidences.py#L194-L206) uses pTM as the base term. [Guide G310](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ line 135](https://alphafoldserver.com/faq)

### G311 · chain_pair_pae_min is a single extreme value

Take the lowest PAE in each block for chains i and j to obtain a C × C chain-pair table. Even if just one cell in a 100 × 20 block is 2 Å and every other cell is 20 Å, the minimum remains 2 Å. Also check whether the low-error region is continuous and how much of the target it covers. [Guide G311](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ line 136](https://alphafoldserver.com/faq)

### G312 · Diagonal and off-diagonal entries of chain_pair_iptm

For three chains ordered A, B, C, diagonal entry [0,0] describes the pTM of A itself. Off-diagonal entry [0,2] concerns A and C. Confirm the chain order used by the array and exclude the diagonal when examining a cross-chain question. A high score for a chain on its own cannot establish interface quality. [Guide G312](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ line 137](https://alphafoldserver.com/faq)

### G313 · Use chain_ptm to find which chain pulls down the global score

If A scores high and B scores low, check whether B is very short or contains extensive disordered regions. Chain-level pTM assesses the internal structure of a specified chain. Even if both chains are stable individually, that evidence cannot establish their relative placement. [Guide G313](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ line 138](https://alphafoldserver.com/faq)

### G314 · Which interfaces enter chain_iptm?

The score describes confidence in the position of one chain relative to all the others. The [public implementation](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/confidences.py#L563-L576) masks the diagonal, computes means over valid row and column entries separately and then combines them. If A–B is strong and A–C is weak, an average can hide the difference. Look up the specific chain pair when you know which partner matters. [Guide G314](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ line 139](https://alphafoldserver.com/faq)

### G315 · Two index systems for the detailed arrays

Let A denote the output atom count and T the token count. An atom vector has A positions. The PAE and contact matrices have T × T positions. To move from a two-dimensional plot to the correct three-dimensional region, map indices at the appropriate level back to the same chain. [Guide G315](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ lines 141–147](https://alphafoldserver.com/faq)

### G316 · The version difference between pae and full_pae

The Guide and the [local documentation](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/docs/output.md#L200-L205) use `pae`. The newer FAQ uses `full_pae`. Check the keys actually present and confirm the T × T dimensions. If both occur, determine whether they agree. Entry [i,j] is the predicted positional error in Å for j after alignment in the local frame of i. [Guide G316](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ line 143](https://alphafoldserver.com/faq)

### G317 · Why atom_plddts cannot be pasted directly onto a sequence

One residue usually contains several output atoms. To display one value per residue, group by chain, residue number and insertion code. State whether you used Cα, an average or another summary. Atom 30 cannot automatically be identified with residue 30. [Guide G317](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ line 144](https://alphafoldserver.com/faq)

### G318 · How contact_probs differs from a contact count

The model estimates the probability that the designated representative atoms of two tokens fall within a contact range of about 8 Å. If you instead test whether the minimum distance between any two heavy atoms in the coordinates is below 5 Å, you have changed the atom selection, threshold and quantity being measured. Disagreement between the results need not indicate a programming error. [Guide G318](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ line 145](https://alphafoldserver.com/faq)

### G319 · Use token_chain_ids to locate cross-chain blocks

Find the token indices belonging to A and B separately in this vector. Extract all combinations of those rows and columns from PAE. If A has 100 tokens and B has 20, the target block should be 100 × 20. Pairing only corresponding positions would miss most of the relationships. [Guide G319](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ line 146](https://alphafoldserver.com/faq)

### G320 · atom_chain_ids establishes chain membership only

This vector lets you separate per-atom pLDDT values by chain. Identifying an individual atom still requires the atom order, names and residue identifiers from the CIF for the same candidate. If the viewer filters out ions or nonstandard components, keep a mapping back to the original array indices. [Guide G320](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ line 147](https://alphafoldserver.com/faq)

### G322 · Cross-check the mapping in a viewer

Load the coordinates and arrays for the same job and rank in a compatible version of [ChimeraX](https://www.rbvi.ucsf.edu/chimerax/) or a PAE viewer. Select a small, known within-chain block first and confirm the highlighted region before examining a cross-chain block. Third-party websites may receive uploaded content. Check your authorization to share the data before using them. [Guide G322](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ lines 258–264](https://alphafoldserver.com/faq)

## G324 · Assess structural quality at the level of the question

Check identity and geometric integrity first, then confidence in the region of interest, and finally compare candidates. Add geometric errors relative to ground truth only when you have an independent experimental structure. Keep each kind of evidence in its original units so you can see which step changed the conclusion. [Guide G324](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server)

### G326 · What if appearance and metrics disagree?

A regular helix can lie in a low-confidence region, and an impressive global overlay can coexist with a misplaced small component. Record the relevant chain, position, candidate and source of evidence. Explain the discrepancy before deciding whether the evidence supports a local conclusion. [Guide G326](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server)

### G328 · Which measures are exceptions to the Guide's token-level description?

Tokens index PAE and contact probabilities. Atoms index pLDDT. pTM and ipTM also have chain-level or global summaries. A ligand containing 20 atoms, for instance, might occupy 20 PAE positions while accounting for only one chain. Determine dimensions separately for each field in your code. [Guide G328](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ lines 125–147](https://alphafoldserver.com/faq)

### G330 · Where to start when assessing a particular interface

Identify the two chains of interest, then inspect their chain-pair ipTM, the PAE blocks in both directions and the relative placement in three dimensions side by side. Global pTM can add context about the stability of the main structure. If an interface spans several chains, list each relevant pair so that unrelated interfaces do not dominate the assessment. [Guide G330](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server)

### G332 · Comparing results with and without an ion

An ion affects both the conditions supplied to the network and the tokens included in the statistics. Map the polymer positions common to both predictions before comparing the corresponding blocks. Subtracting two PAE plots of different sizes directly would mix a change in input composition with a change in model uncertainty. [Guide G332](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server)

### G334 · How far can you take a research conclusion?

AF3 results carry uncertainty. The service cannot guarantee that every job will succeed or give the correct answer. You can report that the model supports a particular geometric arrangement under the current inputs. These results lack clinical validation or approval and cannot serve alone as the basis for diagnosis, treatment or professional decisions. [Guide G334](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ lines 197–202](https://alphafoldserver.com/faq)

## G336 · Understand pLDDT through distances around an atom

Imagine rotating an entire domain as a rigid body. Distances between atoms within the domain can stay unchanged while positions relative to other domains shift substantially. Local distance reliability and cross-domain placement call for different evidence, such as pLDDT and PAE, respectively. [Guide G336](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server)

### G338 · What the per-atom score predicts

pLDDT estimates the reliability of the distances between an atom and its polymer neighborhood. Measuring lDDT requires a reference structure and a defined correspondence. Without an experimental reference, report predicted confidence. Labeling it as measured accuracy in an evaluation table would misstate the evidence. [Guide G338](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ line 109](https://alphafoldserver.com/faq)

### G339 · How to use 90 and 50

On the 0–100 scale, scores above 90 usually suggest reliable local geometry. Interpret scores below 50 with caution. Treating 49 and 51 as fundamentally different states exaggerates the effect of the threshold. Also check whether low scores form a continuous region, whether it covers the positions of interest and what type of molecule is involved. [Guide G339](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ lines 109, 185](https://alphafoldserver.com/faq)

### G340 · Why B-factor colors can mean the opposite in a prediction file

The mmCIF exported by AF3 stores atom confidence in `_atom_site.B_iso_or_equiv`. Higher values in a prediction file usually indicate greater confidence. The same field in an experimental structure has a different physical meaning. Label the color scales by data source before displaying the two types of structures together. [Guide G340](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server)

### G341 · Check the display mode even when the colors look familiar

Server and AlphaFold Database use similar color scales for confidence. Switching to chain coloring or a linked selection changes the meaning of the highlighted colors. Clear the selection and check the legend before describing confidence by color. [Guide G341](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ lines 109, 262–264](https://alphafoldserver.com/faq)

### G342 · Interpreting local scores for ligands and nucleic acids

A common color scale lets you see different molecule types in the same view. The sets of neighbors entering the estimate and the statistical calibration can differ. Even when both a ligand and protein have high scores, check local chemistry, relative placement and the known conditions separately. [Guide G342](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ lines 109, 185](https://alphafoldserver.com/faq)

### G343 · Confidence can vary within a single residue

Suppose the backbone atoms of a residue score 94 and the tip of the side chain scores 56. Showing only Cα would make the whole residue look stable. A simple average would hide which end is uncertain. Keep the per-atom distribution when the conclusion depends on side-chain orientation. [Guide G343](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ line 109](https://alphafoldserver.com/faq)

### G344 · Which neighbors does the modified lDDT use?

For a ligand atom, the estimate uses distances to polymers only. It excludes distances to other atoms within the ligand. A high score therefore cannot rule out incorrect chirality or bond geometry. Nucleic acids use a neighborhood of about 30 Å, compared with a typical protein radius of 15 Å. If you recalculate another form of lDDT, specify its neighbor selection and weighting separately. [Guide G344](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ line 109](https://alphafoldserver.com/faq)

## G347 · Fix the reference direction before reading PAE

Each time, choose one position as the local reference and ask how far another position might still deviate. Imagine changing the alignment frame repeatedly. A fixed table of interatomic distances would describe a different quantity. Thinking in terms of changing frames helps explain why the two directions can disagree. [Guide G347](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server)

### G349 · Can two distant positions have low PAE?

Yes. Two ends of a rigid domain may lie 40 Å apart, yet the model can be confident in their relative position and estimate an error of 2 Å. The 40 Å measures separation. The 2 Å measures predicted deviation. The latter cannot tell you whether there is direct contact. [Guide G349](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ line 110](https://alphafoldserver.com/faq)

### G350 · Why do larger numbers mean greater uncertainty?

PAE is measured in Å. An increase from 3 Å to 12 Å for a position means the model expects a larger deviation under the same alignment convention. It gives no measure of actual motion and does not imply a fourfold drop in binding probability. Inspect the original array if a plotting tool clips the color scale. [Guide G350](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ line 110](https://alphafoldserver.com/faq)

### G351 · A boundary on the plot need not correspond to one residue

PAE rows and columns follow tokens. A modified site can occupy several positions. An entire small-molecule chain may take up only a few cells. Find the boundaries with `token_chain_ids` and map them to input entities and coordinates. Counting sequence characters alone can give the wrong block boundaries. [Guide G351](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ lines 143–147](https://alphafoldserver.com/faq)

### G352 · A local frame needs enough geometric information

Proteins and nucleic acids usually use backbone atoms to define local frames. Other components may use nearby atoms in a reference conformer. An isolated ion or a set of collinear atoms cannot define a stable three-dimensional orientation. The [public code](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/confidences.py#L612-L632) handles cases with no valid pairs. Never interpret a missing or invalid value as precise alignment. [Guide G352](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ line 110](https://alphafoldserver.com/faq)

### G353 · Can low PAE establish a direct interaction?

Low cross-chain PAE supports confidence in relative placement. If two chains attach to the same scaffold, their positions can be well defined even without contact between them. Check representative-atom contact probabilities and actual coordinates as well. High PAE indicates insufficient evidence under the current conditions. It also cannot prove the absence of an interaction. [Guide G353](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ lines 110, 145](https://alphafoldserver.com/faq)

## G356 · Why do pTM and ipTM use the same idea?

Both transform a distribution of alignment errors into a TM-like score that decreases with increasing error. Changing the set of valid position pairs gives global, within-chain or between-chain summaries. A simple linear conversion of a matrix of mean PAE values cannot recover all the original scores. [Guide G356](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server)

### G358 · What can the two scores reveal together?

Suppose pTM is 0.84 and ipTM is 0.43. First check for a large stable core and variability in the positions of other chains. Conversely, when both scores are low, examine length and disorder before declaring the whole complex a failure on the basis of the global scores alone. [Guide G358](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ line 111](https://alphafoldserver.com/faq)

### G359 · Global pTM and chain pTM can point in different directions

Each chain may have a stable fold when aligned independently. If the relative orientation of two chains remains uncertain, a single alignment can still fit the system poorly. Report the scores for the individual chains alongside global pTM. The arithmetic mean of the chain scores cannot replace the whole-system calculation. [Guide G359](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ lines 131, 138](https://alphafoldserver.com/faq)

### G360 · Choosing among ipTM, chain_iptm and chain_pair_iptm

For the assembly as a whole, start with ipTM. For one component's position relative to the remaining chains, use `chain_iptm`. If only A–C matters, read the chain-pair score directly. These three levels can produce different rankings. State which level addresses the main question before viewing results. [Guide G360](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ lines 132, 137–139](https://alphafoldserver.com/faq)

### G361 · What can the 0.8 rule of thumb tell you?

The FAQ treats ipTM above 0.8 as a sign of confidence, below 0.6 as a warning and intermediate scores as requiring further inspection. Short chains, disorder and molecule type affect interpretation. A value of 0.81 cannot be read as an independently calibrated 81% probability of binding. [Guide G361](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ lines 111, 185](https://alphafoldserver.com/faq)

### G362 · Why a very short chain can score just 0.03

The length scale in TM-like scores can be very strict for short chains. The Guide flags cases with fewer than 20 tokens. A dedicated FAQ example discusses peptides with fewer than 16 residues. Both point to the effect of short length. Avoid treating 0.05 as an inevitable cutoff. Read the local pLDDT and the relevant cross-chain PAE alongside it. [Guide G362](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ lines 111, 266–268](https://alphafoldserver.com/faq)

### G363 · How long disordered regions can depress global scores

When many positions lack a stable conformation, the fraction explained by one alignment can fall. Even with pTM below 0.5 and ipTM below 0.6, the position of a local domain relative to its partner may be well defined. Identify uncertain regions first, then inspect the cross-chain blocks of the relevant ordered regions. This helps avoid showing only the most attractive fragments after seeing the result. [Guide G363](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ lines 111, 189](https://alphafoldserver.com/faq)

### G365 · Figure 9. Which two rectangles should you inspect first?

Use the three-dimensional view and diagonal PAE blocks to locate the more reliable domain of Swi5. Then inspect the two off-diagonal blocks connecting that domain and DNA in opposite directions. The circles and boxes in the caption are explanatory annotations. Keep them distinct from the orange, green and magenta colors of a live web selection. [Guide G365](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ lines 262–264](https://alphafoldserver.com/faq)

### G367 · How to report the Swi5 scores of 0.27 and 0.42

The caption gives a pTM of 0.27 and an ipTM of 0.42. A long disordered region makes the global assessment uncertain. The local DNA-binding domain has higher confidence and lower PAE in the blocks connecting it to DNA. Limit the conclusion to this relative placement. It cannot establish reliable modeling of all of Swi5 or a measurement of binding strength. [Guide G367](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server)

## G369 · Chapter Four. Turn the results into a traceable research conclusion

After a job finishes, use one record to answer three questions. Which system did the model evaluate? Which part does the model consider reliable? Which claims still require external data? Keep the scope of the conclusion consistent with those answers. [Guide G369](https://alphafoldserver.com/guides)

### G371 · What does a wider range of inputs allow?

Researchers can put proteins, nucleic acids and small molecules that they previously studied separately into one three-dimensional hypothesis. They can directly inspect whether the relative positions agree with existing observations. Having more components to specify also creates more opportunities to omit a ligand or get copy counts and connectivity wrong. Someone still needs to verify the system definition. [Guide G371](https://alphafoldserver.com/guides)

### G373 · Put the key points of the course into the record

Try a three-line summary. In the first line, give the composition of the system and the evidence for it. In the second, state the model, input evidence and sampling conditions. In the third, identify the candidate, relevant regions, confidence and remaining uncertainties. “Ranked first” alone leaves others unable to review the reasoning. [Guide G373](https://alphafoldserver.com/guides)

### G375 · What details belong in the component list?

A reproducible example gives the type, length and copy count of each kind of chain, the CCD identity of each ligand, the ions and the sites carrying modifications. If the model omitted water or the membrane environment, state the resulting limits on interpretation. These details determine which downstream questions remain answerable. [Guide G375](https://alphafoldserver.com/guides)

### G376 · How to judge whether an architecture better fits the question

Use the same targets with reference structures and fix input conditions, candidate budgets and selection rules. Report results by interface type, geometric validity and number of failures. If a new model improves only the overall mean, check the target categories and denominators before claiming an improvement on every subtask. [Guide G376](https://alphafoldserver.com/guides)

### G377 · How to deliver a complete interpretation

Archive the original request, all candidates, their companion JSON files, search material and terms. State which signals led the model to which conclusion, then list the independent experimental evidence. Without an external reference, keep the status “awaiting validation.” A model's own score cannot be presented as a measured hit rate. [Guide G377](https://alphafoldserver.com/guides)

### G379 · How to interpret announcements about future features

The service has its own update schedule. A plan mentioned in an article gives you something to follow up on. It cannot establish today's operating procedure. Give priority to the current FAQ, actual input fields and a fresh download, and date the resulting conclusions. [Guide G379](https://alphafoldserver.com/guides)

### G381 · How to decide whether an old note needs revision

This review already found three changes that affect practice, covering the job quota, custom MSAs and templates, and the CCD ligand input. For future updates, first locate the entries that changed. Then decide whether those changes affect interpretation of earlier results. New service features do not retrospectively alter the inputs to an earlier job. [Guide G381](https://alphafoldserver.com/guides) · [FAQ lines 52–54, 65–103](https://alphafoldserver.com/faq)

### G383 · What is the minimum evidence for an independent judgment?

One image shows only the selected conformation. With the inputs, candidates and error matrices, another reader can check whether the same position is stable across candidates. A complete record still cannot replace an independent reference, but it makes the conclusion open to review. [Guide G383](https://alphafoldserver.com/guides)

### G385 · Make the final sentence specific and limited in scope

For Figure 9, you might write, “The model supports the placement of one ordered domain of Swi5 relative to DNA. The rest of the full-length protein remains uncertain.” Include the candidate number, local and global metrics and source date. This wording tells the reader where further validation is needed more clearly than a broad claim of model accuracy. [Guide G385](https://alphafoldserver.com/guides)

## Evidence index and scope of review

| What to check | Where to look first | What the evidence covers |
|---|---|---|
| Course order, illustrations and examples | [Pinned Guide text](https://www.gstatic.com/alphafoldserver/app/app/components/learning/content/20250205-59521836-60cb-4b16-9b31-1d8a993487cc.md) | G002 through G385 cover the overview and four chapters, including paragraphs, lists, captions, headings and media markers. |
| Current web features, quotas and exceptions | [Pinned FAQ text](https://www.gstatic.com/alphafoldserver/app/app/components/faq/content/20260819-44486c4b-066f-4dc2-a1bd-3a674df83d89.md) and [current FAQ](https://alphafoldserver.com/faq) | Every FAQ line number refers to the pinned text. Check again after the service changes. |
| Fields a web request can express | [Server JSON documentation](https://github.com/google-deepmind/alphafold/blob/c77e5d2a8961d1a353632c462914ff0a32a950f6/server/README.md) | Draft imports and request fields. This documentation cannot establish the availability of a public job submission API. |
| Architecture and experiments in the original paper | [Abramson et al., Nature 2024](https://doi.org/10.1038/s41586-024-07487-w) and the individual study links above | Findings apply to the reported evaluation sets, candidate budgets and selection rules. |
| Local computations, defaults and files | [Public AF3 source snapshot](https://github.com/google-deepmind/alphafold3/tree/d620e0a7b89320a23c5a80937e549748982efde3) | Check default parameters and metric definitions here. The code cannot establish the internal settings of a specific hosted job. |
| Use, sharing and downstream processing | [Service terms](https://alphafoldserver.com/terms) and [output terms](https://alphafoldserver.com/output-terms) | Read the official terms again at the time of use and keep the applicable version. |

The companion `server-coverage.json` records the source, original line digest and Chinese paragraph digest by line number. The corresponding `server-coverage.en.json` records the English paragraph digests. The original has 247 nonblank lines. Excluding one formatting directive and two embedded icon references leaves 244 entries. These comprise 202 paragraphs, list items or captions, 12 media markers, 25 subheadings and 5 chapter-level headings for the overview and four chapters. The verification script checks source versions and the integrity of the mapping. The worked calculations and figure interpretations are teaching examples. No GPU rerun, clinical validation or independent experiment was performed.
