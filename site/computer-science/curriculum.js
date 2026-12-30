// Public reading and practice material. Link to original editions and open companions.
const gpuChapters = [
  {
    "title": "GPU Execution Model",
    "url": "https://mlc.ai/modern-gpu-programming-for-mlsys/chapter_background/index.html",
    "part": 1,
    "task": "A grid launches 48 thread blocks of 160 threads. How many warps does each block contain, and how many warps does the grid launch?",
    "check": "Each block contains 160 ÷ 32 = 5 warps. The grid launches 240 warps in total, though they need not all run at once."
  },
  {
    "title": "What Makes a Kernel Fast",
    "url": "https://mlc.ai/modern-gpu-programming-for-mlsys/chapter_performance/index.html",
    "part": 1,
    "task": "A GPU can sustain 120 TFLOP/s and 3 TB/s. A kernel performs 20 FLOPs per byte of device memory traffic. Which resource limits its roofline?",
    "check": "Memory bandwidth sets the lower ceiling at 3 × 20 = 60 TFLOP/s. The two ceilings meet at 40 FLOPs per byte."
  },
  {
    "title": "Data Layout and Its Notation",
    "url": "https://mlc.ai/modern-gpu-programming-for-mlsys/chapter_data_layout/index.html",
    "part": 1,
    "task": "A padded FP16 matrix has row stride 12 and column stride 1, measured in elements. Find the byte offset of row 3, column 5, counting from zero.",
    "check": "The element offset is 3 × 12 + 5 = 41. At two bytes per element, the byte offset is 82."
  },
  {
    "title": "The Evolution of Tensor Core Data Layouts",
    "url": "https://mlc.ai/modern-gpu-programming-for-mlsys/chapter_layout_generations/index.html",
    "part": 1,
    "task": "Trace the accumulator through one matrix multiply on Ampere, Hopper and Blackwell. Which generation moves it out of the register file?",
    "check": "Ampere and Hopper keep accumulators in registers. Blackwell’s tcgen05.mma writes accumulators to tensor memory (TMEM)."
  },
  {
    "title": "Async Data Movement: TMA",
    "url": "https://mlc.ai/modern-gpu-programming-for-mlsys/chapter_tma/index.html",
    "part": 1,
    "task": "A TMA load copies a 64 × 32 tile of BF16 values into shared memory. How many payload bytes should the barrier track for that one tile?",
    "check": "The transfer carries 64 × 32 × 2 = 4,096 bytes. The byte count tracks the payload, regardless of how many threads issue the transfer."
  },
  {
    "title": "Blackwell Tensor Core: tcgen05.mma",
    "url": "https://mlc.ai/modern-gpu-programming-for-mlsys/chapter_tensor_cores/index.html",
    "part": 1,
    "task": "One Blackwell MMA instruction updates a whole output tile. In a 128-thread block, how many threads should issue that single tcgen05.mma, and where does its result go?",
    "check": "One elected thread issues the instruction. The Tensor Core updates the tile’s accumulator in TMEM."
  },
  {
    "title": "Tensor Memory (TMEM)",
    "url": "https://mlc.ai/modern-gpu-programming-for-mlsys/chapter_tmem/index.html",
    "part": 1,
    "task": "Number the four warps in a warpgroup from zero. Which warp can read TMEM lane 83, and which other lanes share its window?",
    "check": "Warp 2 owns the window from lane 64 through 95. The lane number within that window is 83 − 64 = 19."
  },
  {
    "title": "Async Coordination: mbarrier",
    "url": "https://mlc.ai/modern-gpu-programming-for-mlsys/chapter_async_barriers/index.html",
    "part": 1,
    "task": "A barrier expects two arrivals and 3,072 bytes. Both arrivals have occurred, but only 2,048 bytes have transferred. Can the consumer read the tile?",
    "check": "The barrier still tracks 1,024 outstanding bytes. The current phase completes after those bytes arrive."
  },
  {
    "title": "Advanced Scheduling: Cluster Launch Control",
    "url": "https://mlc.ai/modern-gpu-programming-for-mlsys/chapter_clc/index.html",
    "part": 1,
    "task": "While processing tile 8, a worker requests another tile through Cluster Launch Control. When can it read the response, and what happens if cancellation fails?",
    "check": "Wait for the barrier covering the 16-byte response. A failed cancellation assigns no new tile, so the worker finishes tile 8 without claiming extra work."
  },
  {
    "title": "Introduction to TIRx",
    "url": "https://mlc.ai/modern-gpu-programming-for-mlsys/chapter_intro_tirx/index.html",
    "part": 2,
    "task": "In the first TIRx example, A and B both have shape 128 × 64. Predict the shape of A times the transpose of B and count the MMA steps if each advances K by 16.",
    "check": "The output has shape 128 × 128. Covering the 64-element reduction dimension takes four MMA steps."
  },
  {
    "title": "TIRx Layout API",
    "url": "https://mlc.ai/modern-gpu-programming-for-mlsys/chapter_tirx_layout_api/index.html",
    "part": 2,
    "task": "Flatten coordinate (2, 3) in a row-major 4 × 8 array. Split that index into shard extents (8, 4) and report the new coordinate before applying strides.",
    "check": "The flat index is 2 × 8 + 3 = 19. Dividing by 4 gives quotient 4 and remainder 3, so the new coordinate is (4, 3)."
  },
  {
    "title": "Building a Tiled GEMM",
    "url": "https://mlc.ai/modern-gpu-programming-for-mlsys/chapter_gemm_basics/index.html",
    "part": 3,
    "task": "A GEMM produces a 768 × 512 matrix. Each block computes one 128 × 128 output tile. Count the blocks and the number of K steps per block for K = 384 and a step of 64.",
    "check": "The grid has 6 × 4 = 24 blocks. Every block processes six K steps.",
    "exercise": "https://mlc.ai/modern-gpu-programming-for-mlsys/chapter_gemm_basics/index.html#exercises",
    "problems": [
      "Synchronizing shared-memory loads",
      "Tracking the MMA phase across K steps",
      "Mapping output blocks and shared inputs"
    ]
  },
  {
    "title": "Pipelining GEMM with TMA",
    "url": "https://mlc.ai/modern-gpu-programming-for-mlsys/chapter_gemm_async/index.html",
    "part": 3,
    "task": "A two-stage pipeline alternates between buffers A and B. Assign tiles 0 through 3 to buffers and identify the dependency before loading tile 2.",
    "check": "The sequence is A, B, A, B. The producer must wait for all consumers of tile 0 to finish reading A before overwriting it.",
    "exercise": "https://mlc.ai/modern-gpu-programming-for-mlsys/chapter_gemm_async/index.html#exercises",
    "problems": [
      "Counting bytes for a TMA transfer",
      "Keeping pipeline stages independent",
      "Distributing tiles across persistent workers"
    ]
  },
  {
    "title": "Scaling GEMM with Warp Specialization and Clusters",
    "url": "https://mlc.ai/modern-gpu-programming-for-mlsys/chapter_gemm_advanced/index.html",
    "part": 3,
    "task": "Two consumers compute adjacent 128 × 64 output tiles with the same rows and different columns. Which input tile can they reuse at each K step?",
    "check": "They share the A tile because the row range is identical. Each consumer needs a different B tile for its own output columns.",
    "exercise": "https://mlc.ai/modern-gpu-programming-for-mlsys/chapter_gemm_advanced/index.html#exercises",
    "problems": [
      "Detecting a deadlock at startup",
      "Accounting for two blocks in one cluster",
      "Choosing which operand to reuse"
    ]
  },
  {
    "title": "Flash Attention 4",
    "url": "https://mlc.ai/modern-gpu-programming-for-mlsys/chapter_flash_attention/index.html",
    "part": 4,
    "task": "A grouped-query attention layer has 24 query heads and 6 KV heads. With contiguous, equal-sized groups, which KV head serves query head 17 if indexing starts at zero?",
    "check": "Each KV head serves four query heads. KV head 4 serves query heads 16 through 19, including head 17.",
    "exercise": "https://mlc.ai/modern-gpu-programming-for-mlsys/chapter_flash_attention/index.html#exercises",
    "problems": [
      "Updating a running softmax",
      "Following tensors through the data path",
      "Identifying overlapping TMEM regions",
      "Checking the barrier sequence",
      "Budgeting registers across warpgroups",
      "Balancing exponential and arithmetic work",
      "Applying a bottom-right causal mask",
      "Mapping grouped-query rows to heads"
    ]
  }
];

