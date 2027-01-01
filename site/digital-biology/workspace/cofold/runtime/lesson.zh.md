# 从一个 seed 到多卡共折叠，如何读懂 BioIR、cuEq 和 Fold-CP

同样有 4 张 GPU，可以同时计算 4 个 seed，也可以让 4 张卡共同容纳一个超长复合物。前者增加独立任务的吞吐量，后者解决单个任务的容量问题。要判断哪种安排有用，先把一次预测里重复的工作数清楚。

本节依据下方固定提交的代码和文档，算例均为手算。没有执行 GPU 作业、测得加速比或验证三套工具的端到端集成。托管 AlphaFold Server 的实际配置也不能从本地源码推定。

## 1. 一个 seed 控制哪些随机过程

一次查询可以包含多个模型 seed。每个 seed 对应一次主干计算过程，包含首次前向和 r 次额外回收。第 j 遍读取固定输入 X、上一遍的 single（逐 token）表示 s 与成对状态 z，以及当轮的 MSA 特征。末遍之后，同一份条件支持 S 条扩散轨迹，每条走 T 步。

```text
查询 → 取得或读取已有 MSA、模板
  ├─ seed A → 主干 1 → … → 主干 r+1 → 条件 A → S 条坐标轨迹 → 逐份评分
  └─ seed B → 主干 1 → … → 主干 r+1 → 条件 B → S 条坐标轨迹 → 逐份评分
```

官方 AF3 本地代码每遍拆分随机键，再打乱和截取 MSA。比对池较浅时，新一遍可能只改变行序。缓存数据库检索结果仍允许主干重新选行。扩散采样另取随机键。改变 seed 可能同时改变特征、主干和坐标噪声。要观察同一主干条件下的分散程度，可在该条件下增加 S。

