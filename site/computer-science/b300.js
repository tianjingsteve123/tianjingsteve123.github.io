/* Chinese field note at #notes/tensor. Keep the original notebook and lab IDs. */
window.mountB300 = function mountB300(chapter) {
  'use strict';
  const references = [
    ['Blackwell Ultra 的两颗裸片、SM 与 HBM3e（图 1、2）','https://developer.nvidia.com/blog/inside-nvidia-blackwell-ultra-the-chip-powering-the-ai-factory-era/'],
    ['GPU 计算能力表 · B300 为 10.3','https://developer.nvidia.com/cuda/gpus'],
    ['CUDA 编程指南 · 驻留上限、寄存器与共享内存','https://docs.nvidia.com/cuda/cuda-programming-guide/05-appendices/compute-capabilities.html'],
    ['CUDA 编程指南 · SIMT 与硬件多线程','https://docs.nvidia.com/cuda/cuda-programming-guide/03-advanced/advanced-kernel-programming.html'],
    ['Nsight Compute · SM 子分区、调度与停顿','https://docs.nvidia.com/nsight-compute/ProfilingGuide/'],
    ['CUDA 最佳实践 · FP32 吞吐与异步拷贝','https://docs.nvidia.com/cuda/cuda-c-best-practices-guide/index.html'],
    ['PTX 指令集 · m16n8k8 的寄存器坐标','https://docs.nvidia.com/cuda/parallel-thread-execution/#warp-level-matrix-fragment-mma-1688'],
    ['PTX 指令集 · ldmatrix 加载与转置','https://docs.nvidia.com/cuda/parallel-thread-execution/#warp-level-matrix-instructions-ldmatrix'],
    ['CUTLASS · tcgen05 的操作数、描述符和结果流向','https://docs.nvidia.com/cutlass/4.5.2/media/docs/pythonDSL/mma_docs/tcgen05_programming.html'],
    ['PTX 指令集 · 搜索 tcgen05.mma、kind::f16 和 tcgen05.commit','https://docs.nvidia.com/cuda/parallel-thread-execution/'],
    ['CUDA 编程指南 · TMA、异步拷贝和完成通知','https://docs.nvidia.com/cuda/cuda-programming-guide/04-special-topics/async-copies.html'],
    ['CUTLASS · 矩阵分块与流水线','https://docs.nvidia.com/cutlass/4.8.1/media/docs/cpp/efficient_gemm.html'],
    ['Turing 调优指南 · 对照上一代示例的发射与执行','https://docs.nvidia.com/cuda/turing-tuning-guide/index.html']
  ];
  const ref = (...ns)=>ns.map(n=>`<sup><a href="${references[n-1][1]}" title="${references[n-1][0]}" target="_blank" rel="noopener noreferrer" aria-label="来源 ${n}，${references[n-1][0]}">[${n}]</a></sup>`).join('');
  const names=['硬件','任务映射','调度','矩阵乘加','数据搬运','两条路径','矩阵分块','双缓冲','带宽','应用'];
  const part=(i,title)=>`<section id="b300-p${i}"><h2><span>${String(i).padStart(2,'0')}</span>${title}</h2>`;
  const table=(heads,rows)=>`<table class="btable"><thead><tr>${heads.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.map(([h,...cells])=>`<tr><th scope="row">${h}</th>${cells.map(c=>`<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const fig=(n,title,hint,contents,caption)=>`<figure class="bfig" id="b300-f${n}"><div class="bf-head"><strong>${title}</strong><small>${hint}</small></div>${contents}<figcaption><b>图 ${String(n).padStart(2,'0')}</b>${caption}</figcaption></figure>`;
  const draw=window.b300Figures;
  const root=document.createElement('div');
  root.lang='zh-CN';root.className='b300';
  root.innerHTML=`
  <div class="eyebrow">GPU 架构研究　/　BLACKWELL ULTRA　/　2026.12.26</div>
  <h1>B300 架构详解<br>从 256 个线程到一次矩阵乘加</h1>
  <p class="intro">一次矩阵乘法算完，线程 T0 的寄存器里写入了 204。算出 204 要用八对数，T0 自己只存了两对。其余六对从哪儿来？把一个 SM 放大，顺着这八对数就能看清 CUDA Core 和 Tensor Core 各自做什么。</p>
  <nav aria-label="本篇目录" class="bnav">${names.map((n,i)=>`<button type="button" data-part="${i+1}">${String(i+1).padStart(2,'0')} ${n}</button>`).join('')}</nav>
  <p class="bsummary">计算依据是 NVIDIA 公布的硬件规格和指令规则。图中的调度、搬运和流水线只演示先后关系，不能把每一步当成实测的时钟周期。</p>
  ${part(1,'放大一个 SM，看清两类计算核心')}
  <p>一张 B300 在 CUDA 中呈现为一个逻辑 GPU。封装里的两颗计算裸片通过 NV-HBI 互连。下面按 Blackwell Ultra 完整配置画出 160 个流式多处理器（Streaming Multiprocessor，SM）。具体型号和运行环境会影响可见的 SM 数量，程序可以读取 <code>multiProcessorCount</code> 核实。B300 的计算能力是 10.3。${ref(1,2)}</p>
  ${fig(1,'两颗裸片，一个逻辑 GPU','每格代表 1 个 SM',draw.chip(),'橙色小格是下一张图放大的对象。两侧各画 80 格便于计数，省略了 GPC、TPC 和缓存分片的物理布局。')}
  <p>SM 把调度器、寄存器、运算单元和片上存储放在一起。每个 SM 有四个子分区。普通 FP32 乘加用 CUDA Core，支持相应精度和形状的矩阵乘加可以交给第五代 Tensor Core。两者共用 SM 的资源，处理不同类型的指令。${ref(1,5)}</p>
  ${fig(2,'一个 SM 的内部','4 个子分区',draw.sm(),'每个蓝色小格代表一个常规计算核心。每组橙色方阵代表一个矩阵核心。图中省略了访存单元和执行部分特殊函数的 SFU。')}
  <div class="calc">每个 SM 有 4 × 32 = <b>128 个 CUDA Core</b>，另有 <b>4 个 Tensor Core</b>。<br>按 160 个 SM 计算，整卡共有 160 × 128 = <b>20,480 个 CUDA Core</b>，以及 160 × 4 = <b>640 个 Tensor Core</b>。两个数字统计的是不同硬件，不能相加来推算线程数或速度。</div>
  ${table(['位置','容量或最高规格','谁使用它'],[
    ['HBM3e','288 GB，8 TB/s','整卡存放权重、激活和输出。GB 和 TB/s 按十进制计。'],
    ['L2','GPU 级缓存','在多个 SM 间复用数据，命中后可省去一次显存读取。'],
    ['L1 与共享内存','每 SM 合计 256 KiB','其中共享内存最多 228 KiB。单个 block 最多使用 227 KiB，大容量需要显式申请。'],
    ['寄存器组','每 SM 65,536 个 32 位寄存器','65,536 × 4 B ÷ 1,024 = 256 KiB。各线程用来保存操作数和中间值。'],
    ['TMEM','每 SM 256 KiB','矩阵运算专用的 Tensor Memory，可保存累加值，部分指令也能从这里读 A。']
  ])}
  <p>容易混淆的是三个 256 KiB。共享内存与 L1 的合计容量、寄存器组和 TMEM 分别计量，三者不能任意互换。TMA 则是负责异步搬运数据的硬件。${ref(1,3,9)}</p>
  </section>
  ${part(2,'一个 block 落到哪里')}
  <p>启动一个 kernel，整个任务集合叫 grid。程序指定 block 的数量和每个 block 的线程数。GPU 把各个 block 分配给资源足够的 SM，再按线程的线性编号把同一 block 内的线程分成 32 个一组的 warp。warp 里的位置叫 lane，编号从 0 到 31。${ref(4)}</p>
  ${fig(3,'任务怎样映射到硬件','以一维启动为例',draw.map(),'横向看每一级任务使用的硬件。一个 SM 能同时容纳多个 block。每个线程有自己的指令进度和寄存器值。')}
  <h3>例题一　1,600 个 block 能同时驻留吗？</h3>
  <pre>kernel&lt;&lt;&lt;1600, 256&gt;&gt;&gt;(...);</pre>
  <div class="calc">一个 block 有 256 ÷ 32 = <b>8 个 warp</b>。<br>整个 grid 有 1,600 × 256 = <b>409,600 个线程</b>。<br>总计 1,600 × 8 = <b>12,800 个 warp</b>。</div>
  <p>假定全部 160 个 SM 都能工作，平均每个 SM 最终要处理 1,600 ÷ 160 = 10 个 block。B300 每个 SM 最多驻留 2,048 个线程、64 个 warp、32 个 block。只看这三项，取最小值即可。${ref(3)}</p>
  <div class="calc">线程限制　⌊2,048 ÷ 256⌋ = 8<br>Warp 限制　⌊64 ÷ 8⌋ = 8<br>Block 限制　32<br>最多同时驻留 <b>min(8, 8, 32) = 8 个 block</b>。<br>全卡最多驻留 160 × 8 = 1,280 个。即使首批放满，也有 1,600 − 1,280 = <b>320 个</b>要等空位。</div>
  <p>一个 block 结束就可以腾出资源，后续 block 不必等整批结束。若每线程要用 64 个寄存器，一个 block 就占 256 × 64 = 16,384 个寄存器。仅寄存器一项就把上限压到 65,536 ÷ 16,384 = 4 个 block。实际还要考虑分配粒度以及共享内存等资源。</p>
  <h3>例题二　定位第 522 个下标</h3>
  <p>两个长度为 1,024 的数组相加，启动 4 个 block，每个 256 个线程。编号从零开始，<code>blockIdx.x = 2</code>、<code>threadIdx.x = 10</code> 的线程负责下标 2 × 256 + 10 = <b>522</b>。它在本 block 的 W0，lane 为 10。这两个编号无法指定物理 SM 或 CUDA Core。</p>
  <pre>int i = blockIdx.x * blockDim.x + threadIdx.x;
if (i &lt; n) c[i] = a[i] + b[i];</pre>
  <p>一般情况下，warp 数等于 ⌈线程数 ÷ 32⌉。例如 48 个线程需要 2 个 warp，第二组只用 16 个 lane。即使有 32 个线程，遇到分支也可能只有一部分参与当前指令。</p>
  </section>
  ${part(3,'8 个 warp 如何轮流使用 128 个 CUDA Core')}
  <p>先让每个线程连续做两次 FP32 融合乘加（FMA）。输入已在寄存器中。第二条指令读取第一条的结果 x，所以调度器必须等 x 可用。</p>
  <pre>float x = fmaf(a, b, c);  // A，计算 a × b + c
float y = fmaf(x, p, q);  // B，计算 x × p + q</pre>
  ${fig(4,'四个调度器的发射顺序','可逐步切换 · 256 线程',`<div id="bw-warp"><svg role="img" aria-label="四个子分区的线程与计算核心，当前参与的 warp 下方有实线"></svg>
   <div class="bar"><button type="button" id="bw-back">上一步</button><button type="button" class="advance" id="bw-next">下一步</button><span class="pos" id="bw-count"></span></div><div class="msg" aria-live="polite" id="bw-msg"></div></div>`,'每个 W 下有 32 个线程。带下划线的 warp 正在发射指令。右侧方格表示执行资源。W0/W4 等配对只是一种示意，程序不能要求固定轮转。')}
  <p>以 S0 为例，W0 的 0–31 号线程先各算一个 x。W0 等待结果时，S0 可以选 W4，让 128–159 号线程使用同组执行资源。W0 的状态还在片上，等到 x 就绪就能继续。下一个就绪的 warp 也可能来自另一个 block。${ref(4,5)}</p>
  ${table(['看哪个量','在这个例子中是什么意思'],[
    ['发射','调度器把一条就绪指令交给相应的执行流水线。'],
    ['吞吐','按峰值算，B300 一个 SM 每周期可承接 128 份线程级 FP32 FMA。'],
    ['延迟','从发射 A 到能使用 x 的间隔。若没有其他可发射的指令，流水线就会出现空档。']
  ])}
  <div class="calc">一轮 FP32 FMA 需要 256 ÷ 128 = <b>2 个周期的峰值吞吐容量</b>。两轮合计 512 ÷ 128 = 4 个周期的容量。依赖等待和流水线排空会影响最后一个 y 到手的时间。${ref(6)}</div>
  <p>作为对照，Turing 一个 SM 有 64 个 FP32 核心、4 个调度器，最多驻留 32 个 warp。同一轮需要 256 ÷ 64 = 4 个周期的吞吐容量。Turing 上的具体依赖延迟不能直接套到 B300。${ref(13)}</p>
  <p>若只有这一个 block 驻留，warp 占用率是 8 ÷ 64 = <b>12.5%</b>。若达到 2,048 个驻留线程，线程数是 128 个 CUDA Core 的 16 倍。这个比值说明能保留多少执行状态，跟某个核心固定服务哪 16 个线程无关。</p>
  </section>
  ${part(4,'T0 只拿到两对数，为什么能收到 204')}
  <p>现在只观察 W0，T0 到 T31 指这个 warp 的 32 个 lane。我们在 B300 上沿用一条 Warp 级 PTX 矩阵乘加（MMA）指令。这样可以逐个核对输入和结果的位置。${ref(7)}</p>
  <span class="mathline">mma.sync.aligned.m16n8k8.row.col.f32.f16.f16.f32</span>
  <p><code>m16n8k8</code> 指输出有 16 行、8 列，每个输出沿 K 维累加 8 项。A、B 都用 FP16，C、D 用 FP32。令 C 全为零，就得到普通矩阵乘法。</p>
  <div class="calc"><b>D = A × B + C</b><br>A 为 16 × 8，B 为 8 × 8，C 与 D 均为 16 × 8。<br>第 i 行、第 j 列的结果为 D[i,j] = Σ<sub>k=0…7</sub> A[i,k] × B[k,j]。<br>为了能手算，取 A[i,k] = i + k + 1，B[k,j] = (k + 1) × (j + 1)。</div>
  ${table(['矩阵','全 warp 的元素','每个线程的片段'],[
    ['A','16 × 8 = 128','128 ÷ 32 = 4 个 FP16，打包进 2 个 32 位寄存器。'],
    ['B','8 × 8 = 64','64 ÷ 32 = 2 个 FP16，打包进 1 个 32 位寄存器。'],
    ['C、D','各 16 × 8 = 128','各 4 个 FP32，即各 16 B。累加时可以复用寄存器。']
  ])}
  ${fig(5,'从任意线程追到任意输出','32 个线程 · 128 个结果','<div id="b300-matrix"></div>','切换到 T0 的第二个结果 D[0,1]，留意 B 的来源变成 T4–T7。只有这条指令的片段布局适用这组坐标。')}
  <h3>例题三　把 T0 的四个输出算一遍</h3>
  <p>T0 有 A[0,0]、A[0,1]、A[8,0]、A[8,1]，数值为 1、2、9、10。B 只有 B[0,0]、B[1,0]，数值为 1、2。先看 D[0,0]，它要求 A 第一行与 B 第一列做点积，两边恰好都是 1 到 8。</p>
  <div class="calc">T0 提供的两对数　1 × 1 + 2 × 2 = 5<br>T1 提供的两对数　3 × 3 + 4 × 4 = 25<br>T2 提供的两对数　5 × 5 + 6 × 6 = 61<br>T3 提供的两对数　7 × 7 + 8 × 8 = 113<br><b>D[0,0] = 5 + 25 + 61 + 113 = 204</b></div>
  <p>矩阵运算单元把分散在各线程里的输入组合起来，按指令规定把 204 写回 T0。上面拆成四组，方便用纸笔验算。真正执行时，32 个线程共同完成这条指令，整个 warp 一次得到 128 个结果。</p>
  <p>B 的第 1 列是第 0 列的两倍。A 的第 8 行比第 0 行每项多 8。利用 1 + 2 + … + 8 = 36，就能算出其余三个数。</p>
  <div class="calc">D[0,1] = 204 × 2 = <b>408</b><br>D[8,0] = 204 + 8 × 36 = <b>492</b><br>D[8,1] = 492 × 2 = <b>984</b><br>任意格都满足 <b>D[i,j] = (204 + 36i) × (j + 1)</b>。</div>
  <h3>从线程编号反推矩阵坐标</h3>
  <p>设线程编号为 t，每四个连续的线程一组，组号 g = ⌊t ÷ 4⌋，组内位置 q = t mod 4。A 和 D 都取第 g 和 g + 8 行，列号为 2q 和 2q + 1。B 取第 g 列，行号为 2q 和 2q + 1。</p>
  <p>例如 T31 的 g = 7、q = 3。它拿到 A 的第 7、15 行与第 6、7 列的四个交点，B 的第 6、7 行与第 7 列的两个交点。切换图 05 的线程就能验证。</p>
  <h3>如果改用 CUDA Core</h3>
  <p>保持每个线程负责四个输出。计算一个输出时，线程要分八次取到所需的标量操作数，再把乘积累加到自己的 sum 中。</p>
  <pre>float sum = 0.0f;
for (int k = 0; k &lt; 8; ++k) {
    sum = fmaf(float(A[i][k]), float(B[k][j]), sum);
}
D[i][j] = sum;</pre>
  <div class="calc">总计 16 × 8 × 8 = <b>1,024 次标量乘加</b>。一次乘加计 2 个浮点操作，共 <b>2,048 FLOP</b>。<br>全 warp 都活跃时，按每条标量 FMA 指令完成 32 份乘加，需 1,024 ÷ 32 = <b>32 条 warp 级 FMA</b>。同样的计算可以用 <b>1 条上述 PTX MMA</b> 表达。</div>
  <p>两条路径的数学工作量一样。PTX 到机器指令的映射、数据搬运和流水线吞吐都会影响耗时，不能从 32 比 1 的指令数得到加速倍数。${ref(12)}</p>
  </section>
  ${part(5,'沿着 B[2,0]，从 HBM 走到 T0')}
  <p>把镜头对准数值为 3 的 B[2,0]。它由 T18 发起搬运，随后进入 T1 的寄存器，最终给 T0 收到的 204 贡献了 9。为什么会经过三个线程？</p>
  ${fig(6,'沿着一个元素看完整数据流','按先后顺序切换','<div id="b300-trace"></div>','W0 的 32 个线程共享一份输入。这里用 16 字节对齐的行主序 A、B，观察 cp.async 与 ldmatrix 的组合。')}
  <h3>例题四　共搬多少字节？</h3>
  <p>FP16 每个数 2 B。A 和 B 每行都有 8 个数，一行恰好是 16 B。选择每个参与复制的线程搬一行，就能把地址算清楚。</p>
  <div class="calc">A 占 16 × 8 × 2 = <b>256 B</b>，T0–T15 各发起一行。<br>B 占 8 × 8 × 2 = <b>128 B</b>，T16–T23 各发起一行。<br>输入共 256 + 128 = 24 × 16 = <b>384 B</b>。<br>B[2,0] 距 B 起始地址 (2 × 8 + 0) × 2 = <b>32 B</b>。所以搬这一行的是 编号 16 + 2 = 18 的线程 <b>T18</b>。</div>
  <p>这一步的 <code>cp.async</code> 可以将数据从全局内存异步复制到共享内存，省去中间寄存器暂存。全局地址命中缓存时，数据可以直接从缓存返回。T24–T31 虽然没搬这一批数据，随后仍参加矩阵加载和计算。${ref(6,11)}</p>
  <p>发起复制后，参与者先提交复制组并等待各自的复制完成，再按共享范围同步。仅 W0 共享时可在正确等待后用 <code>__syncwarp()</code>，跨 warp 共用时需要 block 级或等效的同步机制。只有数据可见，消费者才能读取。</p>
  ${fig(7,'共享内存如何分到寄存器','深色格子进入 T0',draw.load(),'A 由两块 8 × 8 组成。B 在共享内存里按行放置，加载时转置分发，得到 MMA 需要的列片段。')}
  <p><code>ldmatrix</code> 是 warp 协同加载。A 的 <code>.x2</code> 由前 16 个 lane 提供两块矩阵的行地址，B 的 <code>.x1.trans</code> 由前 8 个 lane 提供行地址。接收数据的是全部 32 个 lane。按上一节公式，B[2,0] 的持有者是 4 × 0 + ⌊2 ÷ 2⌋ = T1。${ref(8)}</p>
  <p>T1 同时持有 A[0,2] = 3。MMA 把 3 × 3 加进 D[0,0]，最终将 204 放进 T0 的寄存器。D 共 32 × 4 × 4 = <b>512 B</b>。还有后续 K 块时可继续累加，最后一次才写回全局内存。</p>
  </section>
  ${part(6,'Blackwell 把累加结果放到哪里')}
  <p>刚才的寄存器路径在 B300 上依然能用。改用第五代 <code>tcgen05.mma</code> 时，可以让矩阵运算单元直接读取共享内存中的 A、B，累加结果保存在专用的 Tensor Memory。这里选单个 CTA，也就是一个线程块，比较两条路径。${ref(9,10)}</p>
  ${fig(8,'同一块数据的两种走法','从上到下读',draw.routes(),'左侧由 32 个线程共同执行 warp 级 MMA。右侧的数据仍在共享内存中，描述符告诉硬件去哪里取、按什么布局读。')}
  ${table(['部件','它做什么','这里的例子'],[
    ['TMA','Tensor Memory Accelerator，按块异步搬运','一个选定的线程发起操作，硬件按 tensor map 指定的布局填充共享内存。'],
    ['Tensor Core','执行矩阵乘加','选定线程发起 tcgen05.mma，A 可来自共享内存或 TMEM，B 来自共享内存。'],
    ['TMEM','Tensor Memory，保留矩阵累加结果','乘加完成后，线程用 tcgen05.ld 读到寄存器，等待加载完成，再做缩放或写回。']
  ])}
  <p>TMA 从 Hopper 开始提供。引入 TMEM 后，Blackwell 的矩阵累加值可以在多次运算之间留在专用存储里。发起指令的线程提供控制信息，Tensor Core 执行整块乘加。输入片段随指令而变，图 05 的 T0–T31 分配规则不能直接搬到这条路径上。</p>
  </section>
  ${part(7,'把八块小矩阵拼成一次原生运算')}
  <p>一个 16 × 8 的结果块还不够大。以单 CTA、稠密 FP16 输入、FP32 累加、不带 <code>.ws</code> 的 <code>tcgen05.mma</code> 为例，M 可取 64 或 128，N 从 8 到 256、步长为 8，K 为 16。我们把八个小输出按四行两列拼起来。${ref(10)}</p>
  ${fig(9,'把 16 × 8 的结果扩展到 64 × 16','示例形状 m64n16k16',draw.tile(),'每个 D 小块为 16 × 8。矩阵格按行列编号对齐，横纵比例为方便阅读做了调整。')}
  <div class="calc">输出行数 4 × 16 = 64，列数 2 × 8 = 16。<br>把 A 右侧添 8 列零，B 下方添 8 行零。<br><b>A[64 × 16] × B[16 × 16] = D[64 × 16]</b><br>原来的 8 项贡献 204，新增 8 项贡献 0，因此 D[0,0] 仍为 <b>204</b>。</div>
  <p>这八块输出属于同一个更大的矩阵乘法。上下相邻的块可以共用 B 的列，左右相邻的块共用 A 的行。八组完全无关的输入不能这样直接拼接。</p>
  ${table(['矩阵','按显式补零计算','大小'],[['A','64 × 16 × 2 B','2,048 B'],['B','16 × 16 × 2 B','512 B'],['D','64 × 16 × 4 B','4,096 B']])}
  <p>每次搬入 (2,048 + 512) ÷ 1,024 = <b>2.5 KiB</b>，输出 4 KiB。实际执行的稠密乘加有 64 × 16 × 16 = 16,384 次，有效的只有 8,192 次。补零便于对照原例，真正优化时要把这笔代价算进去。</p>
  ${fig(10,'同一个 block 的 8 个 warp 怎样配合','一种可选分工',`<div class="trail">
    <div><b>W0 · 搬入</b>选出线程发起 TMA，写入下一块。</div>
    <div><b>W1 · 计算</b>待输入可用，选出线程发起矩阵乘加。</div>
    <div><b>W2–W5 · 取数</b>等 TMEM 结果就绪，协作取数和处理输出。</div>
    <div><b>W6–W7 · 辅助</b>整理下一批地址或协助写回。</div>
  </div><div class="b3-rail" aria-label="两条工作流汇合于 Tensor Core"><span>HBM → TMA → 共享内存</span><span>描述符与就绪信号</span><b>↓　Tensor Core　↓</b><strong>TMEM → 寄存器 → 输出 D</strong></div>`,'把不同工作交给不同 warp 称为 Warp Specialization。W 编号是示例，八个输出块与八个 warp 没有固定的一对一关系。')}
  </section>
  ${part(8,'让下一块数据赶在计算结束前到达')}
  <p>把 K 扩展到 64，这次用四块真实输入，每块 K = 16。将 A 按列切、B 按行切，每一对切片的矩阵乘积都是 64 × 16。四次结果累加到同一块 TMEM。</p>
  <div class="calc">D = A₀B₀ + A₁B₁ + A₂B₂ + A₃B₃<br>每批输入 2.5 KiB，两块共享缓冲至少需要 2 × 2.5 = <b>5 KiB</b>，另计对齐和同步开销。<br>四批输入合计 10 KiB。最终写回一次 D，共 4 KiB。</div>
  ${fig(11,'双缓冲让搬运与计算重叠','6 个阶段 · 4 批输入','<div id="b300-pipeline"></div>','横向读同一条流水线，纵向看同一阶段内的并行工作。缓冲 A、B 都存放一对输入切片，与矩阵 A、B 的名字无关。')}
  <p>注意 T2。TMA 要覆盖缓冲 A，必须先确认此前的 MMA 已经用完了它。另一个方向上，MMA 读取缓冲 B 前也要确认 TMA 已经搬完。前者防止旧数据被提前覆盖，后者防止新数据只读到一半。可以用完成通知与 <code>mbarrier</code> 等机制协调。${ref(10,11)}</p>
  <h3>例题五　重叠能省多少时间？</h3>
  <p>假设搬一次要 3 个时间单位，算一次要 5 个单位，两者可以完全重叠。暂不计写回和同步。</p>
  <div class="calc">串行执行需 4 × (3 + 5) = <b>32</b>。<br>双缓冲先搬 3，再经历 3 个重叠阶段，最后算 5。<br>3 + 3 × max(3, 5) + 5 = <b>23</b>。<br>节省 32 − 23 = <b>9</b> 个时间单位，理想加速约 32 ÷ 23 = <b>1.39 倍</b>。</div>
  <p>稳定阶段每一轮的时间才接近 max(搬运时间, 计算时间)。启动和排空仍然占时间，上面的 3 和 5 只是为了手算方便。</p>
  </section>
  ${part(9,'为什么显存带宽会限制矩阵吞吐')}
  <p>回到最初的 m16n8k8。假设 A、B 各从 HBM 读取一次，C 在片上清零，D 写回一次。忽略缓存复用、访存粒度和额外流量，计算每搬 1 B 能做多少次浮点操作，这就是算术强度。</p>
  <div class="calc">总数据量 = 256 + 128 + 512 = <b>896 B</b><br>计算量 = 2 × 16 × 8 × 8 = <b>2,048 FLOP</b><br>算术强度 = 2,048 ÷ 896 = 16 ÷ 7 ≈ <b>2.29 FLOP/B</b><br>带宽一侧的上限 = 8 × 10¹² B/s × 16/7 FLOP/B<br>≈ <b>18.29 × 10¹² FLOP/s，也就是 18.3 TFLOP/s</b>。</div>
  <p>Roofline 模型取计算峰值和带宽上限中较小的一项。18.3 TFLOP/s 只描述大量独立小块、满足上述流量假设时的带宽一侧。单个 warp 无法用满整卡。实测要查看 DRAM 字节数、缓存命中率和实际指令。${ref(1,5)}</p>
  <p>同一份 B 若被多个输出块重复使用，缓存或共享内存就有机会省掉 HBM 读取。矩阵分块先解决搬多少，双缓冲再解决要等多久。两项优化可以同时使用。</p>
  </section>
  ${part(10,'从一条指令回到模型推理')}
  ${fig(12,'同一个 SM 内的两条计算路径','从任务到结果',draw.summary(),'左边跟踪普通标量运算，右边选用 Blackwell 共享内存输入的矩阵运算。两条路径可以在同一个 kernel 里出现，图中略去了缓存命中和片上继续复用的分支。')}
  ${table(['工作负载','计算分工与值得检查的指标'],[
    ['QKV 投影','矩阵乘法可以使用 Tensor Core。检查形状、精度、布局和实际机器指令。'],
    ['QKᵀ 与 PV','矩阵乘加使用矩阵单元，掩码、缩放和地址计算使用常规单元。检查分块能否复用 K、V。'],
    ['Softmax','指数、最大值和求和依赖特殊函数、常规计算与归约。检查行内同步和中间结果读写。'],
    ['KV Cache','逐 token 解码经常要读较长的历史 K、V。检查每个 token 的读取量和 GQA 的复用。'],
    ['Paged Attention','查页表和地址计算需要常规单元，注意力运算仍可使用矩阵单元。检查访存是否连续。'],
    ['三角乘法更新','蛋白质模型中的成对特征可重排成矩阵收缩，门控与归一化也会产生读写。检查转置和临时缓冲。'],
    ['OpenMM / PME','非键相互作用涉及邻域表和逐对计算，PME 还涉及 FFT。先定位访存、计算或通信热点，再判断矩阵单元能否派上用场。']
  ])}
  <p>以 FlashAttention 为例，QKᵀ 算出一小块分数后就能更新在线 softmax 统计量，再与 V 做分块累加。这样可以省去把整个注意力分数矩阵写进 HBM、随后又读回的过程。</p>
  <p>回看开头的 204。在 warp 级 MMA 中，它按指令布局回到 T0 的寄存器。在这里选择的 Blackwell 原生路径中，它先留在 TMEM，等后续运算结束，再由负责输出的线程取回。数学结果相同，硬件保存和传递它的方式不同。</p>
  <nav class="linkrow" aria-label="继续阅读"><a href="#notes/warp">Warp 调度</a><a href="#notes/hbm">HBM 访存</a><a href="#notes/flash">FlashAttention</a><a href="#notes/kv">KV Cache</a><a href="#notes/profile">性能分析</a><a href="#notes/map/3-1">STREAM 实测资料</a><a href="#lab/note-tensor">矩阵乘法实验 →</a></nav>
  <h3>NVIDIA 官方资料</h3>
  <ol class="reading">${references.map(([label,url])=>`<li><a href="${url}" target="_blank" rel="noopener noreferrer">${label} ↗</a></li>`).join('')}</ol>
  <button type="button" class="breturn" data-part="0">↑ 回到本文开头</button></section>`;

  const original=document.createElement('details');
  original.className='b300-original';
  original.innerHTML='<summary lang="zh-CN">原英文笔记与方阵计算器 · CUDA Cores and Tensor Cores</summary>';
  const practice=chapter.querySelector('.practice');
  while(chapter.firstChild && chapter.firstChild!==practice)original.append(chapter.firstChild);
  const h=original.querySelector('h1'), h2=document.createElement('h2');
  h2.textContent=h.textContent;h.replaceWith(h2);
  chapter.prepend(root,original);
  const nav=root.querySelector('.bnav');
  const side=nav.cloneNode(true);
  side.className='b300-side';
  side.setAttribute('aria-label','B300 笔记章节');
  document.querySelector('#toc .contents').append(side);
  [...root.querySelectorAll('[data-part]'), ...side.querySelectorAll('button')].forEach(el=>el.onclick=()=>{
    const target=el.dataset.part==='0'?root:root.querySelector('#b300-p'+el.dataset.part);
    target.tabIndex=-1;
    target.focus({preventScroll:true});
    target.scrollIntoView({block:'start'});
  });
  const trace=root.querySelector('#b300-trace');
  const stops=[
    ['HBM 与 L2','全局地址 B + 32 B，值为 3。','全局读取先查缓存。只有缓存未能提供这批数据时才需要访问 HBM。'],
    ['T18 发起复制','cp.async 搬入 B 的第 2 行，共 16 B。','T18 发起搬运时，数据可以直接进入共享内存，无需先经过 T18 的通用寄存器。'],
    ['共享内存就绪','等待复制完成，参与线程同步。','搬运发起和搬运完成是两个不同的时刻。共享数据的线程需要正确同步。'],
    ['T1 持有输入','ldmatrix 把 B[2,0] 分到 T1。','按照列片段布局，T1 此时持有 B[2,0] 和 B[3,0]，数值是 3 和 4。'],
    ['Tensor Core 执行 MMA','A[0,2] × B[2,0] = 3 × 3 = 9。','整条 warp 指令组合所有输入。这一项给 D[0,0] 贡献了 9。'],
    ['T0 收到结果','D[0,0] = 204，落入 T0 寄存器。','T0 也收到了 408、492、984。结果位置由 MMA 片段布局决定。'],
    ['写回全局内存','整个 warp 共写出 128 个 FP32 值。','T0 写回其中四个。全局存储经过缓存系统，不能据此推断物理 HBM 写入的精确时刻。']
  ];
  const miniature = [
    '<path d="M6 23h56v8H6zM6 13h56v7H6zM6 3h56v7H6z"/><rect x="7" y="13" width="8" height="7" fill="#ffba62"/>',
    '<path d="M3 9h16v16H3zM50 9h16v16H50zM22 15h15v-6l10 8-10 8v-6H22z"/>',
    Array.from({length:32},(_,i)=>`<rect x="${3+8*(i%8)}" y="${2+8*Math.floor(i/8)}" width="6" height="6" fill="${i===16?'#af5300':'currentColor'}"/>`).join(''),
    '<rect x="2" y="5" width="64" height="24" rx="3"/><text x="34" y="22" fill="white">3　4</text>',
    '<path d="M5 2h58v30H5z"/><text x="34" y="22" fill="white">3 × 3</text>',
    '<rect x="3" y="4" width="62" height="26" rx="3"/><text x="34" y="22" fill="white">204</text>',
    '<path d="M6 23h56v8H6zM6 13h56v7H6zM6 3h56v7H6z"/><rect x="7" y="3" width="12" height="7" fill="#ffba62"/>'
  ];
  trace.innerHTML=stops.map(([name,description],i)=>`<div class="trace-step"><i>${i}</i><div><svg viewBox="0 0 68 34" aria-hidden="true" fill="currentColor" text-anchor="middle" font-size="14" font-weight="650">${miniature[i]}</svg><b>${name}</b><small>${description}</small></div></div>`).join('')+
    '<div class="bar"><button type="button">上一步</button><button type="button" class="advance">下一步</button><span class="pos"></span></div><div class="msg" aria-live="polite"></div>';
  const [prev,next]=trace.querySelectorAll('button');
  let time=0;
  function show(){
    trace.querySelectorAll('.trace-step').forEach((node,i)=>node.toggleAttribute('data-now',i===time));
    trace.querySelector('.pos').textContent=(time+1)+' / 7';
    trace.querySelector('.msg').textContent=stops[time][2];
    prev.disabled=time===0; next.textContent=time===6?'从头看':'下一步';
  }
  prev.onclick=()=>{time=Math.max(0,time-1);show();};
  next.onclick=()=>{time=(time+1)%7;show();};
  show();
  window.drawB300Matrix(root.querySelector('#b300-matrix'));
  window.drawB300Pipeline(root.querySelector('#b300-pipeline'));
  return window.drawB300Warp(root.querySelector('#bw-warp'));
};
