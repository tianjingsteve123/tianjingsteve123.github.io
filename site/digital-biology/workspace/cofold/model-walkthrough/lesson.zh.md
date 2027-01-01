# OpenFold3 一次训练、一次预测，逐行追到梯度和输出

以下行号对应 [OpenFold3 914f5877](https://github.com/aqlaboratory/openfold-3/tree/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3)。路径从 `openfold3/` 起算。文中简称 `model.py`、`runner.py` 和 `config/model_config.py` 均在 `projects/of3_all_atom/`。去噪器在 `core/model/structure/diffusion_module.py`。这里按固定提交做源码推演，未执行 GPU 训练或推理。

## 一张图分开三个计数器

```text
一个查询 × 一个模型 seed
    │
    ├─ 输入编码一次 ────────────────────────────────────┐
    │                                                  │
    └─ 主干第 1 遍 → 主干第 2 遍 → … → 主干第 r+1 遍 ←─┘ 每遍读取初始嵌入
          └──────── 只向后传递 s、z 的值 ────────┘
                                      │
                    ┌─────────────────┴────────────────┐
                    │                                  │
             采样 S 条坐标轨迹                    距离图头读取 z
             每条走 T 个区间                         │
                    │                                  │
             置信度头看预测坐标                     距离图损失
                    │
             有真值时选等价链排列
                    │
             常规训练另加 K 份噪声
                    │
             一次并行监督去噪 → 扩散损失
```

主干重复的是用同一组参数更新表征。采样重复的是用同一去噪器从当前坐标估计干净坐标，再向下一噪声水平推进。监督去噪一次处理多个噪声水平。图中箭头表示数据依赖，反向路径见下表。

| 计数 | 此版本基础配置 | 对应源码 |
|---|---|---|
| 额外回收数 r | 训练均匀抽 0、1、2、3，评估固定 3。主干总遍数为 r+1 | `config/model_config.py` L172–188，`model.py` L652–663 |
| 训练短轨迹 | S=1，T=20 | `model.py` L363–373 |
| 训练并行噪声副本 | K=48 | `model.py` L470–495 |
| 完整评估或预测 | 每个 seed 有 S=5，T=200 | `config/model_config.py` L180–188 |
| 层数 | 每遍主干的 MSA 栈 4 层，PairFormer 栈 48 层，每次去噪的 token Transformer 24 层 | `config/model_config.py` L277、301、366 |

表中数值来自基础配置。预设、权重版本和用户覆盖值会改变实际执行。记录运行时合并后的配置，尤其要分清额外回收和总遍数。其他实现的默认 10 次回收不能直接套用。

## 一次训练批次如何产生梯度

设每张卡处理一个结构，N 为 token 数，A 为展平后的原子数，M 为本遍读取的 MSA 行数。假定本批抽到 r=2，外层允许求导，训练全部模块。

### 1. 先确定谁负责反向

`runner.py` L89–101、561–565 根据逐样本梯度裁剪选路径。基础配置开启此项，见 `config/model_config.py` L155–163。手动路径在 L388–449 检查每卡批量为一，多进程时要求 DDP。每个微批先清参数梯度，在 `no_sync()` 环境中完成前向、损失和 `manual_backward(loss)`。这让本地裁剪先看到单个结构的梯度。关闭此项时 L526–565 返回损失，Lightning 负责反向和更新。

### 2. 初始输入只编码一次

`model.py` L208–224 调用 `InputEmbedderAllAtom`。在 `core/model/feature_embedders/input_embedders.py` L131–176，原子编码结果与残基类型、MSA profile 和平均缺失特征按通道拼成 `s_input[B,N,Cin]`。其线性投影给出初始单表征。成对表征分别投影位置 i、j，再加相对位置和 token 间键特征。

```text
s_init[i] = Ws · s_input[i]
z_init[i,j] = Wi · s_input[i] + Wj · s_input[j] + relpos[i,j] + bond[i,j]
pair_mask[i,j] = token_mask[i] × token_mask[j]
```

回收状态从零开始。初始嵌入保留一条直接通向末遍的路径。若在循环外就把这些初始张量分离，训练信号会改变。

### 3. 三遍主干各做了什么

`model.py` L224–325 的顺序是回收 z、加入模板、生成当轮 MSA 表征、更新 z、回收 s、运行 PairFormer。可将第 j 遍压缩为

```text
z_in = z_init + Wrz · LN(z_prev)
z_msa = MSAStack(m_j, z_in + Template(z_in))
s_in = s_init + Wrs · LN(s_prev)
(s_j, z_j) = PairFormer(s_in, z_msa)
```

这里 `m_j[B,M,N,Cm]` 在每遍重新生成，MSA 栈最后只输出 `z[B,N,N,Cz]`。见 `core/model/latent/msa_module.py` L180–191、258–280、399–406。PairFormer 的每个块先更新 z，再让 s 的注意力读取新 z 作为偏置，最后更新 s 的过渡层，见 `core/model/latent/pairformer.py` L177–214。

| 本批第几遍 | 输入回收状态 | 本遍是否保留反向图 | 传给下一步 |
|---|---|---|---|
| 第 1 遍 | 零 | 否 | s₁、z₁ 的数值 |
| 第 2 遍 | s₁、z₁ | 否 | s₂、z₂ 的数值 |
| 第 3 遍 | s₂、z₂ | 是 | 有梯度路径的 s₃、z₃ |

精确条件是 `外层启用梯度 && 最后一遍 && !train_confidence_only`。仅执行 `eval()` 并不关闭梯度。堆栈重算是另一层决策，`pairformer.py` L459–468 在禁用梯度时关闭激活检查点。重算可以省下末遍的部分激活内存，无法恢复已截断的历史。

### 4. 只训练末遍为什么会改变第一遍

把共同的输入嵌入记作 e，回收状态记作 h=(s,z)，本遍随机输入记作 ξ。共同变换为 hⱼ=Fθ(e,hⱼ₋₁,ξⱼ)。在第三遍中，计算实际等价于 Fθ(e,stopgrad(h₂),ξ₃)。当前损失对共享参数的局部导数仍存在。优化器更新了 θ 后，下个批次第一遍也调用新的 Fθ。r=0 时，直接接受末遍监督的正是从零状态出发的第一遍。r>0 时，同一函数学习处理自己产生的中间状态。

用一个能手算的例子看清代价。令 h₀=0，hⱼ=θhⱼ₋₁+1，θ=0.5，损失为 (h₃−2)²/2。三遍得到 1、1.5、1.75。截断时 ∂h₃/∂θ=h₂=1.5，所以梯度是 −0.375。完整展开时 h₃=θ²+θ+1，导数为 2θ+1=2，所以梯度是 −0.5。二者在这个例子里都推动 θ 增大，方向在一般模型里未必一致。

这和 Looped Transformer 共享了重复调用同一组参数的思路。比较训练方式应分别问三个问题。损失放在哪些步，反向展开多少步，每步又看到哪些外部输入。只在末步计算损失的 Looped Transformer 仍可沿所有历史步反向。也有实现只回传最后 k 步，或对多个深度加监督。此处主干对应 k=1，额外保留初始嵌入的直接路径。增加推理遍数有可能改善结果，也可能饱和或退化，源码未给出收敛保证。

### 5. 真正的扩散梯度来自哪里

`model.py` L670–723 先给主干和批张量添加单例样本轴。训练先在 L384–411 的 `no_grad()` 内跑一条短轨迹，得到 `atom_positions_predicted[B,1,A,3]`。有真值时，L694–709 用预测结构解析等价链排列，并更新真值和掩码。因此损失函数要读取模型返回的新 batch。

随后 L470–513 把对齐真值复制 K 份，按已解析原子掩码居中并随机增强。对每份抽 n 和独立坐标噪声 ε，令 t=σdata·exp(−1.2+1.5n)，x̃=x+tε。一次带梯度的去噪产生 `atom_positions_diffusion[B,K,A,3]`。48 份噪声同时贡献监督，彼此之间没有 48 次连续更新。

| 损失路径 | 可以更新谁 | 梯度边界 |
|---|---|---|
| 距离图 | 距离图头，以及经末遍 z 可达的主干与输入嵌入 | `core/model/heads/head_modules.py` L169–171 在 detach 前计算 |
| 置信度 | 置信度分支的嵌入、PairFormer 和对应预测头 | 同文件 L173–177 对输入、主干 s/z 与预测坐标执行 detach 和 clone |
| 监督扩散 | 单步去噪器，以及经有效条件连接的末遍主干和输入嵌入 | `model.py` L491–506 直接调用可求导模块。短采样轨迹保持无梯度 |

`core/loss/loss_module.py` L40–88 将各自已加权的项相加，返回用于反向的标量和用于记录的分解。只训置信度时，`runner.py` L113–139 另会冻结名单外的参数，主干末遍也不建图，监督去噪被跳过。

### 6. 反向后什么时候更新模型

`runner.py` L449–468 在单例裁剪后写独立累积器。没有有效置信度监督的结构不计入相应参数的参与次数。到达累积边界或本轮最后一批后，先跨进程同步并按参数参与数求平均，再执行 Adam、学习率调度及清空累积器。见 `core/utils/grad_manager.py` L183–315 和 `runner.py` L861–895。EMA 在 L770–795 的更新边界推进。验证时 L595–608 临时换入可用的 EMA，L836–850 再恢复原权重。

## 一次预测，从 seed 走到结果文件

### 1. 哪些随机数会变

`run_openfold.py` L157–178、291–297 把模型种子数量和每次扩散样本数写入不同设置。`entry_points/validator.py` L353–399 默认种子列表是 `[42]`。显式指定种子数量时，CLI 以 42 初始化 Python 随机流再抽整数。因此指定数量为一也未必得到整数 42。省略 data_seed 时沿用首个模型种子，见 L653–665。

`core/data/framework/single_datasets/inference.py` L376–396 用每个条目的种子构建局部 Python 和 Torch 生成器。进入 `runner.py` L933–960 后，先跳过无效或重复条目，再用 `seed[0]` 重置模型侧全局随机流。此处假定批量为一。训练抽回收数使用模型构造时另建的 NumPy 生成器，见 `model.py` L77。预测回收数直接读配置。

### 2. 每遍 MSA 会变多少

`config/model_config.py` L257–267 的基础设置对全部 MSA 行采样，目标深度上下限都是 1024。每遍都会调用嵌入器，过滤逻辑见 `core/model/feature_embedders/input_embedders.py` L390–421、513–578。

- 有效行多于目标深度时，随机排列后截取子集。有效行数等于目标时，集合不变，顺序可变。
- 有效行不足时全部保留，再从已有无效行补足可用数量。填充行的掩码仍为零，新增的有效进化信息可能为零。
- 另一条 main-only 路径保留配对行，对各链主 MSA 独立打乱，见 L265–353。两项都关闭时，嵌入器跳过这两种抽样。

因此，固定整数 seed 后改变 r，仍可能因 MSA 抽样消耗的随机数不同而改变初始坐标噪声。若想归因给回收本身，应记录每遍选中的有效行及采样开始时的随机状态。仅固定同一个整数无法隔离这两条路径。

### 3. 从五条初始坐标到五份结构

`diffusion_module.py` L65–102 生成 T+1 个端点。设 u=i/T，则 cᵢ=σdata·[(1−u)s_max^(1/p)+u s_min^(1/p)]^p。L490–536 从 c₀·N(0,I) 初始化 `[B,S,A,3]`，预计算一份固定 pair 条件。每步重算含噪声信息的 single 条件。固定的 pair 信息只需保存条件化的 z 或逐层偏置之一，见 L180–200、263–285。

L402–440 对相邻端点执行以下更新。令 d=σdata。D 是当前去噪器输出，v 是原子解码器预测的更新。

```text
γ = γ₀  若 cᵢ₊₁ > γmin，否则为 0
t = (1 + γ)cᵢ
x̃ = 随机刚体增强(x) + noise_scale · √(t² − cᵢ²) · ε
D = d²x̃/(d²+t²) + dt·v/√(d²+t²)
x_next = x̃ + step_scale · (cᵢ₊₁−t) · (x̃−D)/t
```

L287–341 的网络先按原子掩码清理输入，用 x̃/√(d²+t²) 编码局部原子，再经 token Transformer 与原子解码器求 v。噪声条件使用 0.25·log(t/d) 的 Fourier 特征，见 `core/model/layers/diffusion_conditioning.py` L143–154。这里的 d=16 是数据尺度。控制额外增噪的阈值是另一参数 γmin，基础值为 1.0，见 `config/model_config.py` L39、391–402。没有依据把这两个标量解释成其他模型的 token-refiner 门控。

### 4. 算一次成本，再看一次评分

假设一条查询、两个不同模型种子、每种子五条轨迹、r=3、T=200，且均成功完成标准采样，无额外采样分支。

| 量 | 计算 | 结果 |
|---|---|---|
| 主干总遍数 | 2×(3+1) | 8 |
| 输出候选 | 2×5 | 10 |
| 采样器内批量去噪调用 | 2×200 | 400 |
| 按单条轨迹折算的去噪步数 | 2×5×200 | 2,000 |

这些计数不能直接换算成运行秒数。五条轨迹共用主干及固定条件，批量执行受内存、内核和分块影响。`diffusion_module.py` L529–587 的可选二次采样还会增加末段调用。分块只改变一次计算如何分配，未增加模型的回收深度。

`runner.py` L901–931 和 `core/metrics/aggregate_confidence_ranking.py` L33–109 从 logits 提取置信度。输出回调在 `core/runners/writer.py` L191–274、303–337 按查询、种子和从 1 开始的样本号写结构及汇总 JSON。可选完整文件含 pLDDT、PDE 和 PAE。恢复时 `entry_points/experiment_runner.py` L762–797 以该种子下所有样本的结构文件存在为完成条件。做评估还要独立核对评分文件是否完整。

**验证选模与线上排序要分开报告。** `core/metrics/model_selection.py` L74–122 对每个目标先以全局预测距离误差最小选 top-1，再对每项真实指标取样本中的最优值，最后各占一半。例如三份候选的真实 lDDT 为 0.60、0.80、0.70，若置信度选了第一份，则 top-1 为 0.60，best-of-3 为 0.80，混合指标为 0.70。部署时看不到真实 lDDT。比较模型应同时写明候选预算、排名规则、失败率和运行成本。

## 源码自检清单

以下是仓库测试入口和建议观察量，未在此重新运行。

| 入口，路径从 openfold3/tests 起 | 能核对什么 | 仍需单独检查什么 |
|---|---|---|
| `test_of3_model.py::TestOF3Model::test_shape_small_fp32` | 小模型训练反向与带真值评估的形状 | 主干每遍的梯度标志。可在 PairFormer 栈入口记录三遍的 False、False、True |
| `test_embedders.py::TestMSAModuleEmbedder::test_msa_module_embedder_shape_and_sampling` | MSA 嵌入和采样分支 | 选中行的身份及掩码是否变化 |
| `test_diffusion_module.py::TestDiffusionModule::test_cached_matches_uncached` | 同一输入下缓存和直接路径的一致性 | 切换模型权重或掩码后缓存必须重建 |
| `test_diffusion_module.py::TestSampleDiffusion::test_prepare_cache_called_once_per_rollout` | 一次采样调用的缓存构造次数 | 批量去噪调用次数与折算的单轨迹步数 |
| `test_model_runner.py::test_test_mode_uses_ema_weights` | 测试前后 EMA 切换与还原 | 实际部署载入哪个 checkpoint |
| `test_model_runner.py::test_oom_exception_handling` | 模拟显存不足后能否继续处理另一个查询 | 真机显存峰值、耗时及文件完整性 |
