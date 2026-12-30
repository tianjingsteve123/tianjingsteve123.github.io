const inferenceLessons = [
  {
    id: 'kv',
    title: 'KV cache per request',
    subtitle: 'Two models accept the same 8K prompt. One needs four times the KV memory, leaving room for fewer requests at once.',
    concept: 'In an autoregressive Transformer, later positions can reuse keys and values from earlier ones. With standard full attention, the KV cache for one sequence takes 2 × layers × cached tokens × KV heads × head dimension × bytes per element. In grouped-query attention (GQA), several query heads can share one KV head. Count KV heads, even if the model lists more query heads. Every new token adds one position’s keys and values at each layer.',
    procedure: 'Use Python 3 to compare 8 and 32 KV heads, then double the context length. Look up num_hidden_layers, num_key_value_heads and head_dim in a real model’s config.json. If head_dim is absent, check how the architecture defines it. This estimate assumes a single, unquantized KV cache with full attention. It excludes weights, activations, page rounding and sharding across devices.',
    check: 'With 32 layers, 8 KV heads, 128 dimensions per head and BF16 storage, each token takes 128 KiB. At 8,192 tokens that is exactly 1 GiB. Raising the KV head count to 32 while holding everything else fixed brings the total to 4 GiB. To measure incremental use, check occupied slots in the KV pool. A server may preallocate its memory at startup, leaving the process total in nvidia-smi nearly unchanged.',
    code: `# Python 3
layers, dim, element_bytes = 32, 128, 2
for kv_heads, length in [(8, 8192), (8, 16384), (32, 8192)]:
    per_token = 2 * layers * kv_heads * dim * element_bytes
    print(kv_heads, length, per_token // 1024, "KiB/token", per_token * length / 2**30, "GiB")`,
    refs: [['GQA paper', 'https://arxiv.org/abs/2305.13245'], ['KV memory model in the PagedAttention paper', 'https://arxiv.org/abs/2309.06180']]
  },
  {
    id: 'paged',
    title: 'Tracing a PagedAttention block table',
    subtitle: 'One token fills the last slot on a page. Its neighbor in the prompt may live in a distant block of GPU memory.',
    concept: 'The KV cache is divided into blocks of B tokens. Each request has a table mapping logical blocks to physical blocks. For token position t, the kernel looks up logical block t // B and reads offset t % B in the corresponding physical block. As the request grows, it can take another free block without moving the existing ones. Causal attention can still access the full valid history.',
    procedure: 'Set the block size to 16 tokens and assign physical blocks 7 and 2 to a 17-token request. Trace its last two tokens in the code, then try lengths of 16, 17, 31, 32 and 33. Compare the capacity allocated on demand with reserving 64 slots per request.',
    check: 'At 17 tokens, two pages provide 32 slots, leaving 15 unused on the last page. Token 16, at index 15, sits in block 7 at offset 15. Index 16 moves to block 2 at offset 0. At 32 tokens both pages are full. Token 33 requires a third page. Slot savings alone cannot predict decoding latency.',
    code: `# Python 3
B = 16
table = [7, 2, 9]
for t in (15, 16):
    logical, offset = divmod(t, B)
    print(t, "physical block", table[logical], "offset", offset)
for n in (16, 17, 31, 32, 33):
    pages = (n + B - 1) // B
    print(n, pages, "pages;", pages * B - n, "unused slots")`,
    refs: [['vLLM and PagedAttention paper', 'https://arxiv.org/abs/2309.06180']]
  },
  {
    id: 'radix',
    title: 'Testing RadixAttention with shared prompts',
    subtitle: 'Two requests start with the same long prompt. The server can reuse the part it already has in the cache.',
    concept: 'SGLang uses a radix tree keyed by token prefixes to track where it stores their keys and values. A new request reuses the longest available matching prefix and runs prefill only on the remaining suffix. Decoding still processes each new token and reads the visible history. Reuse depends on the actual tokens the model receives. Templates, whitespace and tokenization can all change where two prompts diverge.',
    procedure: 'Start SGLang v1.0.0 as described in “Benchmarking SGLang.” Send the three requests below in order to the same idle server. The first fills the cache, the second shares its long prefix and the third starts with a different word. Restart with the same settings plus --disable-radix-cache and repeat the sequence. Compare cached_tokens from the native API and time to first token. Account for extra warm-up on the first request in each run.',
    check: 'With default settings, the second request should reuse many tokens and the third far fewer. A few shared tokens, such as the beginning-of-sequence token, may still match. Disabling the cache should eliminate reuse. Check the measured counts because the usable prefix, treatment of the final position and page alignment can all limit hits. If the second request also misses, check routing, input templates and any evictions between requests.',
    code: `# Python 3. Start the local SGLang server first.
import json, urllib.request
prefix = "A request enters the inference server. " * 90
for prompt in (prefix + "Explain A.", prefix + "Explain B.", "Different. " + prefix + "Explain B."):
    data = {"text": prompt, "sampling_params": {"temperature": 0, "max_new_tokens": 1}}
    req = urllib.request.Request("http://127.0.0.1:30000/generate",
        data=json.dumps(data).encode(), headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req) as response:
        meta = json.load(response)["meta_info"]
    print("prompt", meta.get("prompt_tokens"), "cached", meta.get("cached_tokens"))`,
    refs: [['SGLang / RadixAttention · NeurIPS 2024', 'https://proceedings.neurips.cc/paper_files/paper/2024/hash/724be4472168f31ba1c9ac630f15dec8-Abstract-Conference.html'], ['RadixCache source · v1.0.0', 'https://github.com/sgl-project/sglang/blob/v1.0.0/python/sglang/srt/mem_cache/radix_cache.py']]
  },
  {
    id: 'batch',
    title: 'Continuous batching, step by step',
    subtitle: 'One request finishes early. A waiting request could take its place before the longest reply is ready.',
    concept: 'Continuous batching lets the scheduler change the batch after each model iteration. It can reclaim slots from finished requests and admit new ones. A live server also has to budget for prefill, available KV capacity and tokens per iteration, subject to its scheduling policy. Higher concurrency can spread weight reads across more requests, though queueing can increase latency for individual users.',
    procedure: 'Simulate three requests that have already arrived. They need 1, 4 and 2 decode steps, respectively, and the batch holds two requests. Compare admitting new work only when the entire batch finishes with filling open slots after each step. Then benchmark a server at concurrency levels of 1, 4 and 16 with identical input and output lengths. Track aggregate output tokens per second alongside high percentiles of time to first token (TTFT) and inter-token latency (ITL).',
    check: 'Fixed batches take six iterations in this simulation. Refilling after each step takes four. The model assumes equal iteration times and ignores prefill, so 6/4 is a modeled ratio. Actual GPU speedup requires measurement. When higher concurrency stops improving throughput but tail latency keeps rising, the workload has passed the knee of its throughput curve.',
    code: `# Python 3
from collections import deque
jobs = [1, 4, 2]
waiting, active, step = deque(jobs), [], 0
while waiting or active:
    while waiting and len(active) < 2:
        active.append(waiting.popleft())
    step += 1
    active = [remaining - 1 for remaining in active if remaining > 1]
print("continuous", step, "fixed", sum(max(jobs[i:i+2]) for i in range(0, len(jobs), 2)))`,
    refs: [['Orca · Iteration-level scheduling, OSDI 2022', 'https://www.usenix.org/conference/osdi22/presentation/yu']]
  },
  {
    id: 'pd',
    title: 'The cost of separating prefill and decode',
    subtitle: 'When separate GPU pools handle prefill and decode, the KV data has to move between them. How long will the transfer take?',
    concept: 'Prefill processes prompt tokens in parallel, often turning a long prompt into large matrix operations. At low concurrency, token-by-token decoding often spends much of its time reading weights and the KV cache. Separate worker pools can use different degrees of parallelism and shield decode from interference by long prompts. The costs include transferring KV data, allocating slots at the destination, routing requests and queueing in both pools.',
    procedure: 'Use the 1 GiB cache from the earlier example to estimate the minimum time for a full handoff at two effective bandwidths. With two device pools, record bytes per request, transfer start and end times, both queues and arrival times for the first two tokens. Compare against a colocated deployment with the same total GPU count, request arrival rate and length distribution. End-to-end gains depend on how much transfer overlaps with computation.',
    check: 'At 25 GiB/s and 100 GiB/s, an ideal full transfer takes 40 ms and 10 ms, respectively. If you measure 25 GiB/s but see only 5 ms of added latency, check for a partial shard transfer, KV reuse or overlap with compute. If the decode queue shrinks while handoff slows, compare p95 TTFT and ITL together. Hold service targets fixed. Compute goodput by dividing the number of requests meeting both latency targets by the measurement duration in seconds. Then compare resource cost per qualifying request.',
    code: `# Python 3. Bandwidth in GiB/s after protocol overhead.
payload_bytes = 2**30
for gib_per_second in (25, 100):
    milliseconds = 1000 * payload_bytes / (gib_per_second * 2**30)
    print(gib_per_second, "GiB/s ->", milliseconds, "ms")`,
    refs: [['DistServe paper', 'https://arxiv.org/abs/2401.09670'], ['SGLang prefill/decode disaggregation and KV transfer · v1.0.0', 'https://github.com/sgl-project/sglang/blob/v1.0.0/docs/docs/advanced_features/pd_disaggregation.mdx']]
  },
  {
    id: 'tier',
    title: 'Restore the KV cache or recompute it?',
    subtitle: 'A document has fallen out of the GPU cache. Is it faster to restore 512 MiB from host memory or process the prompt again?',
    concept: 'HiCache distributes cached prefix keys and values across GPU memory, host memory and optional external storage. A hit in a slower tier requires locating, retrieving and placing the data. Restoring it saves time only if the skipped prefill costs more. Frequent reuse can amortize the cost of writing a popular prefix. Rarely reused prefixes can consume bandwidth and cache space for little return.',
    procedure: 'Substitute your measured payload size, sustained bandwidth, fixed overhead and cold prefill time into the example. Test three cases on a running server with the same token prefix. Start with a GPU hit, then a hit only in a lower tier, then a fully cold recomputation. Record tokens served by each tier, bytes transferred and TTFT. Use cache statistics to verify eviction from the faster tier before attributing a hit to a slower one.',
    check: 'Restoring 512 MiB over a 16 GiB/s link ideally takes 31.25 ms. Adding 4 ms of fixed overhead brings that to 35.25 ms. Compared with a 60 ms cold prefill, restoration saves 24.75 ms. Compared with a 20 ms prefill, it costs an extra 15.25 ms. This example assumes no overlap. Check queueing, contention and prefetching in actual runs.',
    code: `# Python 3
restore_ms = 1000 * 0.5 / 16 + 4
for recompute_ms in (20, 60):
    print("restore", restore_ms, "ms; saved", recompute_ms - restore_ms, "ms")`,
    refs: [['SGLang · HiCache design and cache hits by tier', 'https://www.sglang.io/blog/hicache']]
  },
  {
    id: 'speculate',
    title: 'When does speculative decoding pay off?',
    subtitle: 'How can a fast draft model slow down generation?',
    concept: 'A draft model proposes several tokens. The target model verifies multiple positions in one forward pass. Classic exact speculative sampling uses both models’ probabilities to accept or correct proposals, preserving the target distribution. With random sampling, the same seed can still produce different token sequences. Once the target rejects a proposal, the remaining draft suffix can no longer be reused.',
    procedure: 'Start with a three-token draft. Assume each position is accepted independently with probability a and ignore end-of-sequence tokens. The expected number of tokens committed per round is 1 + a + a² + a³. Allow 25 ms for drafting and verification together and 12 ms for one target-only step. Compare a = 0.8 with a = 0.2. For a real benchmark, hold the task and load fixed. Measure the distribution of accepted lengths, time per round, output tokens per second and p95 ITL.',
    check: 'At a = 0.8, expect 2.952 tokens per round, or about 8.47 ms/token. At a = 0.2, expect 1.248 tokens and about 20.03 ms/token. The first beats the 12 ms/token baseline, while the second is slower. If measurements differ, replace the independence assumption with the observed average, calculated as total committed tokens divided by verification rounds.',
    code: `# Python 3. Assume no early stopping in any round.
for a in (0.8, 0.2):
    committed = sum(a**j for j in range(4))
    print("per round", round(committed, 3), "tokens;", round(25 / committed, 2), "ms/token")`,
    refs: [['Leviathan et al. · Exact speculative decoding, ICML 2023', 'https://proceedings.mlr.press/v202/leviathan23a']]
  },
  {
    id: 'serve',
    title: 'Benchmarking SGLang',
    subtitle: 'A single reply tells you the server works. A repeatable run of 80 requests gives you a baseline for latency and throughput.',
    concept: 'Pin the server, model and benchmark client versions. Fix concurrency, the request length distribution and the random seed. Time to first token (TTFT) runs from sending a request to receiving its first token. Inter-token latency (ITL) measures the interval between consecutive token arrivals. Time per output token (TPOT) averages these intervals for one request after its first token. Measure aggregate output throughput over the entire benchmark window. One user’s average latency cannot tell you the server’s throughput.',
    procedure: 'Use Linux with an NVIDIA GPU and a CUDA 13-compatible driver. In terminal A, create the environment and serve the small model. In terminal B, activate the same environment, query /v1/models and run the benchmark. Record the GPU, driver, SGLang version and model revision. Pin the same model snapshot for repeat runs. Compare concurrency levels of 1, 4 and 16 with all other settings fixed. Warm up each level separately and repeat each test at least three times.',
    check: 'Confirm that /v1/models lists the intended model and that all 80 requests succeed. Check the report for output tokens per second, TTFT and ITL. Base throughput claims on measured runs. If you see “No module named”, verify that both terminals use the same interpreter and SGLang v1.0.0. For a connection failure, check whether the model has finished loading. On a 16 GB GPU, start with concurrency 1. Once the weights fit, verify that the server can sustain the target concurrency.',
    code: `# Terminal A. Install uv first.
uv venv --python 3.12
source .venv/bin/activate
uv pip install --prerelease=allow 'sglang==1.0.0'
sglang serve Qwen/Qwen3-0.6B --host 127.0.0.1 --port 30000

# Terminal B. Change to the directory containing .venv.
source .venv/bin/activate
curl -fsS http://127.0.0.1:30000/v1/models
python -m sglang.benchmark.serving --backend sglang --port 30000 --dataset-name random --random-input-len 256 --random-output-len 32 --random-range-ratio 0 --max-concurrency 16 --num-prompts 80 --seed 42 --output-file baseline.jsonl`,
    refs: [['Quickstart and requirements · v1.0.0', 'https://github.com/sgl-project/sglang/blob/v1.0.0/docs/docs/get-started/quickstart.mdx'], ['Serving benchmarks and profiling · v1.0.0', 'https://github.com/sgl-project/sglang/blob/v1.0.0/docs/docs/developer_guide/benchmark_and_profiling.mdx'], ['Benchmark client source · v1.0.0', 'https://github.com/sgl-project/sglang/blob/v1.0.0/python/sglang/benchmark/serving.py']]
  }
];