const books = [
  {
    "id": "code",
    "title": "Code: The Hidden Language of Computer Hardware and Software",
    "author": "Charles Petzold",
    "subject": "Digital logic",
    "intro": "A relay can open or close a circuit. Wire relays together to build a gate, store a bit and follow a carry through an eight-bit adder.",
    "original": "https://www.charlespetzold.com/code/",
    "refs": [
      [
        "Interactive adders · 2nd ed.",
        "https://www.codehiddenlanguage.com/Chapter14/"
      ],
      [
        "Memory circuits · 2nd ed.",
        "https://www.codehiddenlanguage.com/Chapter17/"
      ],
      [
        "MIT 6.004",
        "https://ocw.mit.edu/courses/6-004-computation-structures-spring-2017/"
      ],
      [
        "Nand2Tetris · ALU",
        "https://www.nand2tetris.org/project02"
      ]
    ],
    "tasktitle": "Follow the carry",
    "task": "Set the first operand of an eight-bit adder to 11111111 and the second to 00000001. Predict the output bits and the carry out. Repeat with 01111111 as the first operand. Which addition overflows a signed eight-bit integer?",
    "check": "The first sum is 00000000 with carry 1. As signed values, −1 plus 1 is zero. The second sum is 10000000 with carry 0. The true sum, 128, exceeds the signed maximum of 127."
  },
  {
    "id": "csapp",
    "title": "Computer Systems: A Programmer’s Perspective",
    "author": "Randal E. Bryant and David R. O’Hallaron · 3rd edition",
    "subject": "Machine code and memory",
    "intro": "Two loops can compute the same result at very different speeds. Trace their instructions and memory accesses to find the cause.",
    "original": "https://csapp.cs.cmu.edu/3e/",
    "refs": [
      [
        "CMU 15-213",
        "https://www.cs.cmu.edu/~213/schedule.html"
      ],
      [
        "Code examples",
        "https://csapp.cs.cmu.edu/3e/code.html"
      ],
      [
        "Matrix blocking · PDF",
        "https://csapp.cs.cmu.edu/3e/waside/waside-blocking.pdf"
      ],
      [
        "Self-study labs",
        "https://csapp.cs.cmu.edu/3e/labs.html"
      ],
      [
        "Cache Lab · PDF",
        "https://csapp.cs.cmu.edu/3e/cachelab.pdf"
      ]
    ],
    "tasktitle": "Trace a cache line",
    "task": "A row-major 16 × 16 matrix of 4-byte integers starts on a 64-byte boundary. How many distinct cache lines does it take to read the first row? What about the first column? Sketch the byte offsets before opening Cache Lab.",
    "check": "The first row spans bytes 0–63 in a single line. The first column starts at offsets 0, 64, 128 and so on through 960. It touches 16 lines. Actual misses also depend on prior accesses."
  },
  {
    "id": "os",
    "title": "Modern Operating Systems",
    "author": "Andrew S. Tanenbaum and Herbert Bos · 4th edition",
    "subject": "Operating systems",
    "intro": "Two processes are ready to run on one CPU. The scheduling policy decides which one waits. A system call takes you inside the xv6 kernel.",
    "original": "https://www.informit.com/store/modern-operating-systems-9780133591620",
    "refs": [
      [
        "OSTEP · open textbook",
        "https://pages.cs.wisc.edu/~remzi/OSTEP/"
      ],
      [
        "Scheduling simulator",
        "https://github.com/remzi-arpacidusseau/ostep-homework/tree/master/cpu-sched"
      ],
      [
        "MIT 6.1810",
        "https://pdos.csail.mit.edu/6.1810/2026/schedule.html"
      ],
      [
        "xv6 utilities lab",
        "https://pdos.csail.mit.edu/6.1810/2026/labs/util.html"
      ]
    ],
    "tasktitle": "How long does each job wait?",
    "task": "Three jobs arrive together on one CPU. They need 9, 3 and 6 seconds, in that order. Find the mean waiting time under FIFO and shortest job first. Run the commands from the OSTEP cpu-sched directory.",
    "code": "python3 scheduler.py -l 9,3,6 -p FIFO -c\npython3 scheduler.py -l 9,3,6 -p SJF -c",
    "check": "FIFO starts the jobs at 0, 9 and 12 seconds, so the mean wait is 7 seconds. Shortest job first starts them at 0, 3 and 9 seconds, averaging 4. Both finish at 18 seconds."
  },
  {
    "id": "compilers",
    "title": "Compilers: Principles, Techniques, and Tools",
    "author": "Alfred V. Aho, Monica S. Lam, Ravi Sethi and Jeffrey D. Ullman · 2nd edition",
    "subject": "Compilers",
    "intro": "A branch in the source code splits a path in the control-flow graph. The paths that meet again tell you which transformations a compiler can safely make.",
    "original": "https://www.informit.com/store/compilers-principles-techniques-and-tools-9780321486813",
    "refs": [
      [
        "Aho’s Columbia lectures",
        "https://www.cs.columbia.edu/~aho/cs4115/"
      ],
      [
        "Cornell CS 6120",
        "https://www.cs.cornell.edu/courses/cs6120/2020fa/self-guided/"
      ],
      [
        "Bril exercises",
        "https://www.cs.cornell.edu/courses/cs6120/2020fa/lesson/2/#tasks"
      ]
    ],
    "tasktitle": "Trace a branch",
    "task": "A program tests x > 0. One branch sets y to 1 and the other sets it to 0. Both jump to the same block to print y. Draw the control-flow graph. How many basic blocks and edges does it contain? Omit artificial entry and exit nodes.",
    "check": "Four blocks and four edges. Draw a test, two assignments and a shared print block. Each path visits three blocks."
  },
  {
    "id": "distributed",
    "title": "Distributed Systems: Concepts and Design",
    "author": "George Coulouris, Jean Dollimore, Tim Kindberg and Gordon Blair · 5th edition",
    "subject": "Distributed systems",
    "intro": "A MapReduce worker fails just after writing its output. When the cluster retries the task, what keeps the same work from counting twice?",
    "original": "https://www.cdk5.net/",
    "refs": [
      [
        "Book slides",
        "https://www.cdk5.net/instructors-guide/teaching-slides"
      ],
      [
        "Book examples",
        "https://www.cdk5.net/extra-material/source-code-for-programs-in-the-book"
      ],
      [
        "MIT 6.5840",
        "https://pdos.csail.mit.edu/6.824/schedule.html"
      ],
      [
        "MapReduce lab",
        "https://pdos.csail.mit.edu/6.824/labs/lab-mr.html"
      ]
    ],
    "tasktitle": "Count the shuffle files",
    "task": "Three map tasks each write one file per reducer. There are two reducers. One map task fails after writing its files and is retried. How many files should the reducers accept? Give each output an identity that survives a retry.",
    "check": "Six files, three per reducer. Label each by its map and reducer IDs. Accept one successful output for each pair so a retry cannot double the word count."
  }
];