[AF3 主干](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/model.py#L289-L339) · [MSA 抽样](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/evoformer.py#L209-L222) · [采样随机键](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/diffusion_head.py#L333-L376)

假设没有提前停止、重试或额外采样，每个 seed 只算一次主干流程，且每步都调用去噪器。下表按单条轨迹计工作量。

| 设置 | 主干总遍数 | 生成候选 | 轨迹步数之和 |
|---|---:|---:|---:|
| 1 seed × 20 samples，r=3，T=200 | 4 | 20 | 4,000 |
| 4 seeds × 5 samples，r=3，T=200 | 16 | 20 | 4,000 |
| 4 seeds × 5 samples，r=10，T=200 | 44 | 20 | 4,000 |

第二行若按 S 并行，每个 seed 有 200 次批量更新，共 800 次。把同一个 seed 拆成 5 个完整作业会重复执行主干。若还复用了相同的初始噪声，连候选都可能重复。记录每个候选的请求、模型版本、seed 和原始样本编号，排名另存一列。

## 2. 对照训练和推理的实际入口

原生 OpenFold3 基础训练配置均匀抽取 r=0 至 3，完整评估配置为 r=3、S=5、T=200。普通全模型训练只保留主干末遍的反向图。此前各遍仍产生末遍使用的状态，共享参数更新后作用于每一遍。短采样用 1 条 20 步轨迹且关闭梯度，另取 48 份加噪真值做并行单步监督。只在末端计算损失的 Looped Transformer 也可以完整反传。判断截断深度要找梯度开关。

[OF3 基础配置](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/config/model_config.py#L172-L188) · [末遍开关](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/model.py#L224-L240) · [训练调用顺序](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/model.py#L652-L723)

BioNeMo Inference Runtime（BioIR）负责适配模型、组织输入输出、选择内核及重放 CUDA Graph。模型仍是 PyTorch 模块。核对推理预算时，按工厂默认值、引擎配置、单条请求覆盖值的顺序追到实际前向参数。

| BioIR 提交 4d2c20e 的入口 | 额外回收 r | 样本 S | 步数 T |
|---|---:|---:|---:|
| [OpenFold3 工厂](https://github.com/NVIDIA-BioNeMo/BioNeMo-Inference-Runtime/blob/4d2c20e46befac7ac7283dfeedbb68564a3a5335/bionemo_ir/models/openfold3/factory.py#L45-L56) | 3 | 1 | 25 |
| [Protenix-v2 工厂](https://github.com/NVIDIA-BioNeMo/BioNeMo-Inference-Runtime/blob/4d2c20e46befac7ac7283dfeedbb68564a3a5335/bionemo_ir/models/protenix/factory.py#L52-L60) | 9 | 5 | 25 |

**相同提交的文档和代码有出入。** [架构文档](https://github.com/NVIDIA-BioNeMo/BioNeMo-Inference-Runtime/blob/4d2c20e46befac7ac7283dfeedbb68564a3a5335/docs/ref/architecture.md#L482-L492)仍写 200 步，[0.3.0 基准](https://github.com/NVIDIA-BioNeMo/BioNeMo-Inference-Runtime/blob/4d2c20e46befac7ac7283dfeedbb68564a3a5335/README.md#L205-L229)也用 200 步。上表是仓库工厂实际返回值，安装包可能不同。比较前显式核对 `recycling_steps`、`diffusion_samples` 和 `num_sampling_steps`。[参数合并](https://github.com/NVIDIA-BioNeMo/BioNeMo-Inference-Runtime/blob/4d2c20e46befac7ac7283dfeedbb68564a3a5335/bionemo_ir/experimental/workflows/tasks/folding/adapter.py#L258-L280) · [请求覆盖](https://github.com/NVIDIA-BioNeMo/BioNeMo-Inference-Runtime/blob/4d2c20e46befac7ac7283dfeedbb68564a3a5335/bionemo_ir/experimental/workflows/tasks/folding/engine.py#L282-L316)

请求的 `random_seed` 进入特征处理，显式 `sampling_seed` 可覆盖模型推理侧种子。BioIR 的 OF3 用它初始化每遍选行共用的生成器，并把同一整数传给扩散采样器。每遍重新选行，缓存的是可用行索引。只改这个种子仍可能同时改变 MSA 和扩散。原生 OF3 另有自己的随机流。做回收消融时应记录各遍有效行、采样起点噪声或生成器状态、样本顺序与形状。固定一个整数不能保证跨后端逐位相同。

[种子约定](https://github.com/NVIDIA-BioNeMo/BioNeMo-Inference-Runtime/blob/4d2c20e46befac7ac7283dfeedbb68564a3a5335/docs/ref/api.md#L637-L650) · [逐遍选行](https://github.com/NVIDIA-BioNeMo/BioNeMo-Inference-Runtime/blob/4d2c20e46befac7ac7283dfeedbb68564a3a5335/bionemo_ir/models/openfold3/modeling.py#L369-L394) · [传给采样器](https://github.com/NVIDIA-BioNeMo/BioNeMo-Inference-Runtime/blob/4d2c20e46befac7ac7283dfeedbb68564a3a5335/bionemo_ir/models/openfold3/modeling.py#L563-L620) · [原生 OF3](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/runner.py#L933-L958)

**生成数和交付数分开记。** [引擎默认](https://github.com/NVIDIA-BioNeMo/BioNeMo-Inference-Runtime/blob/4d2c20e46befac7ac7283dfeedbb68564a3a5335/bionemo_ir/experimental/workflows/tasks/folding/adapter.py#L106-L129)的 `all_samples=False` 只读出最优候选。评估 best-of-S 要读出全部样本，还要检查后续 `keep` 是否截断。

## 3. 哪些加速会改变预测

- **分块与缓存。** `chunk_size` 把一次运算分批完成。减小它可降低临时显存，可能增加启动次数，回收深度不变。[OF3 缓存](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/model/structure/diffusion_module.py#L152-L200)可保留与时间无关的成对条件或逐层偏置。噪声条件每步更新，换权重、掩码或主干状态后要重建缓存。
- **执行重放。** [CUDA Graph](https://github.com/NVIDIA-BioNeMo/BioNeMo-Inference-Runtime/blob/4d2c20e46befac7ac7283dfeedbb68564a3a5335/docs/ref/architecture.md#L343-L382)可捕获重复区域，减少内核调度开销。新形状可能需要重新捕获或回到普通执行。记录预热与稳态两组时间。
- **采样算法。** 两个工厂对应的[OF3](https://github.com/NVIDIA-BioNeMo/BioNeMo-Inference-Runtime/blob/4d2c20e46befac7ac7283dfeedbb68564a3a5335/bionemo_ir/models/openfold3/config.py#L251-L278)和[Protenix](https://github.com/NVIDIA-BioNeMo/BioNeMo-Inference-Runtime/blob/4d2c20e46befac7ac7283dfeedbb68564a3a5335/bionemo_ir/models/protenix/config.py#L283-L302)配置默认使用 Blitz，在对数噪声轴等距取点并做指数更新。Karras 路径使用幂次日程和欧拉更新。只对齐步数仍会留下算法差异。
- **预测复用。** `frame_reuse_period="auto"` 在上述配置的 25 步时关闭复用。100、150、200、400 步时，在允许复用且停止额外增噪的尾段，每 4 步重新求值，其间把先前预测映射到当前刚体坐标系。最后 2 步重新求值。积分步数仍在，实际网络调用数可下降。基线可设为 0 关闭复用，另测质量变化。[复用限制](https://github.com/NVIDIA-BioNeMo/BioNeMo-Inference-Runtime/blob/4d2c20e46befac7ac7283dfeedbb68564a3a5335/bionemo_ir/_torch/sampling/frame_reuse.py#L123-L161) · [尾段规则](https://github.com/NVIDIA-BioNeMo/BioNeMo-Inference-Runtime/blob/4d2c20e46befac7ac7283dfeedbb68564a3a5335/bionemo_ir/_torch/sampling/frame_reuse.py#L52-L59)

## 4. cuEquivariance 和 Fold-CP 在哪里相接

cuEquivariance（cuEq）提供单卡算子。原生 OF3 可为训练和评估分别设置 `use_cueq_triangle_kernels`，基础配置两处均关闭。三角注意力会按长度、头维和精度判断能否走该路径。BioIR 也有直接调用 cuEq 的后端。应以性能跟踪确认实际内核。仅凭开关无法判断所有层都加速，也无法推断网络整体具备 SE(3) 等变性。

[OF3 开关](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/config/model_config.py#L92-L120) · [回退逻辑](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/model/primitives/attention.py#L64-L82) · [BioIR 调用](https://github.com/NVIDIA-BioNeMo/BioNeMo-Inference-Runtime/blob/4d2c20e46befac7ac7283dfeedbb68564a3a5335/bionemo_ir/_torch/attention_backend/triangle_attention/cuequiv.py#L40-L106) · [cuEq 前向与反向限制](https://github.com/NVIDIA/cuEquivariance/blob/4c5b6babab283a63edee0637a4fae9627a591716/cuequivariance_torch/cuequivariance_torch/primitives/triangle.py#L128-L138)

Fold-CP 让多个进程共同处理同一复合物。取 N=4096、Cz=128、BF16，单个 z 张量占 `4096²×128×2=4 GiB`。在 2×2 网格上，每卡存 `[2048,2048,128]`，占 1 GiB。两个非对角块保留跨区相互作用。s 按行切分、按列复制。MSA 同时切行与 token。原子随所属 token 分配，边界窗口需交换数据。这里只算一份 z，峰值还要计入权重、临时张量、通信缓冲和训练状态。[二维布局](https://github.com/NVIDIA-BioNeMo/boltz-cp/blob/dedfdba3f33fd650aeb8f2da1005b44ebd03f95e/plugins/fold-cp/reference/cp_tech_guide.md#L250-L367)

二维三角注意力把 Q 留在本卡，轮转 K、V、掩码和偏置。每块可调用 cuEq 并返回局部输出和归一化统计。若两块局部结果分别为 2、10，softmax 分母分别为 1、3，全局结果为 `(1×2+3×10)/4=8`。直接平均会得到 6。实际实现用对数归一化统计稳定合并。反向在本地累加 dQ，将 dK、dV 和偏置梯度送回所属进程。二维三角乘法另走分布式批量矩阵乘法。

[本地 cuEq 调用](https://github.com/NVIDIA-BioNeMo/boltz-cp/blob/dedfdba3f33fd650aeb8f2da1005b44ebd03f95e/src/boltz/distributed/model/layers/triangular_attention.py#L725-L752) · [跨卡合并与反向](https://github.com/NVIDIA-BioNeMo/boltz-cp/blob/dedfdba3f33fd650aeb8f2da1005b44ebd03f95e/plugins/fold-cp/reference/cp_tech_guide.md#L787-L796) · [三角乘法](https://github.com/NVIDIA-BioNeMo/boltz-cp/blob/dedfdba3f33fd650aeb8f2da1005b44ebd03f95e/plugins/fold-cp/reference/cp_tech_guide.md#L1275-L1277)

## 5. 按任务选择部署方式

1. **单个样本能装下。** 多个独立请求或 seed 先用模型副本并行。训练的数据并行在不同批次上计算并同步梯度。样本并行可在同一主干条件下分派轨迹，需要明确共享条件的传递方式。
2. **单个样本装不下。** 先定位瓶颈，再测试分块、缓存策略及已适配的 CP。Fold-CP 是 Boltz-2 训练和推理验证项目。二维预测指南要求预处理输入、平方数 CP 规模，分布式模板模块尚未实现。仓库另有一维布局。8 卡可按 2 份数据并行副本、每份 4 卡协作来安排，每组共同处理一份上下文。训练时组内广播回收与采样步数，确保通信顺序一致。前几遍即便关闭梯度也要通信。[预测限制](https://github.com/NVIDIA-BioNeMo/boltz-cp/blob/dedfdba3f33fd650aeb8f2da1005b44ebd03f95e/docs/boltz2_cp_prediction.md#L66-L149) · [一维布局](https://github.com/NVIDIA-BioNeMo/boltz-cp/blob/dedfdba3f33fd650aeb8f2da1005b44ebd03f95e/src/boltz/distributed/data/module/placements_1d.py#L22-L38) · [组内广播](https://github.com/NVIDIA-BioNeMo/boltz-cp/blob/dedfdba3f33fd650aeb8f2da1005b44ebd03f95e/src/boltz/distributed/model/models/boltz2.py#L680-L708)
3. **先查集成边界。** [BioIR 支持表](https://github.com/NVIDIA-BioNeMo/BioNeMo-Inference-Runtime/blob/4d2c20e46befac7ac7283dfeedbb68564a3a5335/docs/ref/support-matrix.md#L31-L113)列出 OF3、Protenix-v2、OpenDDE v2.0.0 和 Boltz-1/2 折叠工作流。Boltz-2 affinity 走独立实验性评分流程。该版 `build_workflow` 只支持独立副本，单次前向 CP 仍在规划中。两边都能调用 cuEq 并不说明 BioIR 已接入 Fold-CP。官方 AF3、Mol-1、OFold-High 也不能据此视为已适配。训练需要原生训练器或已验证的分布式实现。
4. **最后测收益。** 固定权重、特征、种子、候选预算、采样算法和排序规则。分别报告冷启动、同步前向、端到端时间、峰值显存、含失败任务的 GPU 小时，以及有参考真值时的 DockQ、明确版本的 lDDT 和碰撞率。BioIR 的前向基准排除了特征处理、传输、写盘与评分，不能直接用作整条作业的加速比。
