const gpuLessons = [
  {
    id: 'warp',
    title: '从一个线程块看懂 SM 调度',
    subtitle: '一个 block 有 48 个线程，硬件会把它们分成几组？',
    concept: '一次 kernel 启动产生一个 grid，包含许多 thread block。一个 block 的线程在同一个流式多处理器（SM）执行，同一 SM 可以同时容纳多个 block。SM 将块内连续的线性线程编号每 32 个编成一个 warp。寄存器和共享内存用量会限制能同时驻留的 block 数。每个调度器从就绪 warp 中选取可发射的指令，因此线程数不能直接换算为执行周期。',
    procedure: '在带 CUDA 的 GPU 上安装与运行环境匹配的 CuPy，保存以下代码为 warp.py，运行 python warp.py。ballot 让一个 warp 的每个参与线程提交一个布尔值，返回的 32 位掩码记录哪些 lane 提交了真。先预测第二个 warp 的掩码，再把块大小从 48 改为 64。',
    check: '48 线程时，第一个 warp 的偶数 lane 掩码是 0x55555555，第二个只有 16 个有效 lane，掩码是 0x5555。改为 64 线程后两组都应为 0x55555555。此实验直接验证线程分组；它没有测量两个 warp 是否同时发射。',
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
      ['CUDA 编程模型 · Block 与 SM', 'https://docs.nvidia.com/cuda/cuda-programming-guide/01-introduction/programming-model.html'],
      ['CUDA 高级编程 · SIMT 执行模型', 'https://docs.nvidia.com/cuda/cuda-programming-guide/03-advanced/advanced-kernel-programming.html']
    ]
  },
  {
    id: 'hbm',
    title: '同样读取 128 字节，为什么访存代价不同？',
    subtitle: '比较连续访问和跨步访问，区分有效字节、缓存请求和实际显存流量。',
    concept: '现代 NVIDIA GPU 会将一个 warp 的全局内存操作合并为若干个 32 字节扇区请求。连续、对齐的 32 个 float32 共覆盖 4 个扇区；若相邻 lane 相隔 32 个 float，则覆盖 32 个扇区。缓存可能满足请求。Hopper 的 L2 在 SM 之间共享，shared memory 则由程序显式管理，用于线程间复用；普通 load 可以直接把缓存或显存中的值读入寄存器。',
    procedure: '保存为 sectors.py。两个 kernel 处理相同大小的数组，各读写一次；第二个在每个 32×32 小块中转置读地址，使一个 warp 跨 32 个扇区。先用 python sectors.py 验证，再运行 ncu --kernel-name regex:copy_sector --section MemoryWorkloadAnalysis python sectors.py，比较两次启动的全局读取扇区/请求；写入方式保持相同。',
    check: '按以下条件估算。在对齐地址、整 warp 及标量 float 读的条件下，L1 全局加载的扇区/请求分别接近 4 与 32。由请求覆盖量计算，有用读取字节占比分别为 100% 和 12.5%。相邻 warp 会重用缓存中的数据，因此耗时和 DRAM 字节不会必然相差 8 倍。若测量不符，先检查选择的 kernel、读写方向、指标所在的缓存层和生成的指令。',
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

n = 1 << 23  # 整数值在 float32 可精确表示的范围内
x = cp.arange(n, dtype=cp.float32)
y = cp.empty_like(x)
for mode in (0, 1):
    copy((n // 256,), (256,), (x, y, np.int32(mode)))
    expected = x.reshape(-1, 32, 32)
    if mode:
        expected = expected.transpose(0, 2, 1)
    assert bool(cp.all(y.reshape(-1, 32, 32) == expected))
    print('通过', mode)`,
    refs: [
      ['CUDA Best Practices · 合并访存与步长', 'https://docs.nvidia.com/cuda/cuda-c-best-practices-guide/#coalesced-access-to-global-memory'],
      ['Nsight Compute · 内存请求与扇区', 'https://docs.nvidia.com/nsight-compute/ProfilingGuide/']
    ]
  },
  {
    id: 'tensor',
    title: 'CUDA Core 与 Tensor Core 如何分工',
    subtitle: '都是 CUDA kernel，逐元素乘法与矩阵乘法为什么调用不同硬件？',
    concept: 'SM 内的 CUDA Core 可执行各 lane 的标量浮点加法、乘法和融合乘加。一个线程的指令由调度器分派，线程与 CUDA Core 没有固定的一对一绑定。Tensor Core 则执行特定形状、类型和布局的矩阵乘加 D=A×B+C。以 Hopper 的 WGMMA 为例，4 个连续 warp、共 128 个线程协作，B 从 shared memory 取，A 可来自 shared memory 或寄存器，累加结果分布在线程寄存器中。TMA 可由一个线程发起 global 到 shared 的异步 tile 拷贝，避免让每个元素经搬运线程的寄存器中转。通过双缓冲，生产者预取下一块、消费者计算当前块；使用前与复用前均需正确同步。',
    procedure: '保存为 tensor.py，分别运行 python tensor.py mm 和 python tensor.py mul。用 ncu --section ComputeWorkloadAnalysis --section InstructionStats python tensor.py mm 定位矩阵乘 kernel，再以 mul 替换 mm。对比计算流水线和 SASS。实际指令由硬件、库版本和形状共同决定；需要验证 TMA/WGMMA 时在 Hopper 上选择明确采用它们的 CUTLASS 内核。',
    check: '2048 方阵的 GEMM 按一次乘加 2 FLOP 计约 171.8 亿 FLOP，逐元素乘法约 419 万 FLOP，两项运行时间不能直接用来比较硬件峰值。预期 FP16 GEMM 可观察到矩阵乘加流水线活动；逐元素乘法走标量乘法。Hopper 上可能出现 HGMMA，其他架构或库内核也可能使用 HMMA。没有对应指令时记录实际路径。',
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
print('GPU:', torch.cuda.get_device_name(), '样本绝对误差:', (y[0, 0]-ref).abs().item())`,
    refs: [
      ['Hopper 架构 · SM 内部单元', 'https://developer.nvidia.com/blog/nvidia-hopper-architecture-in-depth/'],
      ['Hopper Tuning Guide · TMA', 'https://docs.nvidia.com/cuda/hopper-tuning-guide/#tensor-memory-accelerator'],
      ['CUTLASS · Warpgroup MMA', 'https://docs.nvidia.com/cutlass/4.8.1/media/docs/pythonDSL/guides/mma/wgmma_programming.html']
    ]
  },
  {
    id: 'flash',
    title: 'FlashAttention 省下的是什么',
    subtitle: '不保存完整的注意力分数矩阵，怎样仍然得到正确的 softmax？',
    concept: '对每个 query 行分块扫描 K、V，保留已见分数的最大值 m、指数和 l、加权输出累加值 u。新块使最大值从 m 变成 m′ 时，旧 l 和 u 都要乘 exp(m−m′)，再加上新块按 m′ 归一的贡献；最后输出 u/l。这样可在片上复用 tile，避免把完整的 N×N 中间矩阵写入显存。对稠密 attention，计算量仍随 N² 增长。单 token 解码时 query 长度是 1，读既有 KV cache 又是另一种访存问题。',
    procedure: '保存为 flash.py，在支持 Flash SDPA 的 NVIDIA GPU、相应 PyTorch CUDA 版本上运行。保持输入、精度、掩码与 dropout 相同，强制切换 math 和 flash 两个后端，检查最大绝对误差和增量峰值。若后端报不支持，记录报错与 GPU 型号；不要容许静默切换来完成这个对照。',
    check: 'B=1、H=8、N=2048 时，一张 FP16 分数矩阵理论占 64 MiB；N=4096 时为 256 MiB。实际 math 后端还可能使用 FP32 中间值，分配器测得的峰值取决于实现。预期 flash 的增量峰值较低，输出在 FP16 舍入误差内相近。把 N 加倍比较增长趋势；峰值只包括 PyTorch 张量分配器所记录的部分。',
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
            print(n, backend, '增量峰值 MiB:', round(mib, 2))
            if ref is None:
                ref = out
            else:
                print('最大绝对误差:', (out.float() - ref.float()).abs().max().item())
                torch.testing.assert_close(out, ref, rtol=5e-3, atol=2e-3)
            del out`,
    refs: [
      ['FlashAttention 原论文 · NeurIPS 2022', 'https://proceedings.neurips.cc/paper_files/paper/2022/hash/67d57c32e20fd0a7a302cb81d36e40d5-Abstract.html'],
      ['PyTorch · 指定 SDPA 后端', 'https://docs.pytorch.org/docs/stable/generated/torch.nn.attention.sdpa_kernel.html']
    ]
  },
  {
    id: 'profile',
    title: '用 Roofline 检验推理瓶颈',
    subtitle: '同一层权重，处理 1 个 token 和并行处理 128 个 token，瓶颈会改变吗？',
    concept: '一个 FP16 线性层 Y=XW，若每个输入和权重从显存读取一次、输出写一次，工作量约 2MKN FLOP，理想流量为 2(MK+KN+MN) 字节。两者之比是该流量假设下的算术强度。Roofline 取“相应精度的峰值算力”与“带宽 × 算术强度”的较小者。真实模型还有 KV cache、其他算子、调度和通信；这项实验只隔离线性投影。',
    procedure: '保存为 roof.py。python roof.py 用 CUDA events 在同一 stream 中计时。nsys profile --trace=cuda,nvtx -o roof python roof.py 定位 projection 区间。再对对应的 GEMM/GEMV kernel 用 Nsight Compute 的 SpeedOfLight、MemoryWorkloadAnalysis、SchedulerStats 查看 DRAM 字节、流水线和就绪 warp。基准时长取自独立计时，避免把 profiler 回放与插桩开销算入。',
    check: 'K=N=8192 时权重占 128 MiB。M 从 1 提高到 128，模型算术强度约从 1.00 到 124.12 FLOP/B。若每秒处理 token 增长同时实测权重读取字节/token 下降，支持权重复用解释；若 HBM 带宽低且计算管线也不忙，应查看并行度、访存延迟和启动间隙。永远使用所测实际 GPU 的显存带宽、对应精度及稠密峰值；Ada 显存是 GDDR 时同样可测 DRAM 流量。',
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
      ['Nsight Systems · CUDA 与 NVTX 时间线', 'https://docs.nvidia.com/nsight-systems/UserGuide/'],
      ['Nsight Compute · Roofline 与内存、调度指标', 'https://docs.nvidia.com/nsight-compute/ProfilingGuide/']
    ]
  }
];