const dailyExercises = [
  {
    "id": "warp",
    "episode": 2,
    "title": "Why do 48-thread blocks need two extra warps to move 192 FP32 values?",
    "body": "Building SGLang from Scratch, episode 3, part I, chapter 3, §3.2. A grid consists of blocks. On a streaming multiprocessor (SM), consecutive thread IDs within each block form warps of 32. Threads left over in one block cannot join a warp in another. A CPU simulation of memory addresses shows that four 48-thread blocks need eight warps, while three 64-thread blocks need six. With aligned, contiguous reads, both configurations touch 24 sectors of 32 B each. The first averages just three sectors per load because the last warp of each block has only 16 active threads. A lower ratio alone does not establish a speedup.",
    "task": "Save the example as warp.py and run python warp.py. The second warp’s ballot mask for even-numbered threads should change from 0x5555 to 0x55555555. Run ncu --kernel-name regex:probe --section LaunchStats --section Occupancy python warp.py to inspect block size, registers per thread and theoretical residency limits. Calculate the warp counts for 4 × 48 and 3 × 64 by hand. One SGLang v1.0.0 decode kernel organizes its grid by batch, head and KV split. For actual decoding, also check warps eligible to issue, inter-token latency and throughput at the target service level. GPU measurements are pending.",
    "refs": [
      [
        "Chapter 3, §3.2",
        "https://zero-to-sglang.datawhale.cc/eng/part1/Chapter3_Introduction_to_GPU.html"
      ],
      [
        "CUDA scheduling",
        "https://docs.nvidia.com/cuda/cuda-programming-guide/03-advanced/advanced-kernel-programming.html"
      ],
      [
        "Warp vote functions",
        "https://docs.nvidia.com/cuda/cuda-programming-guide/05-appendices/cpp-language-extensions.html"
      ],
      [
        "Nsight Compute",
        "https://docs.nvidia.com/nsight-compute/ProfilingGuide/"
      ],
      [
        "SGLang v1.0.0 source",
        "https://github.com/sgl-project/sglang/blob/v1.0.0/python/sglang/kernels/ops/attention/decode_attention.py#L444-L505"
      ],
      [
        "SGLang paper",
        "https://arxiv.org/abs/2312.07104"
      ]
    ],
    "date": "2026-12-17"
  },
  {
    "id": "hbm",
    "title": "Why does a 128-byte warp load touch four sectors or five?",
    "body": "Building SGLang from Scratch, episode 3, part I, chapter 3. Yesterday’s 1 GiB described the size of the KV cache. Today, set the stride to 1 and have each of the 32 threads in a warp read one FP32 value. With a 32-byte aligned start, bytes 0–127 span four sectors. Shift the start by 4 B and bytes 4–131 span five sectors. Only 80% of the requested bytes are useful. In an address simulation, two adjacent warps request ten sectors but touch only nine distinct ones. L1 and L2 can reuse the overlap, so the volume of HBM reads need not rise by 25%. In SGLang’s NHD layout, each 128-dimensional BF16 head occupies 256 B. Check the kernel’s actual starting addresses and strides before estimating bandwidth loss during sustained decoding.",
    "task": "In the memory access lab, keep 32 threads active and change the offset from 0 to 4 B. In the sectors.py example, allocate n+1 FP32 values for x and n for y. Set src = i + transpose and verify that y equals x[mode:mode+n]. Run ncu --kernel-name regex:copy_sector --section MemoryWorkloadAnalysis_Tables python sectors.py. Check whether L1 global load Sectors/Req approaches 4 and 5 in the two runs, then compare the L2 hit rate and DRAM bytes read. GPU measurements are pending.",
    "episode": 2,
    "refs": [
      [
        "Textbook · GPU basics",
        "https://zero-to-sglang.datawhale.cc/eng/part1/Chapter3_Introduction_to_GPU.html"
      ],
      [
        "CUDA memory coalescing",
        "https://docs.nvidia.com/cuda/cuda-c-best-practices-guide/index.html#effects-of-misaligned-accesses"
      ],
      [
        "Nsight Compute",
        "https://docs.nvidia.com/nsight-compute/ProfilingGuide/"
      ],
      [
        "SGLang v1.0.0 · KV layout",
        "https://github.com/sgl-project/sglang/blob/v1.0.0/python/sglang/srt/mem_cache/memory_pool.py#L2666-L2677"
      ],
      [
        "SGLang paper",
        "https://arxiv.org/abs/2312.07104"
      ]
    ],
    "date": "2026-12-16"
  },
  {
    "id": "kv",
    "title": "Why do 8,192 tokens take exactly 1 GiB?",
    "body": "Start with 32 layers, 8 KV heads, 128 dimensions per head and BF16 precision. Storing both keys and values takes 2 × 32 × 8 × 128 × 2 = 131,072 bytes per token. Multiply by 8,192 tokens to get 1 GiB.",
    "task": "Keep 32 query heads and increase the KV heads from 8 to 32. By what factor do memory per request and transfer time between machines each increase?",
    "episode": 3,
    "refs": [
      [
        "GQA paper",
        "https://arxiv.org/abs/2305.13245"
      ]
    ],
    "date": "2026-12-15"
  }
];

const courseChecks = [
  "A second reader should be able to trace the number to the original run and identify its hardware, workload, software revision and baseline. Flag missing conditions before comparing results.",
  "Confirm the served model ID and count successful requests. Report throughput and time to first token at the same concurrency, with warm-up excluded.",
  "With no padding or chunking, the hidden states have shape [2, 128, 4096] for prefill and [2, 1, 4096] for one ordinary decode step. A 48-thread block needs two warps, with 16 active lanes in the second.",
  "Record the number of full prefix pages reused and the number of uncached tokens separately. Compare cold and warm time to first token under the same load.",
  "For a 1 GiB handoff over a dedicated 50 GB/s link, the ideal transfer takes about 21.47 ms. Measure the queueing and transfer overhead before comparing the result with local recomputation.",
  "A useful report gives the exact commits, a small failing case, a passing correctness check after the change and repeated timings under the same conditions."
];
