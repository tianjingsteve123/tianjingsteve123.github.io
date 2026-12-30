const gpuLessons = [
  {
    id: 'warp',
    title: 'How an SM schedules warps',
    subtitle: 'The first 32 threads fill a warp. Where do the remaining threads in a 48-thread block run?',
    concept: 'Launching a kernel creates a grid of thread blocks. All threads in a block run on the same streaming multiprocessor (SM), which can host several blocks at once. Within each block, the SM groups consecutive linear thread IDs into warps of 32. Register and shared memory use limit how many blocks can reside on the SM. Each scheduler picks a ready warp and issues an eligible instruction. To estimate how many cycles the block takes, you also need to know when each warp is ready.',
    procedure: 'On a CUDA-capable system, install a version of CuPy that matches your CUDA environment. Save the code as warp.py and run python warp.py. Each participating thread casts a Boolean vote. The ballot returns a 32-bit mask with a set bit for each lane that voted true. Predict the second warp’s mask for 48 threads, then compare it with the result for 64.',
    check: 'With 48 threads, the even lanes in the first warp produce 0x55555555. Just 16 lanes are active in the second warp, giving 0x5555. With 64 threads, both masks should read 0x55555555. This tests how the SM groups threads. It leaves open whether the two warps issued instructions at the same time.',
    code: `import cupy as cp

probe = cp.RawKernel(r'''
extern "C" __global__ void probe(unsigned* masks) {
    int t = threadIdx.x;
    unsigned active = __activemask();
    unsigned votes = __ballot_sync(active, (t % 2) == 0);
    if ((t % 32) == 0) masks[t / 32] = votes;
}
''', 'probe')

for threads in (48, 64):
    masks = cp.zeros(2, dtype=cp.uint32)
    probe((1,), (threads,), (masks,))
    print(threads, [hex(int(x)) for x in masks.get()])`,
    refs: [
      ['CUDA programming model · Blocks and SMs', 'https://docs.nvidia.com/cuda/cuda-programming-guide/01-introduction/programming-model.html'],
      ['Advanced CUDA programming · SIMT execution', 'https://docs.nvidia.com/cuda/cuda-programming-guide/03-advanced/advanced-kernel-programming.html']
    ]
  },
  {
    id: 'hbm',
    title: 'Coalescing global memory reads',
    subtitle: 'One warp touches four sectors and another touches 32. Both read 128 bytes of useful data.',
    concept: 'Modern NVIDIA GPUs coalesce a warp’s global memory accesses into requests covering 32-byte sectors. An aligned run of 32 consecutive float32 values spans four sectors. A stride of 32 floats between lanes touches 32 sectors. A cache hit can satisfy the load without a trip to DRAM. On Hopper, SMs share the L2 cache. Programmers explicitly manage shared memory to reuse data across threads. An ordinary load can bring data from cache or DRAM straight into a register.',
    procedure: 'Save the code as sectors.py. Both kernel launches read and write each element once. The second transposes the read addresses within each 32 × 32 tile so that a warp touches 32 sectors. The writes stay contiguous. Check correctness with python sectors.py, then run ncu --kernel-name regex:copy_sector --section MemoryWorkloadAnalysis python sectors.py. Compare sectors per request for global reads across the two launches.',
    check: 'For aligned, full-warp loads of scalar floats, expect about 4 and 32 L1 sectors per global load request. The useful bytes account for 100% and 12.5% of the bytes those sectors cover. Adjacent warps may reuse cached data, so neither runtime nor DRAM traffic has to increase eightfold. If the counts differ, check the kernel, load versus store metrics, cache level and generated instructions.',
    code: `import numpy as np
import cupy as cp

copy = cp.RawKernel(r'''
extern "C" __global__ void copy_sector(const float* x, float* y, int transpose) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    int u = i % 1024;
    int src = transpose ? i - u + (u % 32) * 32 + u / 32 : i;
    y[i] = x[src];
}
''', 'copy_sector')

n = 1 << 23  # Every integer in this range is exactly representable in float32
x = cp.arange(n, dtype=cp.float32)
y = cp.empty_like(x)
for mode in (0, 1):
    copy((n // 256,), (256,), (x, y, np.int32(mode)))
    expected = x.reshape(-1, 32, 32)
    if mode:
        expected = expected.transpose(0, 2, 1)
    assert bool(cp.all(y.reshape(-1, 32, 32) == expected))
    print('passed', mode)`,
    refs: [
      ['CUDA Best Practices · Coalescing and stride', 'https://docs.nvidia.com/cuda/cuda-c-best-practices-guide/#coalesced-access-to-global-memory'],
      ['Nsight Compute · Requests and sectors', 'https://docs.nvidia.com/nsight-compute/ProfilingGuide/']
    ]
  },
  {
    id: 'tensor',
    title: 'CUDA Cores and Tensor Cores',
    subtitle: 'Multiply two matrices element by element, then try a matrix product. Both run as CUDA kernels, but the GPU can send them to different hardware.',
    concept: 'CUDA Cores execute scalar floating-point operations such as addition, multiplication and fused multiply-add for individual lanes. The scheduler dispatches instructions without permanently assigning each thread to a core. Tensor Cores compute matrix multiply-accumulate operations D = A × B + C for supported shapes, types and layouts. On Hopper, a WGMMA instruction involves four consecutive warps, or 128 threads. B comes from shared memory, A from shared memory or registers, and the accumulators reside in registers across the group. One thread can use the Tensor Memory Accelerator (TMA) to copy a tile asynchronously from global to shared memory, bypassing the need to stage each element in a register. Double buffering lets producers fetch the next tile while consumers compute on the current one. Synchronize before reading or reusing either buffer.',
    procedure: 'Save the code as tensor.py. Run python tensor.py mm and python tensor.py mul separately. Identify the matrix multiplication kernel with ncu --section ComputeWorkloadAnalysis --section InstructionStats python tensor.py mm, then repeat with mul. Compare pipeline activity and SASS instructions. Hardware, library version and matrix shape all affect instruction selection. To test TMA and WGMMA specifically, choose a CUTLASS kernel that explicitly uses them on Hopper.',
    check: 'Multiplying two 2,048 × 2,048 matrices takes about 17.18 billion FLOPs when each multiply-add counts as two. Elementwise multiplication takes about 4.19 million. The two runtimes alone cannot establish peak hardware throughput. Expect FP16 GEMM to use the matrix multiply-accumulate pipeline and elementwise multiplication to use scalar instructions. You may see HGMMA on Hopper or HMMA on other architectures and in some library kernels. Record the instructions you actually observe.',
    code: `import sys
import torch

mode = sys.argv[1]
assert mode in ('mm', 'mul')
torch.manual_seed(0)
a = torch.randn(2048, 2048, device='cuda', dtype=torch.float16)
b = torch.randn_like(a)
f = torch.mm if mode == 'mm' else torch.mul
for _ in range(3):
    y = f(a, b)
torch.cuda.synchronize()
if mode == 'mm':
    ref = (a[0].double() * b[:, 0].double()).sum()
else:
    ref = a[0, 0].double() * b[0, 0].double()
print('GPU:', torch.cuda.get_device_name(), 'absolute error at [0, 0]:', (y[0, 0]-ref).abs().item())`,
    refs: [
      ['Hopper architecture · Inside an SM', 'https://developer.nvidia.com/blog/nvidia-hopper-architecture-in-depth/'],
      ['Hopper Tuning Guide · TMA', 'https://docs.nvidia.com/cuda/hopper-tuning-guide/#tensor-memory-accelerator'],
      ['CUTLASS · Warpgroup MMA', 'https://docs.nvidia.com/cutlass/4.8.1/media/docs/pythonDSL/guides/mma/wgmma_programming.html']
    ]
  },
  {
    id: 'flash',
    title: 'How FlashAttention saves memory',
    subtitle: 'How can you compute softmax without storing the entire attention score matrix?',
    concept: 'For each query row, scan K and V in tiles. Track the running maximum score m, the sum of exponentials l and the weighted output accumulator u. When a new tile raises the maximum to m′, multiply the old l and u by exp(m − m′), then add the tile’s contributions relative to m′. The final output is u/l. Reusing tiles on chip avoids writing the full N × N intermediate matrix to GPU memory. Dense attention still takes O(N²) work. Single-token decoding has a query length of one and a different memory access pattern as it reads the existing KV cache.',
    procedure: 'Save the code as flash.py and run it on an NVIDIA GPU with a CUDA build of PyTorch that supports FlashAttention for scaled dot product attention (SDPA). Force the math and FlashAttention backends in turn. Keep inputs, precision, masking and dropout identical. Compare maximum absolute error and the increase in peak allocated memory. If either backend is unavailable, record the error and GPU model. A silent fallback would invalidate the comparison.',
    check: 'For B = 1 and H = 8, one FP16 score tensor takes 64 MiB at N = 2,048 and 256 MiB at N = 4,096. The math backend may use FP32 intermediates, so its actual peak depends on the implementation. Expect a smaller increase in peak memory with FlashAttention and close agreement within FP16 rounding error. Compare how memory grows as N doubles. The peak covers only allocations tracked by PyTorch’s tensor allocator.',
    code: `import torch
import torch.nn.functional as F
from torch.nn.attention import SDPBackend, sdpa_kernel

torch.manual_seed(0)
for n in (2048, 4096):
    q, k, v = [torch.randn(1, 8, n, 64, device='cuda', dtype=torch.float16)
               for _ in range(3)]
    ref = None
    for backend in (SDPBackend.MATH, SDPBackend.FLASH_ATTENTION):
        with sdpa_kernel(backend):
            warm = F.scaled_dot_product_attention(q, k, v, dropout_p=0)
            torch.cuda.synchronize()
            del warm
            base = torch.cuda.memory_allocated()
            torch.cuda.reset_peak_memory_stats()
            out = F.scaled_dot_product_attention(q, k, v, dropout_p=0)
            torch.cuda.synchronize()
            mib = (torch.cuda.max_memory_allocated() - base) / 2**20
            print(n, backend, 'incremental peak in MiB:', round(mib, 2))
            if ref is None:
                ref = out
            else:
                print('maximum absolute error:', (out.float() - ref.float()).abs().max().item())
                torch.testing.assert_close(out, ref, rtol=5e-3, atol=2e-3)
            del out`,
    refs: [
      ['FlashAttention · NeurIPS 2022', 'https://proceedings.neurips.cc/paper_files/paper/2022/hash/67d57c32e20fd0a7a302cb81d36e40d5-Abstract.html'],
      ['PyTorch · Selecting an SDPA backend', 'https://docs.pytorch.org/docs/stable/generated/torch.nn.attention.sdpa_kernel.html']
    ]
  },
  {
    id: 'profile',
    title: 'Finding bottlenecks with Roofline',
    subtitle: 'The same linear layer processes one token, then 128 in parallel. Does the same bottleneck show up in both runs?',
    concept: 'Consider an FP16 linear layer Y = XW, where X has shape M × K and W has shape K × N. It takes about 2MKN FLOPs. Reading each input and weight once from device memory and writing each output once gives an ideal traffic volume of 2(MK + KN + MN) bytes. Dividing the work by that volume gives the modeled arithmetic intensity. The Roofline throughput bound is the lower of peak compute at the chosen precision and bandwidth times arithmetic intensity. This experiment isolates one projection. A full model also incurs KV cache traffic, other operations, scheduling and communication.',
    procedure: 'Save the code as roof.py. Run python roof.py to time the projection with CUDA events on one stream. Locate the projection ranges with nsys profile --trace=cuda,nvtx -o roof python roof.py. In Nsight Compute, inspect DRAM bytes, pipeline utilization and eligible warps for the corresponding GEMM or GEMV kernels using SpeedOfLight, MemoryWorkloadAnalysis and SchedulerStats. Use the separate timing run for benchmarks to exclude profiler replay and instrumentation overhead.',
    check: 'With K = N = 8,192, the weights occupy 128 MiB. As M rises from 1 to 128, modeled arithmetic intensity rises from about 1.00 to 124.12 FLOP/B. Higher token throughput alongside fewer measured weight bytes read per token supports the weight reuse hypothesis. If both memory bandwidth and compute utilization are low, inspect parallelism, memory latency and gaps between launches. Use the actual GPU’s memory bandwidth and dense peak throughput at the tested precision. DRAM traffic can also be measured on Ada GPUs with GDDR memory.',
    code: `import torch

k = n = 8192
w = torch.randn(k, n, device='cuda', dtype=torch.float16)
for m in (1, 128):
    x = torch.randn(m, k, device='cuda', dtype=w.dtype)
    y = torch.empty(m, n, device='cuda', dtype=w.dtype)
    for _ in range(8):
        torch.mm(x, w, out=y)
    torch.cuda.synchronize()
    start, end = [torch.cuda.Event(enable_timing=True) for _ in range(2)]
    with torch.cuda.nvtx.range('projection_M' + str(m)):
        start.record()
        for _ in range(20):
            torch.mm(x, w, out=y)
        end.record()
    end.synchronize()
    ms = start.elapsed_time(end) / 20
    flops = 2*m*k*n
    ideal_bytes = (m*k + k*n + m*n) * w.element_size()
    print(f'M={m}  {ms:.3f} ms  {1000*m/ms:.0f} token/s  '
          f'{flops/ideal_bytes:.2f} modeled FLOP/B')`,
    refs: [
      ['Nsight Systems · CUDA and NVTX timelines', 'https://docs.nvidia.com/nsight-systems/UserGuide/'],
      ['Nsight Compute · Roofline, memory and scheduler metrics', 'https://docs.nvidia.com/nsight-compute/ProfilingGuide/']
    ]
  }
];
