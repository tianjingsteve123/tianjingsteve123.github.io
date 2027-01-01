# OpenFold3 from source, tracing gradients and outputs through one training batch and one prediction

Line numbers refer to [OpenFold3 914f5877](https://github.com/aqlaboratory/openfold-3/tree/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3). Paths start at `openfold3/`. The short names `model.py`, `runner.py`, and `config/model_config.py` all refer to files under `projects/of3_all_atom/`. The denoiser lives in `core/model/structure/diffusion_module.py`. This walkthrough traces the code at that commit. No GPU training or inference was run.

## Three separate counts in one diagram

```text
One query × one model seed
    │
    ├─ Encode the input once ───────────────────────────────────┐
    │                                                          │
    └─ Trunk pass 1 → trunk pass 2 → … → trunk pass r+1 ←──────┘
          └─ Only the values of s and z carry over ─┘     Each pass also
                                                │         reads the initial
                                                │         embeddings.
                           ┌────────────────────┴──────────────────┐
                           │                                       │
             Sample S coordinate trajectories            Distogram head reads z
                across T intervals each                            │
                           │                                       │
          Confidence head reads predicted coordinates        Distogram loss
                           │
        Resolve equivalent chain assignments if labels exist
                           │
         In regular training, add noise to K separate copies
                           │
           One parallel supervised denoising pass → diffusion loss
```

Each trunk pass updates representations with the same parameters. At each sampling step, the same denoiser estimates clean coordinates from the current coordinates, then the sampler advances to the next noise level. Supervised denoising processes multiple noise levels in one pass. The arrows show data dependencies. The loss table below traces the backward paths.

| Count | Base configuration at this commit | Source |
|---|---|---|
| Additional recycles r | Training draws uniformly from 0, 1, 2, 3. Evaluation uses 3. Total trunk passes equal r+1 | `config/model_config.py` L172–188, `model.py` L652–663 |
| Short training trajectory | S=1, T=20 | `model.py` L363–373 |
| Parallel noisy copies in training | K=48 | `model.py` L470–495 |
| Full evaluation or prediction | S=5, T=200 per seed | `config/model_config.py` L180–188 |
| Layer counts | Each trunk pass has 4 MSA layers and 48 PairFormer layers. Each denoiser call has 24 token Transformer layers | `config/model_config.py` L277, 301, 366 |

These values come from the base configuration. Presets, weight versions, and user overrides can change the actual run. Record the merged runtime configuration, taking particular care to distinguish additional recycles from total passes. A default of 10 recycles in another implementation does not automatically apply here.

## How one training batch produces gradients

Assume one structure per GPU. Let N be the token count, A the number of atoms in the flattened representation, and M the number of MSA rows read on this pass. Suppose the batch draws r=2, the outer context allows gradients, and all modules are being trained.

### 1. Identify who runs the backward pass

In `runner.py` L89–101 and 561–565, the choice of training path depends on per-example gradient clipping. The base configuration enables it in `config/model_config.py` L155–163. The manual path at L388–449 checks for a batch size of one per GPU and requires DDP for multiple processes. For each microbatch, it clears parameter gradients, then runs the forward pass, computes the loss, and calls `manual_backward(loss)` inside `no_sync()`. This lets local clipping operate on the gradients of one structure. With per-example clipping disabled, L526–565 return the loss, and Lightning handles backpropagation and updates.

### 2. Encode the initial input once

`model.py` L208–224 calls `InputEmbedderAllAtom`. In `core/model/feature_embedders/input_embedders.py` L131–176, the model concatenates the atom encoding, residue type, MSA profile, and mean deletion feature along the channel axis to form `s_input[B,N,Cin]`. A linear projection produces the initial single representation. For the pair representation, the model projects positions i and j separately, then adds relative position and inter-token bond features.

```text
s_init[i] = Ws · s_input[i]
z_init[i,j] = Wi · s_input[i] + Wj · s_input[j] + relpos[i,j] + bond[i,j]
pair_mask[i,j] = token_mask[i] × token_mask[j]
```

The recycled state starts at zero. The initial embeddings retain a direct path to the final pass. Detaching these initial tensors outside the loop would change the training signal.

### 3. Trace all three trunk passes

In `model.py` L224–325, the model recycles z, adds template information, generates the current MSA representation, updates z, recycles s, and runs PairFormer. Here is a compact description of pass j.

```text
z_in = z_init + Wrz · LN(z_prev)
z_msa = MSAStack(m_j, z_in + Template(z_in))
s_in = s_init + Wrs · LN(s_prev)
(s_j, z_j) = PairFormer(s_in, z_msa)
```

The model regenerates `m_j[B,M,N,Cm]` on every pass. The MSA stack ultimately returns only `z[B,N,N,Cz]`. See `core/model/latent/msa_module.py` L180–191, 258–280, and 399–406. Each PairFormer block updates z first. Attention on s reads the new z as a bias, then the transition layer updates s. See `core/model/latent/pairformer.py` L177–214.

| Pass in this batch | Incoming recycled state | Backward graph retained? | Passed onward |
|---|---|---|---|
| Pass 1 | Zeros | No | Values of s₁ and z₁ |
| Pass 2 | s₁ and z₁ | No | Values of s₂ and z₂ |
| Pass 3 | s₂ and z₂ | Yes | s₃ and z₃ with gradient paths |

The exact condition is `is_grad_enabled && is_final_iter && !train_confidence_only`. Calling `eval()` alone leaves gradient tracking unchanged. Recomputation within the stack is a separate decision. In `pairformer.py` L459–468, disabling gradients also disables activation checkpointing. Recomputation can save some activation memory on the final pass. It cannot restore the truncated history.

### 4. Why a gradient on the last pass changes the first pass

Write e for the shared input embedding, h=(s,z) for the recycled state, and ξ for the random input on a given pass. The shared update is hⱼ=Fθ(e,hⱼ₋₁,ξⱼ). On pass three, the computation is effectively Fθ(e,stopgrad(h₂),ξ₃). The current loss still has a local derivative with respect to the shared parameters. Once the optimizer updates θ, the first pass of the next batch also uses the new Fθ. When r=0, the first pass starts from zero and receives direct supervision as the final pass. When r>0, the same function learns to process its own intermediate states.

A small calculation shows what truncation costs. Take h₀=0, hⱼ=θhⱼ₋₁+1, θ=0.5, and loss (h₃−2)²/2. The three outputs are 1, 1.5, and 1.75. With truncation, ∂h₃/∂θ=h₂=1.5, giving a gradient of −0.375. Full unrolling gives h₃=θ²+θ+1, whose derivative is 2θ+1=2, giving a gradient of −0.5. Both push θ upward in this example. Their directions can disagree in general.

Looped Transformers also reuse the same parameters across repeated calls. To compare training schemes, ask three separate questions. Which steps have losses? How many steps does the backward pass traverse? What external inputs does each step receive? A Looped Transformer with a loss only at the end can still backpropagate through every preceding step. Some implementations backpropagate through only the last k steps or supervise multiple depths. This trunk uses k=1 and retains a direct path to the initial embeddings. Extra inference passes may improve results, reach a plateau, or make results worse. The code provides no convergence guarantee.

### 5. Locate the source of the diffusion gradient

`model.py` L670–723 adds a singleton sample axis to trunk and batch tensors. During training, the model first runs a short trajectory inside `no_grad()` at L384–411, yielding `atom_positions_predicted[B,1,A,3]`. When ground truth is available, L694–709 use the predicted structure to resolve permutations of equivalent chains and update both ground truth and masks. The loss function therefore needs the updated batch returned by the model.

Next, L470–513 copy the aligned ground truth K times, center it using the resolved-atom mask, and apply random augmentation. Each copy gets a draw n and independent coordinate noise ε, with t=σdata·exp(−1.2+1.5n) and x̃=x+tε. One differentiable denoising pass produces `atom_positions_diffusion[B,K,A,3]`. All 48 noisy copies contribute supervision in parallel, with no sequence of 48 dependent updates.

| Loss path | Parameters it can update | Gradient boundary |
|---|---|---|
| Distogram | Distogram head, plus the trunk and input embeddings reachable through the final z | `core/model/heads/head_modules.py` L169–171 compute this before detaching |
| Confidence | Embeddings, PairFormer, and prediction heads in the confidence branch | L173–177 in the same file detach and clone the input, trunk s/z, and predicted coordinates |
| Supervised diffusion | Single-step denoiser, final trunk pass, and input embeddings connected through active conditioning paths | `model.py` L491–506 call the differentiable module directly. The short sampling trajectory remains outside the backward graph |

`core/loss/loss_module.py` L40–88 sums the individually weighted terms and returns a scalar for backpropagation plus a breakdown for logging. In confidence-only training, `runner.py` L113–139 also freezes parameters outside the selected set. Even the final trunk pass builds no gradient graph, and the model skips supervised denoising.

### 6. Determine when the optimizer updates the model

`runner.py` L449–468 writes gradients to a separate accumulator after clipping each example. Structures without valid confidence supervision do not count toward the participation totals of the corresponding parameters. At the accumulation boundary or the last batch of the epoch, the runner synchronizes across processes, averages by the participation count of each parameter, steps Adam and the learning-rate scheduler, and clears the accumulator. See `core/utils/grad_manager.py` L183–315 and `runner.py` L861–895. The exponential moving average (EMA) advances at the update boundary in L770–795. During validation, L595–608 temporarily load the EMA weights if available, and L836–850 restore the original weights.

## One prediction from seed to output files

### 1. Which random draws can change?

`run_openfold.py` L157–178 and 291–297 write the number of model seeds and the number of diffusion samples per run to separate settings. In `entry_points/validator.py` L353–399, the default seed list is `[42]`. If the caller explicitly specifies a seed count, the CLI initializes the Python random stream with 42 and draws integers from it. Explicitly requesting one seed can therefore produce a value other than 42. If data_seed is omitted, it takes the first model seed, as shown in L653–665.

`core/data/framework/single_datasets/inference.py` L376–396 constructs local Python and Torch generators using the seed for each entry. In `runner.py` L933–960, the runner skips invalid or duplicate entries and then uses `seed[0]` to reset the model's global random streams. This path assumes a batch size of one. Training draws the recycle count from a separate NumPy generator created at model construction in `model.py` L77. Prediction reads the count directly from the configuration.

### 2. How much does the MSA change between passes?

The base settings in `config/model_config.py` L257–267 sample from all MSA rows, with both lower and upper target depths set to 1024. The embedder runs on every pass. See the filtering logic in `core/model/feature_embedders/input_embedders.py` L390–421 and 513–578.

- If valid rows exceed the target, the model shuffles and takes a subset. If the counts match, the set stays the same while the order can change.
- If valid rows fall short, the model keeps them all and fills remaining positions from existing invalid rows as available. Padding rows retain zero masks, so the extra rows can add no evolutionary information.
- An alternative main-only path preserves paired rows and independently shuffles the main MSA for each chain, as shown in L265–353. With both options disabled, the embedder skips both sampling methods.

Even with a fixed integer seed, changing r can alter the initial coordinate noise because MSA sampling may consume a different number of random draws. To attribute a change to recycling itself, record the valid rows selected on each pass and the random state when sampling starts. Fixing the integer alone cannot isolate these two effects.

### 3. Follow five initial coordinate sets to five structures

`diffusion_module.py` L65–102 generates T+1 endpoints. For u=i/T, cᵢ=σdata·[(1−u)s_max^(1/p)+u s_min^(1/p)]^p. L490–536 initialize `[B,S,A,3]` from c₀·N(0,I) and precompute a fixed pair condition. At each step the model recomputes the single condition that carries the noise level. For the fixed pair information, it needs to store either the conditioned z or the per-layer biases. See L180–200 and 263–285.

L402–440 apply the following update between successive endpoints. Let d=σdata, D be the current denoiser output, and v the update predicted by the atom decoder.

```text
γ = γ₀  if cᵢ₊₁ > γmin, otherwise 0
t = (1 + γ)cᵢ
x̃ = random_rigid_augmentation(x) + noise_scale · √(t² − cᵢ²) · ε
D = d²x̃/(d²+t²) + dt·v/√(d²+t²)
x_next = x̃ + step_scale · (cᵢ₊₁−t) · (x̃−D)/t
```

The network at L287–341 first masks the input atoms, encodes local atoms using x̃/√(d²+t²), and computes v through the token Transformer and atom decoder. Noise conditioning uses Fourier features of 0.25·log(t/d), as shown in `core/model/layers/diffusion_conditioning.py` L143–154. Here d=16 sets the data scale. A separate parameter γmin controls when the sampler adds extra noise. Its base value is 1.0 in `config/model_config.py` L39 and 391–402. Neither scalar provides evidence for a token-refiner gate in another model.

### 4. Count the work, then inspect the scores

Consider one query with two distinct model seeds, five trajectories per seed, r=3, and T=200. All standard trajectories finish successfully with no extra sampling branch.

| Quantity | Calculation | Result |
|---|---|---|
| Total trunk passes | 2×(3+1) | 8 |
| Output candidates | 2×5 | 10 |
| Batched denoiser calls inside the sampler | 2×200 | 400 |
| Denoising steps summed over individual trajectories | 2×5×200 | 2,000 |

These counts do not translate directly into seconds. The five trajectories share a trunk output and fixed conditions. Memory, kernels, and chunking affect batched execution. Optional resampling in `diffusion_module.py` L529–587 adds calls near the end. Chunking partitions a computation without adding recycling depth.

`runner.py` L901–931 and `core/metrics/aggregate_confidence_ranking.py` L33–109 extract confidence scores from logits. The output callback in `core/runners/writer.py` L191–274 and 303–337 writes structures and summary JSON files by query, seed, and sample number starting at 1. Optional full files include pLDDT, PDE, and PAE. On resume, `entry_points/experiment_runner.py` L762–797 considers a seed complete if structure files exist for all of its samples. Evaluation requires a separate check that the score files are complete.

**Report validation model selection and deployment ranking separately.** For each target, `core/metrics/model_selection.py` L74–122 selects the candidate with the lowest global predicted distance error as top-1. It also finds the best observed value across candidates for each ground-truth metric, then weights the two results equally. Suppose the three candidates have true lDDT scores of 0.60, 0.80, and 0.70, and confidence selects the first one. Top-1 is 0.60, best-of-3 is 0.80, and the combined metric is 0.70. True lDDT is unavailable at deployment. Model comparisons should specify the candidate budget, ranking rule, failure rate, and runtime cost.

## Source verification checklist

These are test entry points in the repository and suggested observations. The tests were not rerun here.

| Entry point relative to openfold3/tests | What it checks | What to inspect separately |
|---|---|---|
| `test_of3_model.py::TestOF3Model::test_shape_small_fp32` | Shapes for a small model during training with a backward pass and evaluation with ground truth | Gradient flags on each trunk pass. At the PairFormer stack entrance, record False, False, True for the three passes |
| `test_embedders.py::TestMSAModuleEmbedder::test_msa_module_embedder_shape_and_sampling` | MSA embedding and sampling branches | Whether selected row identities and masks change |
| `test_diffusion_module.py::TestDiffusionModule::test_cached_matches_uncached` | Agreement of cached and direct paths for the same input | Rebuild caches after changing model weights or masks |
| `test_diffusion_module.py::TestSampleDiffusion::test_prepare_cache_called_once_per_rollout` | How often one sampling call constructs the cache | Count batched denoiser calls and steps summed over trajectories |
| `test_model_runner.py::test_test_mode_uses_ema_weights` | Switching to EMA weights for testing and restoring the originals afterward | Which checkpoint deployment actually loads |
| `test_model_runner.py::test_oom_exception_handling` | Whether another query can proceed after a simulated out-of-memory error | Peak GPU memory, elapsed time, and file completeness on real hardware |
