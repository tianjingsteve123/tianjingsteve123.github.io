// V1 source walkthroughs, Ray case studies and SGLang upgrades.
const inferenceCourses = {
  "engine": [
    {
      "title": "From a chat request to the first token",
      "lead": "The first event in a chat stream can arrive before there’s a word to read. Which event tells you when the first text appeared?",
      "body": [
        "The chat handler turns your messages into a prompt. For ordinary text generation, it passes the model inputs and a request ID to AsyncLLM. The engine schedules your request alongside the others. During prefill, the model reads the prompt and caches the attention keys and values. The sampler uses the scores at the final prompt position to pick the first output token.",
        "A background task routes the result back to your stream. The server decodes token IDs into text, but the first event might carry only a role. Several tokens can also arrive together. Time the first visible text at the client, then use the server trace to see how much time went to queueing and how much to model execution."
      ],
      "trace": "serving.py → create_chat_completion → AsyncLLM.generate → EngineCore.step → chat_completion_stream_generator",
      "refs": [
        [
          "Chat handler",
          "https://github.com/vllm-project/vllm/blob/v0.35.0/vllm/entrypoints/openai/chat_completion/serving.py#L316-L441"
        ],
        [
          "Request stream",
          "https://github.com/vllm-project/vllm/blob/v0.35.0/vllm/v1/engine/async_llm.py#L753-L818"
        ],
        [
          "Engine step",
          "https://github.com/vllm-project/vllm/blob/v0.35.0/vllm/v1/engine/core.py#L710-L740"
        ],
        [
          "Watch · State of vLLM · 30:29",
          "https://www.youtube.com/watch?v=ha-Tp0-SNoA"
        ],
        [
          "vLLM quickstart",
          "https://github.com/vllm-project/vllm/blob/v0.35.0/docs/getting_started/quickstart.md#online-serving"
        ]
      ],
      "tasktitle": "Time the first visible text",
      "task": "The clock starts at submission. Each event gives elapsed milliseconds, a request ID and a text fragment. Find A’s first visible text and the mean gap between its text updates.",
      "code": "events = [(8, \"A\", \"\"), (18, \"B\", \"Hi\"),\n          (64, \"A\", \"Good\"), (80, \"A\", \" morning\"),\n          (104, \"A\", \"!\")]\ntimes = [ms for ms, key, text in events if key == \"A\" and text]\ngaps = [b - a for a, b in zip(times, times[1:])]\nprint(times[0], sum(gaps) / len(gaps))",
      "check": "The result is 64 and 20.0 ms. A’s first event carries no text. Its next three updates arrive at 64, 80 and 104 ms, with gaps of 16 and 24 ms. Counting these events alone cannot tell you the token rate.",
      "extra": {
        "title": "Optional · Stream from a local GPU",
        "label": "Shell · vLLM 0.35.0",
        "text": "With vLLM installed on a supported GPU host, run the first command in one terminal. The server downloads the model on first use. When it is ready, run the remaining commands in another terminal on the same host.",
        "code": "vllm serve Qwen/Qwen2.5-1.5B-Instruct --host 127.0.0.1\n# Second terminal\ncurl -fsS http://127.0.0.1:8000/v1/models\ncurl -fsSN http://127.0.0.1:8000/v1/chat/completions \\\n  -H 'Content-Type: application/json' \\\n  -d '{\"model\":\"Qwen/Qwen2.5-1.5B-Instruct\",\"messages\":[{\"role\":\"user\",\"content\":\"Name two planets.\"}],\"max_tokens\":24,\"stream\":true}'",
        "result": "Find the first nonempty content field in the stream. Ignore role announcements when measuring first visible text."
      }
    },
    {
      "title": "Continuous batching and chunked prefill",
      "lead": "Two users are already getting replies when a 13-token prompt arrives. How much of it can the scheduler fit into the next step?",
      "body": [
        "Continuous batching lets requests join and leave between engine steps. At each step the scheduler checks how many tokens each request still needs to process. A request generating text typically needs one new token position. A newly arrived prompt may need thousands. Both draw on a token budget that limits the work in one iteration.",
        "With chunked prefill, a long prompt can use the space left after ongoing decode work. In a simple configuration, max_num_batched_tokens sets the input budget. Increasing it can move more prompt tokens through each step, but longer steps may slow the stream for someone already reading an answer. Track both first-token latency and gaps during generation."
      ],
      "trace": "scheduler.py → Scheduler.schedule → running requests → waiting requests → num_scheduled_tokens",
      "refs": [
        [
          "Step budget",
          "https://github.com/vllm-project/vllm/blob/v0.35.0/vllm/v1/core/sched/scheduler.py#L735-L817"
        ],
        [
          "Prompt chunk size",
          "https://github.com/vllm-project/vllm/blob/v0.35.0/vllm/v1/core/sched/scheduler.py#L1406-L1421"
        ],
        [
          "Tuning guide",
          "https://github.com/vllm-project/vllm/blob/v0.35.0/docs/configuration/optimization.md#L87-L108"
        ]
      ],
      "tasktitle": "Fit a prompt into two steps",
      "task": "Give each active decoder one slot per step. One decoder finishes after the first step. How much of a 13-token prompt fits each time? Assume enough cache space and no other limits.",
      "code": "budget, remaining = 8, 13\nfor step, decoders in enumerate([2, 1], start=1):\n    chunk = min(remaining, budget - decoders)\n    remaining -= chunk\n    print(step, chunk, remaining)",
      "check": "Step 1 prints 1 6 7. Two decoders leave six slots for prefill. Step 2 prints 2 7 0. The single remaining decoder leaves exactly enough room to finish the prompt."
    },
    {
      "title": "PagedAttention and the KV block table",
      "lead": "The block table reads 7, 2, 9. With four slots per block, where does the tenth token go?",
      "body": [
        "Attention reuses the keys and values computed for earlier tokens. Reserving room for every request’s maximum length would leave much of that memory idle when answers are short. PagedAttention divides the key and value (KV) cache into fixed-size blocks. A request can grow by taking another available block from a shared pool.",
        "The block table lists physical block IDs in the order the request needs them. On a single device, divide a token’s position by the block size. The quotient selects a table entry and the remainder gives the offset within that block. Even when two consecutive blocks sit far apart, the model still sees the tokens in sequence."
      ],
      "trace": "KVCacheManager.allocate_slots → BlockPool.get_new_blocks → BlockTables.compute_slot_mappings",
      "refs": [
        [
          "Allocate cache slots",
          "https://github.com/vllm-project/vllm/blob/v0.35.0/vllm/v1/core/kv_cache_manager.py#L639-L674"
        ],
        [
          "Block pool",
          "https://github.com/vllm-project/vllm/blob/v0.35.0/vllm/v1/core/block_pool.py#L681-L721"
        ],
        [
          "Slot mapping",
          "https://github.com/vllm-project/vllm/blob/v0.35.0/vllm/v1/worker/gpu/block_table.py#L399-L432"
        ]
      ],
      "tasktitle": "Locate the tenth token",
      "task": "Use four slots per block and a block table of 7, 2 and 9. Find the number of blocks in use, the unused slots and the physical slot of the last token. Positions start at zero.",
      "code": "size, count = 4, 10\ntable = [7, 2, 9]\nblocks = (count + size - 1) // size\nunused = blocks * size - count\nindex, offset = divmod(count - 1, size)\nslot = table[index] * size + offset\nprint(blocks, unused, slot)",
      "check": "The result is 3 2 37. Ten tokens occupy three blocks with two slots left over. Position 9 selects table entry 2, which points to physical block 9. Its second slot is 9 × 4 + 1 = 37."
    },
    {
      "title": "Prefix caching and isolation",
      "lead": "An eight-token prompt exactly matches the cache. Appending one more token can double the amount of work the server skips.",
      "body": [
        "When two requests begin with the same tokens, vLLM can reuse complete KV blocks from the first prompt. Each block’s cache key includes its token IDs and the preceding block’s hash. A difference early in a conversation changes the keys downstream. A server can also assign a distinct cache salt to each trusted group. The salt enters the first block’s key and carries through the chain.",
        "Even an exact repeat needs a fresh calculation at the final prompt position to produce the next token’s scores. With full-block reuse, that can mean recomputing a whole block. Append one token and the old final block may become fully reusable."
      ],
      "trace": "hash_block_tokens → KVCacheManager.get_computed_blocks → Request.get_max_cache_hit_length → find_longest_cache_hit",
      "refs": [
        [
          "Cache salt",
          "https://github.com/vllm-project/vllm/blob/v0.35.0/vllm/v1/core/kv_cache_utils.py#L693-L710"
        ],
        [
          "Block keys",
          "https://github.com/vllm-project/vllm/blob/v0.35.0/vllm/v1/core/kv_cache_utils.py#L747-L777"
        ],
        [
          "Reuse limit",
          "https://github.com/vllm-project/vllm/blob/v0.35.0/vllm/v1/core/kv_cache_manager.py#L315-L356"
        ]
      ],
      "tasktitle": "Predict three cache hits",
      "task": "An eight-token prefix is cached for group A in four-token blocks. Compare an extension, an exact repeat and a request from group B. This exercise compares token sequences directly.",
      "code": "cached = list(range(8))\ndef hits(prompt, group):\n    if group != \"A\":\n        return 0\n    end = 0\n    for stop in range(4, len(prompt), 4):\n        if prompt[:stop] != cached[:stop]:\n            break\n        end = stop\n    return end\nlonger = cached + [8]\nprint(hits(longer, \"A\"), hits(cached, \"A\"), hits(longer, \"B\"))",
      "check": "The result is 8 4 0 reused tokens. The ninth position lets A reuse both blocks. For eight tokens, the seven-token upper bound admits only one full block. B’s different salt prevents reuse across groups."
    },
    {
      "title": "The worker, model runner and sampler",
      "lead": "Two prompts of three and two tokens share one forward pass. Which rows of scores belong to the two replies?",
      "body": [
        "The worker hands a scheduled batch to the model runner. The runner packs token positions from several requests into a single input. When two ordinary prompts finish prefill together, each needs one prediction. The runner selects the hidden state at each prompt’s last position and computes logits, one score per vocabulary entry.",
        "The sampler applies the decoding rules for each request. For example, a grammar can rule out tokens that would break a JSON response. Greedy decoding chooses the highest remaining score. Random sampling can produce a different result from the same scores. Follow the selected token IDs back to their requests before decoding them into text."
      ],
      "trace": "Worker.execute_model → GPUModelRunner.execute_model → GPUModelRunner.sample_tokens → sample → Sampler.__call__",
      "refs": [
        [
          "Worker handoff",
          "https://github.com/vllm-project/vllm/blob/v0.35.0/vllm/v1/worker/gpu_worker.py#L1518-L1566"
        ],
        [
          "Logits and masks",
          "https://github.com/vllm-project/vllm/blob/v0.35.0/vllm/v1/worker/gpu/model_runner.py#L1739-L1790"
        ],
        [
          "Sampling rules",
          "https://github.com/vllm-project/vllm/blob/v0.35.0/vllm/v1/worker/gpu/sample/sampler.py#L223-L275"
        ]
      ],
      "tasktitle": "Choose a token for each prompt",
      "task": "Pack prompts of lengths three and two. Use the toy scores for each prompt’s final row. Which token IDs win before and after you exclude token 1 for the first request?",
      "code": "from itertools import accumulate\nrows = [end - 1 for end in accumulate([3, 2])]\nscores = {2: [1, 5, 3], 4: [4, 0, 2]}\ndef greedy(row):\n    return max(range(len(row)), key=row.__getitem__)\nprint(rows, [greedy(scores[r]) for r in rows])\nscores[rows[0]][1] = float(\"-inf\")\nprint([greedy(scores[r]) for r in rows])",
      "check": "Rows [2, 4] yield token IDs [1, 0]. Masking token 1 in row 2 changes the pair to [2, 0]. The first request now picks the score of 3. The second request still picks the score of 4."
    },
    {
      "title": "CUDA graph replay and eager fallback",
      "lead": "A batch can use a larger CUDA graph if you pad it. What happens when even the largest graph is too small?",
      "body": [
        "Each decode step launches many small GPU kernels. A CUDA graph records a sequence of launches so the CPU can submit it again with less overhead. Replay needs compatible shapes and stable buffer addresses. For a mixed batch of five tokens, a runner with compatible capture sizes of four and eight can pad the input to eight.",
        "For uniform decode, V1 first looks for a graph that matches the query length and holds enough requests. It then considers graphs keyed by token count. The runner can replay a full graph, replay selected pieces or fall back to eager execution if none fits. Before adding another capture size, measure padding, graph memory and latency after warmup."
      ],
      "trace": "cudagraph_utils.py → CudaGraphManager.dispatch → _is_compatible → BatchExecutionDescriptor.cg_mode → model_runner.py",
      "refs": [
        [
          "Graph compatibility",
          "https://github.com/vllm-project/vllm/blob/v0.35.0/vllm/v1/worker/gpu/cudagraph_utils.py#L106-L133"
        ],
        [
          "Dispatch and replay",
          "https://github.com/vllm-project/vllm/blob/v0.35.0/vllm/v1/worker/gpu/cudagraph_utils.py#L553-L612"
        ],
        [
          "Model runner",
          "https://github.com/vllm-project/vllm/blob/v0.35.0/vllm/v1/worker/gpu/model_runner.py#L2172-L2219"
        ]
      ],
      "tasktitle": "Count the padding",
      "task": "Assume mixed batches and compatible graphs at the listed token counts. Count extra token slots on replay and list the batch sizes that fall back. How much does adding a size of 12 save?",
      "code": "batches = [3, 5, 8, 9, 17]\nfor sizes in [(4, 8, 16), (4, 8, 12, 16)]:\n    padding, fallback = 0, []\n    for n in batches:\n        size = next((s for s in sizes if s >= n), None)\n        if size is None:\n            fallback.append(n)\n        else:\n            padding += size - n\n    print(padding, fallback)",
      "check": "The two runs print 11 [17] and 7 [17]. Only the nine-token batch changes. It now uses 12 slots instead of 16, saving four. Timing the two configurations would tell you whether those savings justify a larger graph cache."
    },
    {
      "title": "Split the model or replicate it?",
      "lead": "Eight GPUs each have 32 GiB left for weights. How many copies of a dense model can they hold?",
      "body": [
        "Tensor parallelism (TP) divides operations within a layer across GPUs. The workers exchange partial results as the model runs, so link speed matters at every layer. Pipeline parallelism (PP) assigns groups of layers to successive stages. Activations cross stage boundaries, and a stage can sit idle while it waits for work.",
        "Data parallelism (DP) gives each replica its own copy of the dense model and routes different requests to each. With prefill context parallelism set to one, multiply TP by PP to get the GPU count per replica, then divide the available GPUs by that number. Check the busiest GPU’s memory use, allowing for uneven layers, runtime buffers and the KV cache."
      ],
      "trace": "parallel.py → ParallelConfig.__post_init__ → world_size → world_size_across_dp",
      "refs": [
        [
          "Parallel serving",
          "https://github.com/vllm-project/vllm/blob/v0.35.0/docs/serving/parallelism_scaling.md"
        ],
        [
          "Data parallel deployment",
          "https://github.com/vllm-project/vllm/blob/v0.35.0/docs/serving/data_parallel_deployment.md"
        ],
        [
          "Worker counts",
          "https://github.com/vllm-project/vllm/blob/v0.35.0/vllm/config/parallel.py#L1193-L1203"
        ]
      ],
      "tasktitle": "Fit 96 GiB of weights",
      "task": "Eight GPUs each have 32 GiB available for weights after other reservations. Assume even sharding and no duplicated weights. Which layouts fit, and which support the most replicas?",
      "code": "gpus, weights, budget = 8, 96, 32\nfor tp, pp in [(2, 1), (4, 1), (2, 2), (4, 2)]:\n    group = tp * pp\n    per_gpu = weights / group\n    replicas = gpus // group if per_gpu <= budget else 0\n    print(tp, pp, per_gpu, replicas)",
      "check": "TP 2 with PP 1 needs 48 GiB per GPU and fails. Both 4 × 1 and 2 × 2 use 24 GiB per GPU and allow two replicas. The 4 × 2 layout uses 12 GiB per GPU and allows one. Compare communication time to break the tie."
    },
    {
      "title": "Which draft tokens survive verification?",
      "lead": "The proposer drafts three tokens. A single verification step can return more than three.",
      "body": [
        "A fast proposer drafts several tokens. The target model scores the proposed continuation in one pass. With standard greedy verification, keep matching tokens up to the first mismatch, emit the target’s choice there, then discard the rest. Later predictions depended on a prefix that just changed. If every token matches, the target can supply one bonus token.",
        "Under standard token-by-token rejection sampling, each proposed token is accepted with probability min(1, target probability / draft probability). On rejection, the replacement comes from the normalized positive difference between the target and draft distributions. To judge a longer draft, compare tokens emitted per verification with the time spent proposing and verifying them at the same load."
      ],
      "trace": "rejection_sampler.py → RejectionSampler._verify → rejection_sample → _rejection_kernel → accepted_length",
      "refs": [
        [
          "Acceptance metrics",
          "https://github.com/vllm-project/vllm/blob/v0.35.0/docs/features/speculative_decoding/acceptance_metrics.md"
        ],
        [
          "Verification",
          "https://github.com/vllm-project/vllm/blob/v0.35.0/vllm/v1/worker/gpu/spec_decode/rejection_sampler.py#L263-L316"
        ],
        [
          "Acceptance rule",
          "https://github.com/vllm-project/vllm/blob/v0.35.0/vllm/v1/worker/gpu/spec_decode/rejection_sampler_utils.py#L612-L755"
        ]
      ],
      "tasktitle": "Find the first disagreement",
      "task": "Treat each letter as one token. For each three-token draft, the target string gives three greedy predictions and a possible bonus. Predict the accepted prefix length and the output.",
      "code": "cases = [(\"ABC\", \"ABXD\"), (\"ABC\", \"ABCD\"), (\"ABC\", \"XBCD\")]\ntotal = 0\nfor draft, target in cases:\n    k = 0\n    while k < len(draft) and draft[k] == target[k]:\n        k += 1\n    output = draft[:k] + target[k]\n    total += len(output)\n    print(k, output)\nprint(total, len(cases))",
      "check": "The results are 2 ABX, 3 ABCD and 0 X. Five of nine proposals survive, an acceptance rate of 55.6%. Two corrections and one bonus bring the mean to 8 / 3 ≈ 2.67 tokens per verification. In the last case, replacing A with X invalidates the rest of the draft."
    },
    {
      "title": "From token timings to goodput",
      "lead": "Three requests finish in two seconds. How many per second meet both latency targets?",
      "body": [
        "Client time to first token (TTFT) runs from sending a request to receiving its first token. Inter-token latency (ITL) measures successive gaps. Streaming clients may receive several tokens in one chunk, so observed gaps can reflect buffering. For a request with multiple output tokens, time per output token (TPOT) equals elapsed time after the first token divided by the remaining token count.",
        "Goodput counts successful requests meeting every selected objective per second of benchmark time. In vLLM 0.35.0, the bench serve command accepts goodput thresholds in milliseconds for TTFT, TPOT and end-to-end latency. Inspect ITL percentiles separately. A low average can hide a long pause between two tokens."
      ],
      "trace": "async_request_openai_completions → RequestFuncOutput.ttft and .itl → serve.py → calculate_metrics → request_goodput",
      "refs": [
        [
          "Streaming timestamps",
          "https://github.com/vllm-project/vllm/blob/v0.35.0/vllm/benchmarks/lib/endpoint_request_func.py#L278-L305"
        ],
        [
          "Goodput calculation",
          "https://github.com/vllm-project/vllm/blob/v0.35.0/vllm/benchmarks/serve.py#L676-L716"
        ],
        [
          "CLI thresholds",
          "https://github.com/vllm-project/vllm/blob/v0.35.0/vllm/benchmarks/serve.py#L1945-L1956"
        ],
        [
          "Watch · Production workloads · 36:35",
          "https://www.youtube.com/watch?v=RqKFVTWx_Qo"
        ]
      ],
      "tasktitle": "Score three streams",
      "task": "Each list gives token arrival times in milliseconds since its request began. Assume one token per chunk and three successful requests in two seconds. Apply TTFT ≤ 100 ms and TPOT ≤ 20 ms.",
      "code": "streams = [[80, 85, 120], [110, 120, 130], [90, 120, 150]]\nseconds, good = 2, 0\nfor times in streams:\n    gaps = [b - a for a, b in zip(times, times[1:])]\n    ttft = times[0]\n    tpot = sum(gaps) / len(gaps)\n    good += ttft <= 100 and tpot <= 20\n    print(ttft, gaps, tpot)\nprint(good / seconds)",
      "check": "The first stream passes with an 80 ms TTFT and a 20 ms TPOT, even with a 35 ms gap. The second starts too late at 110 ms. The third averages 30 ms between tokens. Throughput is 1.5 requests/s and goodput is 0.5 requests/s."
    },
    {
      "title": "Capstone · Diagnose a tail latency regression",
      "lead": "The median is flat, but a few requests wait much longer for their first token. Where did the extra time go?",
      "body": [
        "Match slow requests by ID. On the engine clock, measure queue time from arrival in the queue to first scheduling, then prefill from scheduling to the first token. The per-request field time_to_first_token_ms starts at scheduling. Client TTFT includes queueing, transport and frontend work. Compare intervals for the same requests. Subtracting aggregate p99 values can mix different requests.",
        "Test whether a scheduling change increased queue time. Replay the same prompts and arrival times on a warmed server, fixing hardware, model, output lengths and cache state. Alternate the two settings across repeated runs. Save per-request timings, error counts and configuration. If the slow requests consistently wait longer in the queue, preserve the smallest reproducing workload as a regression test."
      ],
      "trace": "stats.py → IterationStats.update_from_events → queued_ts and scheduled_ts → update_from_finished_request → queued_time and prefill_time",
      "refs": [
        [
          "Per-request fields",
          "https://github.com/vllm-project/vllm/blob/v0.35.0/docs/features/per_request_metrics.md"
        ],
        [
          "Engine timestamps",
          "https://github.com/vllm-project/vllm/blob/v0.35.0/vllm/v1/metrics/stats.py#L589-L634"
        ],
        [
          "Cache isolation test",
          "https://github.com/vllm-project/vllm/blob/v0.35.0/tests/benchmarks/test_serve_cli.py#L128-L167"
        ],
        [
          "Watch · Deploying on Azure · 12:19",
          "https://www.youtube.com/watch?v=2L8wUcMq-EU"
        ]
      ],
      "tasktitle": "Catch a slowdown in two requests",
      "task": "Model 100 requests with a fixed 40 ms prefill and zero transport delay. Use nearest-rank p99. A candidate may add at most 10 ms to baseline p99. Verify that the test catches a known regression and passes the fix.",
      "code": "from math import ceil\nfrom statistics import median\ndef p99(values):\n    return sorted(values)[ceil(0.99 * len(values)) - 1]\ndef replay(last_wait):\n    waits = [10] * 98 + [last_wait] * 2\n    return [wait + 40 for wait in waits]\nbase, slow, fixed = map(replay, [10, 90, 15])\nlimit = p99(base) + 10\nfor run in [base, slow, fixed]:\n    print(median(run), p99(run))\nassert p99(slow) > limit\nassert p99(fixed) <= limit",
      "check": "The median stays at 50 ms. The 99th sorted values are 50, 130 and 55 ms. The 60 ms limit catches the regression and accepts the fix. The extra 80 ms comes entirely from queueing in this synthetic trace. A live diagnosis still needs matched request timings."
    }
  ],
  "ray": [
    {
      "title": "Tasks, actors and backpressure",
      "lead": "The tokenizer submits batches faster than the GPU can process them. When should the driver wait?",
      "body": [
        "Ray tasks return references to results. A dependent task can take a reference directly, which lets Ray move the data to the worker that needs it. A Ray actor keeps state across method calls. That makes it a natural place to load model weights once and reuse them for many batches.",
        "If a producer submits work faster than a consumer can finish it, the pending references grow. Use ray.wait to collect a ready result before submitting more work. Watch the number of outstanding batches alongside the memory each batch holds. A count limit alone can hide a single oversized batch."
      ],
      "trace": "remote → ObjectRef → ray.wait → ray.get",
      "refs": [
        [
          "Tasks",
          "https://docs.ray.io/en/latest/ray-core/tasks.html"
        ],
        [
          "Actors",
          "https://docs.ray.io/en/latest/ray-core/actors.html"
        ],
        [
          "Bound pending work",
          "https://docs.ray.io/en/latest/ray-core/patterns/limit-pending-tasks.html"
        ],
        [
          "Watch · Embeddings at Notion · 3:47",
          "https://www.youtube.com/watch?v=RYtEixH7ebQ"
        ]
      ],
      "tasktitle": "Bound a producer queue",
      "task": "A producer submits twelve batches. The driver waits for one completion whenever four batches are outstanding. Count the waits before the final drain and compare caps of two and four.",
      "code": "for limit in (2, 4):\n    pending = waits = 0\n    for _ in range(12):\n        if pending == limit:\n            pending -= 1\n            waits += 1\n        pending += 1\n    print(limit, waits, pending)",
      "check": "The cap of two causes ten waits with two batches left to drain. At four, the driver waits eight times and drains four. This counts completion events, so it cannot predict elapsed time.",
      "extra": {
        "title": "Optional · Run a local Ray job",
        "label": "Python 3.12 · Ray 2.61.0",
        "text": "In a separate Python environment with ray==2.61.0 installed, save this as batches.py and run python batches.py. It starts a local runtime with two CPU slots and counts words in twelve batches.",
        "code": "import ray\n\nray.init(address=\"local\", num_cpus=2, include_dashboard=False)\n\n@ray.remote\ndef tokenize(text):\n    return len(text.split())\n\ntexts = [\"a b\", \"c d e\", \"f\"] * 4\npending = []\ntotal = peak = 0\nfor text in texts:\n    if len(pending) == 4:\n        ready, pending = ray.wait(pending, num_returns=1)\n        total += ray.get(ready[0])\n    pending.append(tokenize.remote(text))\n    peak = max(peak, len(pending))\n\nprint(peak, total + sum(ray.get(pending)))\nray.shutdown()",
        "result": "The peak number of pending references should be 4 and the word count should be 24. Change the limit and verify that the total stays fixed."
      }
    },
    {
      "title": "Recovering a Ray Data pipeline",
      "lead": "A worker fails halfway through writing a block of embeddings. Retrying it may write some rows twice.",
      "body": [
        "Ray Data passes blocks between operators. If the worker holding a block disappears, Ray can retrace the operations that produced it. The experimental lineage feature in Ray 2.61 moves that recovery work into Ray Data’s scheduling and memory limits. This matters when replay would otherwise compete with the live pipeline for memory.",
        "Draw the dependencies before estimating recovery time. A partition-local embedding stage can have a narrow recovery path. A shuffle may draw from many upstream producers. Give each output a stable key so a repeated write cannot create a second copy of a record."
      ],
      "trace": "read partition → tokenize → embed → write by stable row ID",
      "refs": [
        [
          "Ray Data concepts",
          "https://docs.ray.io/en/latest/data/key-concepts.html"
        ],
        [
          "Lineage recovery",
          "https://docs.ray.io/en/latest/data/fault-tolerance.html"
        ],
        [
          "PR #66220",
          "https://github.com/ray-project/ray/pull/66220"
        ],
        [
          "Watch · Ray Dashboard · 14:59",
          "https://www.youtube.com/watch?v=-TpQ3s95O1o"
        ]
      ],
      "tasktitle": "Replay one lost partition",
      "task": "Partition B is replayed after a partial write. Count physical write attempts and unique rows. Change the last value to see how a conflict could pass unnoticed.",
      "code": "attempts = [(\"A1\", 1), (\"B1\", 2), (\"B2\", 3), (\"B1\", 2)]\nrows = {}\nfor key, value in attempts:\n    assert key not in rows or rows[key] == value\n    rows[key] = value\nprint(len(attempts), len(rows))",
      "check": "Four attempts produce three distinct rows. A conflicting replay fails the assertion. A production sink needs an atomic write or deduplication policy to enforce the same rule across workers."
    },
    {
      "title": "Place a sharded model across nodes",
      "lead": "Can a cluster have eight free GPUs and still reject an eight-GPU replica?",
      "body": [
        "Each bundle in a Ray placement group must fit on a single node. A strict spread policy assigns different bundles to different nodes. To place two pipeline stages with four tensor-parallel ranks per stage, first identify the placement pattern required by the backend. Then inspect free GPUs and CPUs on each candidate node.",
        "Ray Serve’s SGLang guide uses one GPU bundle per node for a multi-node replica. The bundled GPUs on that node serve several ranks. The grouping depends on the backend, so check your vLLM executor’s own placement contract before reusing that layout."
      ],
      "trace": "LLMConfig → placement_group_config → bundles → rank placement",
      "refs": [
        [
          "Placement groups",
          "https://docs.ray.io/en/latest/ray-core/scheduling/placement-group.html"
        ],
        [
          "SGLang on Ray",
          "https://docs.ray.io/en/latest/serve/llm/user-guides/sglang.html"
        ],
        [
          "Watch · GPU scheduling at NVIDIA · 24:21",
          "https://www.youtube.com/watch?v=4AmKOKbieus"
        ]
      ],
      "tasktitle": "Find a feasible placement",
      "task": "Compare three sets of free GPU counts. The model requires two separate nodes with four free GPUs each. Assume CPUs and network capacity are sufficient.",
      "code": "for free in ([6, 2], [4, 4], [4, 3, 1]):\n    ready = sum(g >= 4 for g in free)\n    print(free, sum(free), ready >= 2)",
      "check": "All three layouts have eight free GPUs. Only [4, 4] can satisfy both bundles. Another replica with the same layout would need two more sets of four free GPUs."
    },
    {
      "title": "Serve one model through two engines",
      "lead": "Where does Ray Serve hand a request to vLLM or SGLang?",
      "body": [
        "Ray Serve LLM routes requests from an OpenAI-compatible endpoint to model replicas. The default engine is vLLM. The community SGLang integration sets server_cls to SGLangServer. Its engine options and supported endpoints can differ, and Ray describes the integration as early in development.",
        "Start with one replica, a fixed model revision and identical tokenizer settings. Check the rendered prompt and the returned finish reason before timing either server. Distinguish a rejected request at ingress from a long wait for an engine slot. With streaming enabled, record first content separately from the initial response headers."
      ],
      "trace": "LLMConfig → build_openai_app → ingress → replica → engine",
      "refs": [
        [
          "Ray Serve LLM",
          "https://docs.ray.io/en/latest/serve/llm/index.html"
        ],
        [
          "SGLang integration",
          "https://docs.ray.io/en/latest/serve/llm/user-guides/sglang.html"
        ],
        [
          "Watch · Distributed inference · 86:00",
          "https://www.youtube.com/watch?v=Ogj30eUnalM"
        ]
      ],
      "tasktitle": "Compare like-for-like requests",
      "task": "Two mock servers return three results each. Match input token counts and finish reasons by ID before comparing latency. Values are illustrative.",
      "code": "a = {\"x\": (128, \"stop\", 80), \"y\": (64, \"stop\", 45), \"z\": (32, \"stop\", 40)}\nb = {\"x\": (128, \"stop\", 90), \"y\": (66, \"stop\", 44), \"z\": (32, \"length\", 30)}\nfor key, row in a.items():\n    if row[:2] == b[key][:2]:\n        print(key, b[key][2] - row[2])",
      "check": "Only x passes this screen. Its second time is 10 ms longer. For y inspect prompt construction. For z inspect the generation limit. Equal lengths alone cannot establish token identity."
    },
    {
      "title": "Route a conversation to a warm replica",
      "lead": "One replica has the prefix cached. Another can start sooner. How long is the cache hit worth waiting for?",
      "body": [
        "Ray’s alpha KVAwareRouter consumes vLLM block events. It estimates how much of a prompt each replica can reuse, then weighs the remaining prefill against work already in flight. A busy replica with a long matching prefix can finish sooner than an idle one.",
        "Ray 2.61 adds session pinning to this router. With pinning enabled, subsequent turns can stay on an eligible replica until the binding expires. A faster first turn can hide a long wait on the fifth. Compare latency by turn number and track skew across replicas."
      ],
      "trace": "KV events → prefix overlap → estimated token load → session binding",
      "refs": [
        [
          "KV-aware routing",
          "https://docs.ray.io/en/latest/serve/llm/user-guides/kv-aware-routing.html"
        ],
        [
          "PR #67224",
          "https://github.com/ray-project/ray/pull/67224"
        ],
        [
          "Watch · Serving on GKE · 18:07",
          "https://www.youtube.com/watch?v=r9rV_c5_5uo"
        ]
      ],
      "tasktitle": "Test the price of affinity",
      "task": "Model queue delay and uncached prefill only. One uncached token costs 0.02 ms. Find the faster replica, then raise the warm queue to 100 ms and repeat.",
      "code": "for warm_queue in (50, 100):\n    times = {\"warm\": warm_queue + (4096 - 3584) * .02,\n             \"cold\": 4096 * .02}\n    print(times, min(times, key=times.get))",
      "check": "Warm takes 60.24 ms or 110.24 ms. Cold takes 81.92 ms. A queue above 71.68 ms erases the warm advantage in this simple model. Ray’s router uses token workload estimates."
    },
    {
      "title": "Scale out before the queue peaks",
      "lead": "Requests arrive at 12 per second. One replica can serve 8. The queue grows while the second replica starts.",
      "body": [
        "Serve can adjust replica count as demand changes. Capacity arrives only after scheduling, loading weights and warming up kernels. A burst of long prompts can create more work than the same count of short requests. Ray 2.61 adds workload tracking in its KV router. That change alone does not enable a token-based scaling policy.",
        "ModelExpress can load weights and compilation caches from a live replica. Check the source replica’s bandwidth while measuring startup. Ray 2.61 also enables token authentication by default. Include your metrics collector in the upgrade test so missing data cannot masquerade as an empty queue."
      ],
      "trace": "traffic rise → scaling decision → replica ready → backlog drained",
      "refs": [
        [
          "Ray 2.61 release",
          "https://github.com/ray-project/ray/releases/tag/ray-2.61.0"
        ],
        [
          "Serve autoscaling",
          "https://docs.ray.io/en/latest/serve/autoscaling-guide.html"
        ],
        [
          "PR #67316",
          "https://github.com/ray-project/ray/pull/67316"
        ],
        [
          "PR #67937",
          "https://github.com/ray-project/ray/pull/67937"
        ],
        [
          "Watch · Scaling the controller · 23:26",
          "https://www.youtube.com/watch?v=Y1izakNit-g"
        ]
      ],
      "tasktitle": "Price a slow scale-out",
      "task": "Traffic arrives at 12 requests per second. One replica serves 8 and the second adds another 8 after startup. Keep the arrival rate fixed and compare two startup times.",
      "code": "for seconds in (30, 10):\n    backlog = seconds * (12 - 8)\n    drain = backlog / (2 * 8 - 12)\n    print(backlog, drain, seconds + drain)",
      "check": "After 30 seconds the backlog reaches 120 requests and takes 30 more seconds to drain. A 10-second start reduces the peak to 40 and clears the queue 20 seconds after the burst began."
    },
    {
      "title": "Resume training without losing the run",
      "lead": "The trainer fails at step 107. Its last checkpoint is at step 100. Which rollouts still match the restored policy?",
      "body": [
        "For a model that alternates training and rollout generation, tag each rollout with its policy version. A trainer can load a saved model and still make a different update if the optimizer, scheduler or data position drift. Save a consistent snapshot and verify the resumed step before allowing workers to produce more samples.",
        "Ray Train supports recovery from reported checkpoints. Ray 2.61 introduces an alpha health configuration for controller, node and worker probes. A probe may detect a stalled worker. The last durable checkpoint still determines the work you repeat. Use the Nemotron talk to trace where training workers and inference workers exchange state."
      ],
      "trace": "policy version → rollout → optimizer update → durable checkpoint",
      "refs": [
        [
          "Train recovery",
          "https://docs.ray.io/en/latest/train/user-guides/fault-tolerance.html"
        ],
        [
          "Ray 2.61 release",
          "https://github.com/ray-project/ray/releases/tag/ray-2.61.0"
        ],
        [
          "Watch · NVIDIA Nemotron · 25:45",
          "https://www.youtube.com/watch?v=mgZXBf_nrQg"
        ],
        [
          "Watch · Miles and Ray · 29:19",
          "https://www.youtube.com/watch?v=5ohCn8lLwds"
        ]
      ],
      "tasktitle": "Find stale rollouts after a restart",
      "task": "The trainer reached step 107 before failing. Durable checkpoints exist at 80, 90 and 100. In this exercise the trainer accepts only samples matching the restored policy exactly.",
      "code": "step = 107\nsaved = [80, 90, 100]\nrollouts = [99, 100, 101, 100, 107]\nresume = max(x for x in saved if x <= step)\nprint(step - resume, rollouts.count(resume))",
      "check": "Seven updates need replay and two samples match policy 100. A different off-policy algorithm could legitimately choose a different rule."
    }
  ],
  "advanced": [
    {
      "title": "Upgrade a 0.5 deployment to 1.0",
      "lead": "A retired launch option can stop the server before a request ever reaches the GPU.",
      "body": [
        "SGLang 1.0 rejects removed launch arguments and catches more invalid requests at the API boundary. The former flag for disabling CUDA graphs has separate replacements for prefill and decode. Compare the effective settings on both sides of an upgrade before attributing a latency change to the model.",
        "The routing package is now sgl-router. The experimental Rust HTTP frontend has a different job. Test an ordinary request, an invalid payload and a protected admin operation independently. Keep keys out of traces. An HTTP error from the frontend tells you little about GPU performance."
      ],
      "trace": "launch arguments → HTTP validation → sgl-router → worker",
      "refs": [
        [
          "SGLang 1.0 release",
          "https://github.com/sgl-project/sglang/releases/tag/v1.0.0"
        ],
        [
          "PR #51074",
          "https://github.com/sgl-project/sglang/pull/51074"
        ]
      ],
      "tasktitle": "Check a migration manifest",
      "task": "Find the retired option in this test manifest. Preserve its intent for both phases. This is a single-flag exercise, not a general configuration converter.",
      "code": "flags = [\"--disable-cuda-graph\", \"--port\", \"30000\"]\nreplace = {\"--disable-cuda-graph\": [\n    \"--disable-decode-cuda-graph\", \"--disable-prefill-cuda-graph\"]}\nprint([v for flag in flags for v in replace.get(flag, [flag])])",
      "check": "The result has two graph switches followed by the original port and value. Check the release notes separately for other flags and YAML settings."
    },
    {
      "title": "Trace a faster first token",
      "lead": "If you change just the tokenizer, how much can latency change?",
      "body": [
        "The DeepSeek recipe in SGLang bypassed the selected fastokens backend. The fix encodes segments at special-token boundaries. Check token IDs across those boundaries first. If segmentation changes the prompt, a speed comparison also changes the work the model sees.",
        "The contributor measured mean time to first token for DeepSeek-V4.1-Flash on four B300 GPUs. The improvement varied with concurrency. One warmed run per setting leaves run-to-run variation open. A shorter time to first token can come from the CPU path even when the GPU attention kernel stays the same."
      ],
      "trace": "template → special-token boundaries → token IDs → prefill → first token",
      "refs": [
        [
          "PR #48928",
          "https://github.com/sgl-project/sglang/pull/48928"
        ],
        [
          "SGLang 1.0 release",
          "https://github.com/sgl-project/sglang/releases/tag/v1.0.0"
        ]
      ],
      "tasktitle": "Recompute the reported reduction",
      "task": "Use two mean times from the contributor’s test. Which concurrency saves more milliseconds? Which saves a larger percentage?",
      "code": "for load, old, new in [(8, 226.85, 116.47), (64, 369.51, 236.06)]:\n    saved = old - new\n    print(load, round(saved, 2), round(100 * saved / old, 2))",
      "check": "At 8 concurrent requests the saving is 110.38 ms, or 48.66%. At 64 it is 133.45 ms, or 36.12% using the displayed rounded means. The larger absolute saving has the smaller relative effect."
    },
    {
      "title": "Budget the KV cache across attention layers",
      "lead": "What does FP8 buy when only some layers retain the full context?",
      "body": [
        "In the Gemma-4 path described in the SGLang 1.0 change, full attention uses a larger head dimension than sliding-window attention. A mixed request needs both pools. Check each backend and shape, including the image warm-up path, before enabling FP8 KV on supported Hopper hardware.",
        "Switching from two-byte values to one-byte values halves the raw cache payload at fixed shapes. Scale factors, page rounding and reserved workspace still use memory. Measure quality and output latency at a fixed load before using the extra capacity to serve more requests."
      ],
      "trace": "layer type → retained tokens → head dimension → KV bytes",
      "refs": [
        [
          "PR #46965",
          "https://github.com/sgl-project/sglang/pull/46965"
        ],
        [
          "SGLang 1.0 release",
          "https://github.com/sgl-project/sglang/releases/tag/v1.0.0"
        ]
      ],
      "tasktitle": "Size two KV pools",
      "task": "Assume one KV head, ten full layers retaining 8,192 positions and fifty local layers retaining 512. Count both keys and values. Ignore metadata and page padding.",
      "code": "elements = 2 * (10 * 8192 * 512 + 50 * 512 * 256)\nfor width in (2, 1):\n    print(elements * width / 2**20)",
      "check": "The example uses 185 MiB in BF16 and 92.5 MiB in FP8 per KV head. Multiply by the actual KV head counts for each pool separately."
    },
    {
      "title": "Keep speculative decoding inside the right row",
      "lead": "A request fits the context window. Does its verification step fit the page table?",
      "body": [
        "Verification can read the current sequence plus several proposed tokens. With overlapping steps the device can be ahead of the host. A table sized from a nominal context limit alone can therefore be too narrow, even if each admitted request passes its length check.",
        "SGLang aligned per-request table sizing with the request-to-token row capacity. At a boundary, inspect the lengths used by both allocation and attention. A regression test should also check the neighboring request. A plausible first response can conceal corruption elsewhere in the batch."
      ],
      "trace": "decode allocation → request-to-token width → attention page table",
      "refs": [
        [
          "PR #52926",
          "https://github.com/sgl-project/sglang/pull/52926"
        ],
        [
          "PR #53185",
          "https://github.com/sgl-project/sglang/pull/53185"
        ],
        [
          "SGLang 1.0 release",
          "https://github.com/sgl-project/sglang/releases/tag/v1.0.0"
        ]
      ],
      "tasktitle": "Count pages at a boundary",
      "task": "Use an illustrative sequence of 4,094 tokens and six draft tokens. How many pages of 16 are needed for verification? Ignore overlap in this example.",
      "code": "from math import ceil\nfor length in (4094, 4094 + 6):\n    print(length, ceil(length / 16))",
      "check": "The sequence spans 256 pages. Verification reaches position 4,100 when counted from one, crossing into page 257. This calculation is a lower bound for implementations with overlapping steps."
    }
  ]
};
