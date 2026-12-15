const inferenceLessons = [
  {
    id: 'kv',
    title: '算清一条请求的 KV 显存',
    subtitle: '同样是 8K 上下文，为什么两种模型能容纳的并发数会差很多？',
    concept: '在自回归 Transformer 中，已处理位置的 key 和 value 可供后续位置读取。普通全注意力模型每个序列的 KV 字节数为 2 × 层数 × 已缓存 token 数 × KV 头数 × 每头维度 × 每元素字节数。GQA 中要用 KV 头数；一个 KV 头可服务多个查询头。生成一个新 token，所有层都要追加对应位置的 K/V。',
    procedure: '用 Python 3 比较 8 个与 32 个 KV 头，并将上下文长度翻倍。再打开实际模型的 config.json，查 num_hidden_layers、num_key_value_heads 和 head_dim；无独立 head_dim 字段时，按该模型架构核对。此估计针对全注意力、未量化、单份 KV，不含权重、激活、页面取整与并行分片。',
    check: '32 层、8 个 KV 头、每头 128 维、BF16 时，每 token 占 128 KiB，8192 token 恰为 1 GiB。其余参数相同，换成 32 个 KV 头即为 4 GiB。若要测实际新增占用，读取 KV 池已用槽位；推理服务可能在启动时预分配显存，nvidia-smi 的进程读数可能几乎不动。',
    code: `# Python 3
layers, dim, element_bytes = 32, 128, 2
for kv_heads, length in [(8, 8192), (8, 16384), (32, 8192)]:
    per_token = 2 * layers * kv_heads * dim * element_bytes
    print(kv_heads, length, per_token // 1024, "KiB/token", per_token * length / 2**30, "GiB")`,
    refs: [['GQA 原论文', 'https://arxiv.org/abs/2305.13245'], ['PagedAttention 论文中的 KV 内存模型', 'https://arxiv.org/abs/2309.06180']]
  },
  {
    id: 'paged',
    title: '手算 PagedAttention 的页表',
    subtitle: '一个连续的提示词如何跨越不相邻的显存块？',
    concept: 'KV 缓存按固定 token 数划块，请求持有逻辑块到物理块的映射。对位置 t，逻辑块号为 t // B，页内偏移为 t % B，内核按表找到物理地址。请求增长时可以追加空闲块，不必整体搬迁。因果注意力仍能看到完整的有效历史。',
    procedure: '设块大小为 16 tokens，给 17 tokens 的请求分配物理块 7 和 2。用程序追踪最后两个 token 的位置，再将长度换成 16、17、31、32、33。比较为实际长度按需分块与为每条请求预留 64 个位置的容量。',
    check: '17 tokens 需两页、分配 32 个槽位，尾页空 15 个；第 16 个 token（下标 15）位于物理块 7 偏移 15，下标 16 切到块 2 偏移 0。长度 32 时尾部浪费归零；当长度增至 33，会申请第三页。仅凭节省槽位数无法推断解码延迟。',
    code: `# Python 3
B = 16
table = [7, 2, 9]
for t in (15, 16):
    logical, offset = divmod(t, B)
    print(t, "physical block", table[logical], "offset", offset)
for n in (16, 17, 31, 32, 33):
    pages = (n + B - 1) // B
    print(n, pages, "pages;", pages * B - n, "unused slots")`,
    refs: [['vLLM / PagedAttention 原论文', 'https://arxiv.org/abs/2309.06180']]
  },
  {
    id: 'radix',
    title: '用共享提示词验证 RadixAttention',
    subtitle: '重复一段长提示词，服务器究竟省下了哪部分工作？',
    concept: 'SGLang 的 radix tree 以 token 前缀为键，记录相应 KV 存储位置。新请求延用最长可用共同前缀，只需为剩余后缀做 prefill。后续生成仍要正常解码，并读取可见历史。模型看到的实际 token 序列决定能否复用，模板、空格和分词都可能改变分叉点。',
    procedure: '先按第 1 节“运行 SGLang 服务并建立可比较的基线”运行 v1.0.0。在同一空闲实例依次发送下面三条请求：首条建立缓存，第二条保留长前缀，第三条在首个词处修改。另起同配置进程并追加 --disable-radix-cache，重做相同顺序。比 native API 的 cached_tokens 和首 token 延迟；首个请求的额外预热不宜算入速度差。',
    check: '默认配置下第二条应有较多命中，第三条应明显减少；BOS 等少量公共 token 仍可能命中。禁用缓存时复用应消失。命中窗口受有效前缀、最末位置和页对齐等约束；用实际计数判断。若第二条也没有命中，先查请求路由、输入模板、两次请求间的缓存驱逐。',
    code: `# Python 3；先运行本机 SGLang 服务
import json, urllib.request
prefix = "A request enters the inference server. " * 90
for prompt in (prefix + "Explain A.", prefix + "Explain B.", "Different. " + prefix + "Explain B."):
    data = {"text": prompt, "sampling_params": {"temperature": 0, "max_new_tokens": 1}}
    req = urllib.request.Request("http://127.0.0.1:30000/generate",
        data=json.dumps(data).encode(), headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req) as response:
        meta = json.load(response)["meta_info"]
    print("prompt", meta.get("prompt_tokens"), "cached", meta.get("cached_tokens"))`,
    refs: [['SGLang / RadixAttention · NeurIPS 2024', 'https://proceedings.neurips.cc/paper_files/paper/2024/hash/724be4472168f31ba1c9ac630f15dec8-Abstract-Conference.html'], ['RadixCache 源码 · v1.0.0', 'https://github.com/sgl-project/sglang/blob/v1.0.0/python/sglang/srt/mem_cache/radix_cache.py']]
  },
  {
    id: 'batch',
    title: '按迭代重新组成解码批次',
    subtitle: '短请求结束后，下一条请求要等最长的那条吗？',
    concept: 'Continuous batching 的基本单位是一次模型迭代。每轮结束可以回收已完成请求的槽位，并接纳新请求。线上还要考虑新请求的 prefill、KV 容量、每轮的 token 预算与调度策略。提高并发可摊薄权重读取成本，但排队使单个用户的延迟上升。',
    procedure: '用下例模拟三个已到达请求，所需解码步数依次为 1、4、2，批容量为 2。将新请求只能在整批结束时进入的策略与每步可补位的策略比较。再用服务端压测在相同输入输出长度下扫描并发 1、4、16，同看总输出 tokens/s 和高分位 TTFT、ITL。',
    check: '理想化模拟中固定分批完成时间为 6 轮，逐轮补位只需 4 轮。这里假设每轮等时且忽略 prefill，不能将 6/4 当作 GPU 实测加速比。实测并发增加而吞吐趋平、尾延迟继续变差，说明已越过该负载下的吞吐拐点。',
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
    refs: [['Orca 的 iteration-level scheduling · OSDI 2022', 'https://www.usenix.org/conference/osdi22/presentation/yu']]
  },
  {
    id: 'pd',
    title: '给 Prefill / Decode 分离算一笔传输账',
    subtitle: '两组 GPU 独立扩容后，请求交接需要搬多少数据？',
    concept: 'Prefill 并行处理提示词，长提示可形成大矩阵计算；逐 token decode 在低并发时常受权重和 KV 读取限制。分离后两组 worker 可以采用不同并行度，也能隔离长 prefill 对 decode 的干扰。代价包括 KV 传输、目的端槽位分配、路由以及两组各自的排队。',
    procedure: '沿用 KV 显存示例的 1 GiB，先按两种实际有效带宽估算全量交接下界。具备两组设备时，记录每请求传输字节、起止时间、prefill/decode 队列和首两 token 时间；在相同 GPU 总数、到达率和长度分布下，与合并部署比较。端到端收益取决于传输与计算的重叠程度。',
    check: '有效带宽 25 GiB/s 和 100 GiB/s 时，理想全量传输分别需 40 ms 和 10 ms。若测得 25 GiB/s 却只观察到 5 ms 增量，应核对是否只传某个分片、是否复用已有 KV，或传输已被计算遮蔽。decode 组排队下降但交接变慢时，需要用 P95 TTFT 与 ITL 一起判读。固定服务目标，按“同时满足首 token 与生成间隔门槛的请求数 ÷ 测量秒数”计算 goodput，最后比较每个达标请求的资源成本。',
    code: `# Python 3；输入带宽单位 GiB/s，已经扣除协议开销
payload_bytes = 2**30
for gib_per_second in (25, 100):
    milliseconds = 1000 * payload_bytes / (gib_per_second * 2**30)
    print(gib_per_second, "GiB/s ->", milliseconds, "ms")`,
    refs: [['DistServe 论文', 'https://arxiv.org/abs/2401.09670'], ['SGLang PD 分离与 KV 传输 · v1.0.0', 'https://github.com/sgl-project/sglang/blob/v1.0.0/docs/docs/advanced_features/pd_disaggregation.mdx']]
  },
  {
    id: 'tier',
    title: '判断恢复 KV 是否比重算划算',
    subtitle: 'GPU 缓存装不下长文档时，CPU 命中能给用户省多少等待？',
    concept: 'HiCache 将前缀 KV 分布在 GPU 显存、主机内存和可选外部存储。命中较慢层需要先定位、取回并安置 KV。只有被省去的 prefill 时间足够长，读回才有延迟收益。热点前缀重复访问能摊薄写入代价，冷前缀则可能占用带宽和缓存空间。',
    procedure: '用实测的 payload、持续带宽、固定开销与冷 prefill 时间代入示例。线上依次跑设备热命中、仅下层可命中、全冷重算三组：使用相同 token 前缀，记录各层命中 token、搬运字节和 TTFT；用缓存统计确认上层确已驱逐，再归因于下层命中。',
    check: '示例的 512 MiB 在 16 GiB/s 链路上理想读回 31.25 ms，加 4 ms 固定开销为 35.25 ms。冷重算 60 ms 时理论可省 24.75 ms；冷重算 20 ms 时恢复反而慢 15.25 ms。例中无重叠，实际还需核对排队、并发争用和预取。',
    code: `# Python 3
restore_ms = 1000 * 0.5 / 16 + 4
for recompute_ms in (20, 60):
    print("restore", restore_ms, "ms; saved", recompute_ms - restore_ms, "ms")`,
    refs: [['SGLang 团队的 HiCache 设计与分层命中说明', 'https://www.sglang.io/blog/hicache']]
  },
  {
    id: 'speculate',
    title: '估算推测解码的盈亏点',
    subtitle: '草稿模型很快，为什么整条生成链仍然可能更慢？',
    concept: '草稿模型提出一串候选，目标模型用一次前向同时验证多个位置。经典精确采样用目标与草稿概率做接受或校正，使输出分布与目标模型一致；随机采样时不保证同一 seed 得到逐 token 相同的文本。首个不通过的位置会截断后续候选的复用。',
    procedure: '先做纸面模型：草稿 3 个 token，每个位置独立以概率 a 接受，忽略 EOS，一轮期望提交 1+a+a²+a³ 个 token。假设草稿加验证共耗 25 ms，目标单步 12 ms，分别取 a=0.8 和 0.2。上机后固定任务和负载，记录接受长度分布、每轮耗时、输出 token/s 与 P95 ITL。',
    check: 'a=0.8 时每轮期望 2.952 个 token、约 8.47 ms/token；a=0.2 时为 1.248 个、约 20.03 ms/token。前者快于 12 ms/token 的基线，后者更慢。若实测偏离，应首先替换独立接受率假设，直接用“总提交 token / 验证轮数”重算。',
    code: `# Python 3；假设所有轮次都无提前停止
for a in (0.8, 0.2):
    committed = sum(a**j for j in range(4))
    print("per round", round(committed, 3), "tokens;", round(25 / committed, 2), "ms/token")`,
    refs: [['Leviathan 等 · 精确推测解码算法，ICML 2023', 'https://proceedings.mlr.press/v202/leviathan23a']]
  },
  {
    id: 'serve',
    title: '运行 SGLang 服务并建立可比较的基线',
    subtitle: '怎样把一次请求成功变成一组能复验的延迟与吞吐记录？',
    concept: '固定服务器、模型和压测器版本，再固定并发、请求长度分布与随机种子。TTFT 从发出请求到收到首 token；ITL 是后续相邻 token 到达间隔；TPOT 是每个请求除首 token 后的平均输出时长。输出吞吐量按整个测量窗口统计，不能由一个用户的平均延迟直接推出。',
    procedure: '下面适用于 Linux、可用的 NVIDIA GPU 及 CUDA 13 兼容驱动。先在终端 A 创建环境、启动小模型，再到终端 B 激活同一环境请求 /v1/models 并压测。记录 GPU、驱动、SGLang 版本及模型 revision；复跑时锁定同一模型快照。对比并发 1、4、16 时保持其他设置一致，每档独立预热并重复至少三次。',
    check: '先确认 /v1/models 返回目标模型，再检查压测成功数是否为 80，输出 tokens/s、TTFT 和 ITL 是否都有记录。吞吐结论来自实际压测。若报 No module named，检查两个终端是否使用同一解释器与 v1.0.0；若连接失败，检查服务是否已经完成模型加载。16 GB 卡可先用并发 1；权重能加载与目标并发能跑通应分别验证。',
    code: `# 终端 A；需已安装 uv
uv venv --python 3.12
source .venv/bin/activate
uv pip install --prerelease=allow 'sglang==1.0.0'
sglang serve Qwen/Qwen3-0.6B --host 127.0.0.1 --port 30000

# 终端 B；切到创建 .venv 的目录
source .venv/bin/activate
curl -fsS http://127.0.0.1:30000/v1/models
python -m sglang.benchmark.serving --backend sglang --port 30000 --dataset-name random --random-input-len 256 --random-output-len 32 --random-range-ratio 0 --max-concurrency 16 --num-prompts 80 --seed 42 --output-file baseline.jsonl`,
    refs: [['Quickstart 与环境要求 · v1.0.0', 'https://github.com/sgl-project/sglang/blob/v1.0.0/docs/docs/get-started/quickstart.mdx'], ['在线压测与 Profiling · v1.0.0', 'https://github.com/sgl-project/sglang/blob/v1.0.0/docs/docs/developer_guide/benchmark_and_profiling.mdx'], ['压测器实现 · v1.0.0', 'https://github.com/sgl-project/sglang/blob/v1.0.0/python/sglang/benchmark/serving.py']]
  }
];
