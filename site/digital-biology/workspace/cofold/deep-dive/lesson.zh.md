# AF3 models deep dive

以 OpenFold3 的训练与推理代码为主线，官方 AlphaFold 3 和 AlphaFold Server 为参照，重点拆解 OFold-High 的双重循环、随机性、梯度和 GPU 执行。源码核验日期：2027-01-01。本文是代码研究与学习材料；本轮没有执行 AF3-like GPU 训练或结构预测。

## 按你的问题进入细读

- [AlphaFold Server 逐段伴读](../server-guide/)：对照 Guide 的 202 条正文、清单与图注，以及新版 FAQ 的变更。
- [OpenFold3 训练与数据实验课](../openfold3-guide/)：18 页官方文档、p1/p2 报告、固定代码版本和可以复制的部署命令。
- [一次训练与预测的代码调用链](../model-walkthrough/)：从 batch 到损失、梯度、checkpoint 和结构文件。
- [OpenFold3 源码浏览器](../source/)：全部 Python 函数、辅助脚本、控制流和关键机制注释。
- [AF3 架构逐模块](../architecture/)：从你提供的架构图出发，22 节对照官方 AF3 与 OpenFold3；点击图块可直接进入解释。

## 先运行哪一条路径

打开[结构评估工作台](/digital-biology/workspace/cofold/)或[中文评估教程](/digital-biology/workspace/cofold/evaluation/)。公开工作台提供配对分析和实验结构查看，文件导入与 Python 评估在本机完整版运行。

| 路径 | 可打开的教程 | 实际交付 |
| --- | --- | --- |
| 托管入门 | [AlphaFold Server](/digital-biology/workspace/cofold/server-guide/) | 公开序列、JSON、MSA/模板、结果包与限制 |
| 本地训练推理 | [OpenFold3 0→1](/digital-biology/workspace/cofold/openfold3-guide/) | 数据准备、训练、保存/恢复、微调、checkpoint推理 |
| 高并发应用 | Slurm operations（第 5 章） | 七阶段计划、失败传播、费用与选择策略 |
| 全原子评估 | [Evaluation](/digital-biology/workspace/cofold/evaluation/) | 真实WebGL、chain/anchor对齐、DockQ、覆盖率与实验记录 |

最重要的结论：**循环复用的是同一组参数。只对最后一轮反传，仍能训练这组共享参数去处理前面循环产生的状态；它省掉了跨轮梯度，却没有省掉前面的前向计算。** 这与 Looped Transformer 的联系成立，但“Looped”并不规定必须采用哪一种反向传播方式。

# 1. Background

<figure class="diagram"><div class="diagram-scroll" tabindex="0"><img src="../figures/01.svg" alt="从复合物输入到结构验证" loading="lazy"></div><figcaption>图 1 · 从复合物输入到结构验证</figcaption></figure>

## 1.1 名称先对齐

| 原说法 | 本文采用的名字 | 需要保留的区别 |
| --- | --- | --- |
| AlphaFold 3 Lite / All-free-like | AF3-like，AlphaFold 3 类全原子共折叠模型 | 这里不是一个名为“AlphaFold 3 Lite”的官方模型；轻量变体另列 |
| OF3 | OpenFold3 | 与 OFold-High 是两个独立项目 |
| Openddev2 | OpenDDE-v2，Aureka Bio | 官方 2026-12-01 发布信息与 1B 参数说明可核；代码与权重许可分开 |
| mol1 | Mol-1，Molence Bio | 基于 Protenix；代码仓库 2026-10-26 创建与 12 月技术报告不是同一个日期 |
| ofoldhigh / All-free-high | OFold-High，Valhalla Technology | OFormer 的 geometric MoE 与 diffusion 内 EDR 是不同设计 |
| biomeme inference runtime | BioNeMo Inference Runtime，BioIR | 是模型执行层，不是一个新的共折叠模型 |
| cuEq | cuEquivariance | 此处重点是 triangle attention / multiplication 等生物分子算子 |
| CP / Fold-CP | Context Parallelism / Fold-CP | 切分一个大复合物的上下文；不是独立候选的数据并行 |
| seed points / chunk passes | 随机数 seed / 需分别辨明 trunk passes 与 chunk size | seed 不是三维空间里的起始点；chunking 也不是 recycling |

“VR”的所指尚未核实，此处不展开为某个模型或算法。

## 1.2 为什么选 OpenFold3 做源码主线

没有“所有人公认唯一最好”的 AF3 复现。对这次目标，OpenFold3 很适合：训练与推理共用可读的 PyTorch 模块，有数据准备、分阶段训练配置、测试与自有数据微调流程；研究代码可以从命令行一路追到 trunk 和 diffusion。

本文固定研究 `aqlaboratory/openfold-3` 的 `914f5877…` 版本。**软件包名字、checkpoint、训练数据 cutoff 必须分别记录。** 当前版本的默认模型已经转向 OpenBind-0；研究 AF3 复现时，应显式选择并记录 OF3-preview 系列或 OpenBind-0，不能将两者的结果混写成同一个模型。已检 registry 将 preview2 限定在软件 `>=0.4,<0.4.4dev0`，因此旧 checkpoint 应使用单独兼容 checkout，不能直接塞入当前版本。OFold 则固定到 `b0dec8457f9fe354817ac2a6efc5405640cd7bb6`。

| 对象 | 在学习中的角色 | 能否据此研究训练实现 |
| --- | --- | --- |
| [AlphaFold Server 指南](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) | 学输入、输出、适用场景与置信度的用户入口 | 托管服务本身不开放任意训练、后端内核与集群控制 |
| [官方 AF3 源码](https://github.com/google-deepmind/alphafold3) | 检查官方推理、特征、随机数、采样与输出 | 公共仓库主要提供 inference；不能拿它当完整训练代码 |
| [OpenFold3](https://github.com/aqlaboratory/openfold-3) | 本工作区的训练/推理主线 | 可以追踪训练实现、配置与数据管线 |
| [Protenix](https://github.com/bytedance/Protenix) | 训练生态与 Mini/Tiny 等快速变体对照 | 需区分具体版本的代码、权重和配方 |
| [OFold](https://github.com/valhalla-technology/OFold) | MoE、trunk recycling、token refiner / EDR 专题 | 有训练入口；论文配方与公共默认调用并不相同 |

Server 的指南与 FAQ 正文已经从官方静态资源核验。两份文档并不同步：2025-02-05 Guide 仍写20 jobs/day及不支持自定义MSA/template；2026-08-19 FAQ 已写30 jobs/day、5000 tokens、每seed五个samples，并允许自定义paired/unpaired MSA与每蛋白链最多四个模板。操作以较新FAQ和实际界面为准，不能把旧Guide的限制继续写进教程。

输入任意自定义MSA会关闭该链的自动MSA搜索；另一类未提供的MSA可能为空。Server使用顶层jobs列表与字符串uint32 `modelSeeds`，与本地AF3/OF3 schema不同；最新Server字段不能承诺被固定版本本地转换器无损接收。输出PAE还要兼容官方材料里的`pae`与`full_pae`字段。逐步操作、JSON、ZIP读取与失败排查见Server教程（工作区文件 `ALPHAFOLD_SERVER.zh.md`）。[官方FAQ正文](https://www.gstatic.com/alphafoldserver/app/app/components/faq/content/20260819-44486c4b-066f-4dc2-a1bd-3a674df83d89.md)另列输出使用限制，包括docking/screening与结构预测训练；本地设计、商业筛选和训练链应使用许可适合的本地模型及数据，不能把Server产物默认作为这些用途的数据源。

# 2. Model detail

<figure class="diagram"><div class="diagram-scroll" tabindex="0"><img src="../figures/02.svg" alt="主干表征与扩散采样" loading="lazy"></div><figcaption>图 2 · 主干表征与扩散采样</figcaption></figure>

## 2.1 一个 token 不一定是一个原子

标准蛋白残基和核酸残基通常作为 token；配体和非标准化学组分可能采用更细的原子级 token 化，具体由实现决定。因此 `N_token`、残基数与 `N_atom` 要分开记录。输入还包括 chain/entity 标识、相对序号、元素、电荷、参考构象、键连与掩码。

用一个 VHH–抗原复合物作例子：序列变成 token，MSA 给每个位点提供进化变化信息，模板提供可选的已知结构线索。模型维护 single `s[i]`，描述第 i 个 token；pair `z[i,j]`，描述两个 token 的关系。pair 张量是学习到的隐表征，既不是已经预测好的坐标，也不只是一个距离矩阵。

OpenFold3 基础配置中 single 通道为 384、pair 为 128、MSA 为 64、diffusion token 为 768。OFold-High 的已检 checkpoint 则是 single 384、pair 512、diffusion token 768，32 个 trunk blocks、24 个 denoising token blocks；这些维度不能跨模型直接照抄。

## 2.2 MSA 怎样进入几何关系

<figure class="diagram"><div class="diagram-scroll" tabindex="0"><img src="../figures/03.svg" alt="MSA 进入几何关系" loading="lazy"></div><figcaption>图 3 · MSA 进入几何关系</figcaption></figure>

搜索 MSA 是数据管线工作；从已有 MSA 里抽样若干行，是模型运行时的数据选择。改变 seed 通常不会重新定义数据库搜索算法，但可能改变抽到哪些同源序列。multimer 的 paired MSA 尝试对齐共同进化的链；错误配对可能产生错误界面信号。抗体的同源序列和抗原之间也未必有直接可用的共进化证据。

AF3 的 Pairformer 主要迭代 single/pair，MSA 在单独模块中贡献更新。triangle multiplication 聚合经过第三个 token k 的两条边；triangle attention 则根据相关 pair 信息选择聚合权重。它们使“i–j 的关系”与“i–k、k–j 的关系”相互约束。计算量和显存因而明显依赖 token 数。

`z` 存储约为 O(N²·Cz)，一些朴素 triangle 计算约为 O(N³·C)。这解释了为什么多链大复合物容易受激活显存限制，以及 cuEq、chunking 和 CP 为什么主要在这一层发挥作用。

## 2.3 OFold 的两个 loop：反馈内容不同

<figure class="diagram"><div class="diagram-scroll" tabindex="0"><img src="../figures/04.svg" alt="Trunk recycling 与 token refiner" loading="lazy"></div><figcaption>图 4 · Trunk recycling 与 token refiner</figcaption></figure>

**Trunk recycling** 把上一轮 single/pair 归一化、投影后加回原始 embedding，重新运行 MSA/模板更新与共享 trunk。它在坐标采样之前构建条件表征。

**EDR（Early Diffusion Recycling）** 在一个 denoiser 调用内部，复用 global token transformer。当前噪声尺度、trunk 条件、atom encoder 产生的初始特征保持不变，变化的是 token 隐状态。它没有把早期预测坐标送回 trunk；EDR 的反馈边留在 denoiser 内部。

OFold-High 已检配置：高噪声 `sigma ≥ 16 Å` 时，训练 token loop 从 1–10 轮采样，推理为 2 轮；低噪声输出采用一轮语义。一个 diffusion step 内，atom encoder/decoder 各运行一次，token core 可以多轮。新 sampler step 才会改变坐标与噪声尺度。混合噪声 batch 或编译路径中，低噪声样本可能经过被屏蔽的额外计算，不能将相同输出语义等同于完全相同的 FLOPs。

OFold 技术报告将早期高噪声计算用于全局组装关系的细化；这是报告的机制解释与实验观察，不是对所有蛋白都成立的收敛定理。[报告 §2.3、Eq.12–13](https://github.com/valhalla-technology/OFold/blob/b0dec8457f9fe354817ac2a6efc5405640cd7bb6/report/OFold-Technical-Report.pdf) · [token refiner 实现](https://github.com/valhalla-technology/OFold/blob/b0dec8457f9fe354817ac2a6efc5405640cd7bb6/ofold/modules/denoiser/coordinate.py#L429-L539)

## 2.4 MoE、置信度与输出

OFold-High 报告约 2.46B 总参数、每位置约 536M 活跃参数，采用 1 个共享专家与 64 个 routed experts 中的 top-7。MoE 控制不同位置选用哪些专家；loop 控制同一个模块调用几次。专家选择可以随状态改变，但不是每轮新建一套权重。OFold 的 OOps 是其自有优化算子栈，不能未经核实写成“OFold 默认用 cuEq/Fold-CP”。

最终输出包括原子坐标和 confidence heads 的预测。pLDDT、PAE/PDE、pTM/ipTM 和综合 ranking score 分别回答不同问题；它们都不是结合自由能、药效或实验成功概率。特别是不同模型的分数未必校准到相同尺度，不能把 0.85 与另一个模型的 0.80 当成同一把尺。

# 3. Training / inference recipes + details

<figure class="diagram"><div class="diagram-scroll" tabindex="0"><img src="../figures/05.svg" alt="训练中的输入和梯度" loading="lazy"></div><figcaption>图 5 · 训练中的输入和梯度</figcaption></figure>

## 3.1 先从可读、可固定版本的脚本开始

工作区用 `source_lock.json` 固定源版本，并将训练、推理、数据 smoke check 拆开。核心官方入口如下；路径、checkpoint 和配置必须替换为实际准备好的资源。

```bash
# 官方命令形状：推理
run_openfold predict \
  --query-json query.json \
  --runner-yaml inference.yml \
  --inference-ckpt-name openbind-2025-06-30-174k \
  --output-dir results

# 官方命令形状：训练
run_openfold train --runner-yaml training.yaml --seed 42

# 官方最小数据/训练测试；会下载数据并消耗计算
pixi run -e openfold3-cuda12 setup-pdb-subset
pixi run -e openfold3-cuda12 pytest openfold3/tests/test_training_full.py
```

这些命令是阅读和搭建入口，不是本机已经完成训练的证据。官方安装文档与参数 validator 对首次自动下载有差异：代码在找不到权重时要求先完成 `setup_openfold`。因此脚本应显式检查 checkpoint、环境与数据，不能依赖“运行时总会自动补全”。完整 PDB、模板和 MSA 数据可很大，先走官方 subset，再扩大实验。

推理默认使用远程 ColabFold MSA server 的路径会发送蛋白序列；对于本地私有数据，应显式使用预计算 MSA 或自建搜索流程。MSA-free smoke run 能验证数据流，但不能代表有 MSA 的模型精度。

## 3.2 OpenFold3 源码阅读顺序

| 入口 | 要回答的问题 |
| --- | --- |
| `openfold3/run_openfold.py` | predict/train 子命令怎样解析，seed 与参数文件在哪里决定 |
| `docs/source/training.md` 与 `examples/training_yamls/` | 数据目录、crop、batch、分阶段设置、分布式训练怎么组合 |
| `projects/of3_all_atom/model.py::forward` | 如何采样额外 recycles，为什么转换成 `num_cycles = num_recycles + 1` |
| 同文件 `run_trunk` | 哪些状态反馈，`enable_grad` 怎样限制到最后 pass |
| 同文件 `_train_diffusion` | 真值如何复制成多个独立噪声样本，sigma 如何采样 |
| 同文件 `_rollout` 与 sampler | confidence/对齐用的 mini-rollout 与 inference 完整轨迹怎样分开 |
| 模型配置与 runner 配置 | 架构、权重、随机种子、数据、计算后端是不同配置层 |

[训练文档](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/docs/source/training.md) · [推理文档](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/docs/source/inference.md) · [模型源码](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/model.py)。工作区的 source lock 用于固定此次实际检查版本，以上入口链接也便于查看后续更新。

## 3.3 训练 diffusion 不是反传一整条 200-step 轨迹

训练时通常从真值坐标 x* 出发，抽 sigma 和高斯噪声 epsilon，形成 `x_sigma = x* + sigma·epsilon`，让 denoiser 估计干净坐标。一个结构可产生多个独立噪声副本。它们是训练 batch 内的监督样本，不是互相串接的 200 次去噪。

<div class="equation" tabindex="0" aria-label="数学公式"><span class="katex-display"><span class="katex"><span class="katex-mathml"><math xmlns="http://www.w3.org/1998/Math/MathML" display="block"><semantics><mrow><msub><mi>x</mi><mi>σ</mi></msub><mo>=</mo><msup><mi>x</mi><mo>∗</mo></msup><mo>+</mo><mi>σ</mi><mi>ϵ</mi><mo separator="true">,</mo><mspace width="2em"/><msup><mover accent="true"><mi>x</mi><mo stretchy="true">^</mo></mover><mo>∗</mo></msup><mo>=</mo><msub><mi>D</mi><mi>θ</mi></msub><mo stretchy="false">(</mo><msub><mi>x</mi><mi>σ</mi></msub><mo separator="true">,</mo><mi>σ</mi><mo separator="true">;</mo><mi>s</mi><mo separator="true">,</mo><mi>z</mi><mo stretchy="false">)</mo><mo separator="true">,</mo><mspace width="2em"/><mi>L</mi><mo>=</mo><msub><mi mathvariant="double-struck">E</mi><mrow><mi>σ</mi><mo separator="true">,</mo><mi>ϵ</mi></mrow></msub><mtext> ⁣</mtext><mrow><mo fence="true">[</mo><mi>w</mi><mo stretchy="false">(</mo><mi>σ</mi><mo stretchy="false">)</mo><mtext> </mtext><mi mathvariant="normal">ℓ</mi><mo stretchy="false">(</mo><msup><mover accent="true"><mi>x</mi><mo stretchy="true">^</mo></mover><mo>∗</mo></msup><mo separator="true">,</mo><msup><mi>x</mi><mo>∗</mo></msup><mo stretchy="false">)</mo><mo fence="true">]</mo></mrow><mi mathvariant="normal">.</mi></mrow><annotation encoding="application/x-tex">x_{\sigma}=x^*+\sigma\epsilon,\qquad
\widehat{x}^*=D_\theta(x_{\sigma},\sigma;s,z),\qquad
L=\mathbb{E}_{\sigma,\epsilon}\!\left[w(\sigma)\,\ell(\widehat{x}^*,x^*)\right].</annotation></semantics></math></span><span class="katex-html" aria-hidden="true"><span class="base"><span class="strut" style="height:0.5806em;vertical-align:-0.15em;"></span><span class="mord"><span class="mord mathnormal">x</span><span class="msupsub"><span class="vlist-t vlist-t2"><span class="vlist-r"><span class="vlist" style="height:0.1514em;"><span style="top:-2.55em;margin-left:0em;margin-right:0.05em;"><span class="pstrut" style="height:2.7em;"></span><span class="sizing reset-size6 size3 mtight"><span class="mord mtight"><span class="mord mathnormal mtight" style="margin-right:0.03588em;">σ</span></span></span></span></span><span class="vlist-s">​</span></span><span class="vlist-r"><span class="vlist" style="height:0.15em;"><span></span></span></span></span></span></span><span class="mspace" style="margin-right:0.2778em;"></span><span class="mrel">=</span><span class="mspace" style="margin-right:0.2778em;"></span></span><span class="base"><span class="strut" style="height:0.822em;vertical-align:-0.0833em;"></span><span class="mord"><span class="mord mathnormal">x</span><span class="msupsub"><span class="vlist-t"><span class="vlist-r"><span class="vlist" style="height:0.7387em;"><span style="top:-3.113em;margin-right:0.05em;"><span class="pstrut" style="height:2.7em;"></span><span class="sizing reset-size6 size3 mtight"><span class="mbin mtight">∗</span></span></span></span></span></span></span></span><span class="mspace" style="margin-right:0.2222em;"></span><span class="mbin">+</span><span class="mspace" style="margin-right:0.2222em;"></span></span><span class="base"><span class="strut" style="height:0.9331em;vertical-align:-0.1944em;"></span><span class="mord mathnormal" style="margin-right:0.03588em;">σ</span><span class="mord mathnormal">ϵ</span><span class="mpunct">,</span><span class="mspace" style="margin-right:2em;"></span><span class="mspace" style="margin-right:0.1667em;"></span><span class="mord"><span class="mord accent"><span class="vlist-t"><span class="vlist-r"><span class="vlist" style="height:0.6706em;"><span style="top:-3em;"><span class="pstrut" style="height:3em;"></span><span class="mord mathnormal">x</span></span><span class="svg-align" style="width:calc(100% - 0.0556em);margin-left:0.0556em;top:-3.4306em;"><span class="pstrut" style="height:3em;"></span><span style="height:0.24em;"><svg xmlns="http://www.w3.org/2000/svg" width="100%" height="0.24em" viewBox="0 0 1062 239" preserveAspectRatio="none"><path d="M529 0h5l519 115c5 1 9 5 9 10 0 1-1 2-1 3l-4 22
c-1 5-5 9-11 9h-2L532 67 19 159h-2c-5 0-9-4-11-9l-5-22c-1-6 2-12 8-13z"/></svg></span></span></span></span></span></span><span class="msupsub"><span class="vlist-t"><span class="vlist-r"><span class="vlist" style="height:0.7387em;"><span style="top:-3.113em;margin-right:0.05em;"><span class="pstrut" style="height:2.7em;"></span><span class="sizing reset-size6 size3 mtight"><span class="mbin mtight">∗</span></span></span></span></span></span></span></span><span class="mspace" style="margin-right:0.2778em;"></span><span class="mrel">=</span><span class="mspace" style="margin-right:0.2778em;"></span></span><span class="base"><span class="strut" style="height:1em;vertical-align:-0.25em;"></span><span class="mord"><span class="mord mathnormal" style="margin-right:0.02778em;">D</span><span class="msupsub"><span class="vlist-t vlist-t2"><span class="vlist-r"><span class="vlist" style="height:0.3361em;"><span style="top:-2.55em;margin-left:-0.0278em;margin-right:0.05em;"><span class="pstrut" style="height:2.7em;"></span><span class="sizing reset-size6 size3 mtight"><span class="mord mathnormal mtight" style="margin-right:0.02778em;">θ</span></span></span></span><span class="vlist-s">​</span></span><span class="vlist-r"><span class="vlist" style="height:0.15em;"><span></span></span></span></span></span></span><span class="mopen">(</span><span class="mord"><span class="mord mathnormal">x</span><span class="msupsub"><span class="vlist-t vlist-t2"><span class="vlist-r"><span class="vlist" style="height:0.1514em;"><span style="top:-2.55em;margin-left:0em;margin-right:0.05em;"><span class="pstrut" style="height:2.7em;"></span><span class="sizing reset-size6 size3 mtight"><span class="mord mtight"><span class="mord mathnormal mtight" style="margin-right:0.03588em;">σ</span></span></span></span></span><span class="vlist-s">​</span></span><span class="vlist-r"><span class="vlist" style="height:0.15em;"><span></span></span></span></span></span></span><span class="mpunct">,</span><span class="mspace" style="margin-right:0.1667em;"></span><span class="mord mathnormal" style="margin-right:0.03588em;">σ</span><span class="mpunct">;</span><span class="mspace" style="margin-right:0.1667em;"></span><span class="mord mathnormal">s</span><span class="mpunct">,</span><span class="mspace" style="margin-right:0.1667em;"></span><span class="mord mathnormal" style="margin-right:0.04398em;">z</span><span class="mclose">)</span><span class="mpunct">,</span><span class="mspace" style="margin-right:2em;"></span><span class="mspace" style="margin-right:0.1667em;"></span><span class="mord mathnormal">L</span><span class="mspace" style="margin-right:0.2778em;"></span><span class="mrel">=</span><span class="mspace" style="margin-right:0.2778em;"></span></span><span class="base"><span class="strut" style="height:1.0361em;vertical-align:-0.2861em;"></span><span class="mord"><span class="mord mathbb">E</span><span class="msupsub"><span class="vlist-t vlist-t2"><span class="vlist-r"><span class="vlist" style="height:0.1514em;"><span style="top:-2.55em;margin-left:0em;margin-right:0.05em;"><span class="pstrut" style="height:2.7em;"></span><span class="sizing reset-size6 size3 mtight"><span class="mord mtight"><span class="mord mathnormal mtight" style="margin-right:0.03588em;">σ</span><span class="mpunct mtight">,</span><span class="mord mathnormal mtight">ϵ</span></span></span></span></span><span class="vlist-s">​</span></span><span class="vlist-r"><span class="vlist" style="height:0.2861em;"><span></span></span></span></span></span></span><span class="mspace" style="margin-right:-0.1667em;"></span><span class="mspace" style="margin-right:0.1667em;"></span><span class="minner"><span class="mopen delimcenter" style="top:0em;">[</span><span class="mord mathnormal" style="margin-right:0.02691em;">w</span><span class="mopen">(</span><span class="mord mathnormal" style="margin-right:0.03588em;">σ</span><span class="mclose">)</span><span class="mspace" style="margin-right:0.1667em;"></span><span class="mord">ℓ</span><span class="mopen">(</span><span class="mord"><span class="mord accent"><span class="vlist-t"><span class="vlist-r"><span class="vlist" style="height:0.6706em;"><span style="top:-3em;"><span class="pstrut" style="height:3em;"></span><span class="mord mathnormal">x</span></span><span class="svg-align" style="width:calc(100% - 0.0556em);margin-left:0.0556em;top:-3.4306em;"><span class="pstrut" style="height:3em;"></span><span style="height:0.24em;"><svg xmlns="http://www.w3.org/2000/svg" width="100%" height="0.24em" viewBox="0 0 1062 239" preserveAspectRatio="none"><path d="M529 0h5l519 115c5 1 9 5 9 10 0 1-1 2-1 3l-4 22
c-1 5-5 9-11 9h-2L532 67 19 159h-2c-5 0-9-4-11-9l-5-22c-1-6 2-12 8-13z"/></svg></span></span></span></span></span></span><span class="msupsub"><span class="vlist-t"><span class="vlist-r"><span class="vlist" style="height:0.7387em;"><span style="top:-3.113em;margin-right:0.05em;"><span class="pstrut" style="height:2.7em;"></span><span class="sizing reset-size6 size3 mtight"><span class="mbin mtight">∗</span></span></span></span></span></span></span></span><span class="mpunct">,</span><span class="mspace" style="margin-right:0.1667em;"></span><span class="mord"><span class="mord mathnormal">x</span><span class="msupsub"><span class="vlist-t"><span class="vlist-r"><span class="vlist" style="height:0.7387em;"><span style="top:-3.113em;margin-right:0.05em;"><span class="pstrut" style="height:2.7em;"></span><span class="sizing reset-size6 size3 mtight"><span class="mbin mtight">∗</span></span></span></span></span></span></span></span><span class="mclose">)</span><span class="mclose delimcenter" style="top:0em;">]</span></span><span class="mspace" style="margin-right:0.1667em;"></span><span class="mord">.</span></span></span></span></span></div>

这里 x 是 Å 单位坐标，sigma 是噪声幅度；D 是受 trunk 条件控制的去噪器，w 是噪声权重。实际目标还涉及中心化/刚体增强、结构与链排列对齐、原子掩码、不同化学组分权重、局部几何或 smooth lDDT 等项，不能将这条简式当作完整 loss recipe。

推理反过来，从高噪声坐标启动，沿 noise schedule 连续调用去噪器并进行数值更新。`diffusion steps=T` 计的是 sampler 更新次数；某些 solver 每一步会调用不止一次 denoiser，因此“steps”还不必等于 NFE（network function evaluations）。评测日志应同时保留两者或注明 solver。

Confidence head 可以用在线采样坐标监督，部分路径会把 trunk/坐标 detach。OpenFold3 的 mini-rollout、排列对齐和去噪训练路径确实分开。不能因为一次 training step 含有 rollout，就认定它对所有 rollout steps 完整反传。

## 3.4 为什么最后一轮反传也能学会多轮细化

<figure class="diagram"><div class="diagram-scroll" tabindex="0"><img src="../figures/06.svg" alt="截断梯度如何更新共享参数" loading="lazy"></div><figcaption>图 6 · 截断梯度如何更新共享参数</figcaption></figure>

设共享更新函数为 `h_r = F_theta(x,h_(r-1))`。同一个 batch 的所有轮次使用同一份 theta；通常在最后计算 loss、backward 后才由 optimizer 更新一次。前面的 no-grad 计算不是旧模型，也不是冻结了一套独立参数。

<div class="equation" tabindex="0" aria-label="数学公式"><span class="katex-display"><span class="katex"><span class="katex-mathml"><math xmlns="http://www.w3.org/1998/Math/MathML" display="block"><semantics><mrow><msub><mi>L</mi><mrow><mi mathvariant="normal">t</mi><mi mathvariant="normal">r</mi><mi mathvariant="normal">u</mi><mi mathvariant="normal">n</mi><mi mathvariant="normal">c</mi></mrow></msub><mo>=</mo><mi mathvariant="normal">ℓ</mi><mtext> ⁣</mtext><mrow><mo fence="true">(</mo><msub><mi>F</mi><mi>θ</mi></msub><mrow><mo fence="true">(</mo><mi>x</mi><mo separator="true">,</mo><mi mathvariant="normal">sg</mi><mo>⁡</mo><mo stretchy="false">(</mo><msub><mi>h</mi><mrow><mi>R</mi><mo>−</mo><mn>1</mn></mrow></msub><mo stretchy="false">)</mo><mo fence="true">)</mo></mrow><mo separator="true">,</mo><mi>y</mi><mo fence="true">)</mo></mrow><mi mathvariant="normal">.</mi></mrow><annotation encoding="application/x-tex">L_{\mathrm{trunc}}=\ell\!\left(F_\theta\left(x,\operatorname{sg}(h_{R-1})\right),y\right).</annotation></semantics></math></span><span class="katex-html" aria-hidden="true"><span class="base"><span class="strut" style="height:0.8333em;vertical-align:-0.15em;"></span><span class="mord"><span class="mord mathnormal">L</span><span class="msupsub"><span class="vlist-t vlist-t2"><span class="vlist-r"><span class="vlist" style="height:0.2806em;"><span style="top:-2.55em;margin-left:0em;margin-right:0.05em;"><span class="pstrut" style="height:2.7em;"></span><span class="sizing reset-size6 size3 mtight"><span class="mord mtight"><span class="mord mtight"><span class="mord mathrm mtight">trunc</span></span></span></span></span></span><span class="vlist-s">​</span></span><span class="vlist-r"><span class="vlist" style="height:0.15em;"><span></span></span></span></span></span></span><span class="mspace" style="margin-right:0.2778em;"></span><span class="mrel">=</span><span class="mspace" style="margin-right:0.2778em;"></span></span><span class="base"><span class="strut" style="height:1em;vertical-align:-0.25em;"></span><span class="mord">ℓ</span><span class="mspace" style="margin-right:-0.1667em;"></span><span class="mspace" style="margin-right:0.1667em;"></span><span class="minner"><span class="mopen delimcenter" style="top:0em;">(</span><span class="mord"><span class="mord mathnormal" style="margin-right:0.13889em;">F</span><span class="msupsub"><span class="vlist-t vlist-t2"><span class="vlist-r"><span class="vlist" style="height:0.3361em;"><span style="top:-2.55em;margin-left:-0.1389em;margin-right:0.05em;"><span class="pstrut" style="height:2.7em;"></span><span class="sizing reset-size6 size3 mtight"><span class="mord mathnormal mtight" style="margin-right:0.02778em;">θ</span></span></span></span><span class="vlist-s">​</span></span><span class="vlist-r"><span class="vlist" style="height:0.15em;"><span></span></span></span></span></span></span><span class="mspace" style="margin-right:0.1667em;"></span><span class="minner"><span class="mopen delimcenter" style="top:0em;">(</span><span class="mord mathnormal">x</span><span class="mpunct">,</span><span class="mspace" style="margin-right:0.1667em;"></span><span class="mop"><span class="mord mathrm" style="margin-right:0.01389em;">sg</span></span><span class="mopen">(</span><span class="mord"><span class="mord mathnormal">h</span><span class="msupsub"><span class="vlist-t vlist-t2"><span class="vlist-r"><span class="vlist" style="height:0.3283em;"><span style="top:-2.55em;margin-left:0em;margin-right:0.05em;"><span class="pstrut" style="height:2.7em;"></span><span class="sizing reset-size6 size3 mtight"><span class="mord mtight"><span class="mord mathnormal mtight" style="margin-right:0.00773em;">R</span><span class="mbin mtight">−</span><span class="mord mtight">1</span></span></span></span></span><span class="vlist-s">​</span></span><span class="vlist-r"><span class="vlist" style="height:0.2083em;"><span></span></span></span></span></span></span><span class="mclose">)</span><span class="mclose delimcenter" style="top:0em;">)</span></span><span class="mspace" style="margin-right:0.1667em;"></span><span class="mpunct">,</span><span class="mspace" style="margin-right:0.1667em;"></span><span class="mord mathnormal" style="margin-right:0.03588em;">y</span><span class="mclose delimcenter" style="top:0em;">)</span></span><span class="mspace" style="margin-right:0.1667em;"></span><span class="mord">.</span></span></span></span></span></div>

`sg` 保留数值，但反向时其导数为零。最后一次调用学的是：“面对模型自己前 R−1 次产生的状态，下一次怎么更新能降低误差？”因为参数共享，这次学到的更新规则会在下一个 batch 的每一轮使用。随机训练深度让最后调用有机会看到早期、中期和后期状态；原始 embedding/conditioning 每轮重新注入，又给末轮提供了有效的输入与梯度通路。

直觉上，训练的对象是一位反复修改草稿的编辑；每次只评价最后一次修改，也会改变这位编辑下一次所有修改时使用的规则。不过这种训练没有追溯“早两轮的决定怎样造成了当前问题”。

完整 BPTT 会累积共享参数在每次调用中的贡献，并经过跨轮状态 Jacobian。截断只保留最后调用的局部贡献：

<div class="equation" tabindex="0" aria-label="数学公式"><span class="katex-display"><span class="katex"><span class="katex-mathml"><math xmlns="http://www.w3.org/1998/Math/MathML" display="block"><semantics><mrow><mfrac><mrow><mi>d</mi><mi>L</mi></mrow><mrow><mi>d</mi><mi>θ</mi></mrow></mfrac><mo>=</mo><munderover><mo>∑</mo><mrow><mi>r</mi><mo>=</mo><mn>1</mn></mrow><mi>R</mi></munderover><mfrac><mrow><mi mathvariant="normal">∂</mi><mi>L</mi></mrow><mrow><mi mathvariant="normal">∂</mi><msub><mi>h</mi><mi>R</mi></msub></mrow></mfrac><mrow><mo fence="true">(</mo><munderover><mo>∏</mo><mrow><mi>j</mi><mo>=</mo><mi>r</mi><mo>+</mo><mn>1</mn></mrow><mi>R</mi></munderover><mfrac><mrow><mi mathvariant="normal">∂</mi><msub><mi>h</mi><mi>j</mi></msub></mrow><mrow><mi mathvariant="normal">∂</mi><msub><mi>h</mi><mrow><mi>j</mi><mo>−</mo><mn>1</mn></mrow></msub></mrow></mfrac><mo fence="true">)</mo></mrow><mfrac><mrow><mi mathvariant="normal">∂</mi><msub><mi>F</mi><mi>θ</mi></msub><mo stretchy="false">(</mo><mi>x</mi><mo separator="true">,</mo><msub><mi>h</mi><mrow><mi>r</mi><mo>−</mo><mn>1</mn></mrow></msub><mo stretchy="false">)</mo></mrow><mrow><mi mathvariant="normal">∂</mi><mi>θ</mi></mrow></mfrac><mo separator="true">,</mo><mspace width="2em"/><msub><mi>g</mi><mrow><mi mathvariant="normal">l</mi><mi mathvariant="normal">a</mi><mi mathvariant="normal">s</mi><mi mathvariant="normal">t</mi></mrow></msub><mo>=</mo><mfrac><mrow><mi mathvariant="normal">∂</mi><mi>L</mi></mrow><mrow><mi mathvariant="normal">∂</mi><msub><mi>h</mi><mi>R</mi></msub></mrow></mfrac><mfrac><mrow><mi mathvariant="normal">∂</mi><msub><mi>F</mi><mi>θ</mi></msub><mo stretchy="false">(</mo><mi>x</mi><mo separator="true">,</mo><mi mathvariant="normal">sg</mi><mo>⁡</mo><mo stretchy="false">(</mo><msub><mi>h</mi><mrow><mi>R</mi><mo>−</mo><mn>1</mn></mrow></msub><mo stretchy="false">)</mo><mo stretchy="false">)</mo></mrow><mrow><mi mathvariant="normal">∂</mi><mi>θ</mi></mrow></mfrac><mi mathvariant="normal">.</mi></mrow><annotation encoding="application/x-tex">\frac{dL}{d\theta}=\sum_{r=1}^{R}\frac{\partial L}{\partial h_R}
\left(\prod_{j=r+1}^{R}\frac{\partial h_j}{\partial h_{j-1}}\right)
\frac{\partial F_\theta(x,h_{r-1})}{\partial\theta},\qquad
g_{\mathrm{last}}=\frac{\partial L}{\partial h_R}\frac{\partial F_\theta(x,\operatorname{sg}(h_{R-1}))}{\partial\theta}.</annotation></semantics></math></span><span class="katex-html" aria-hidden="true"><span class="base"><span class="strut" style="height:2.0574em;vertical-align:-0.686em;"></span><span class="mord"><span class="mopen nulldelimiter"></span><span class="mfrac"><span class="vlist-t vlist-t2"><span class="vlist-r"><span class="vlist" style="height:1.3714em;"><span style="top:-2.314em;"><span class="pstrut" style="height:3em;"></span><span class="mord"><span class="mord mathnormal">d</span><span class="mord mathnormal" style="margin-right:0.02778em;">θ</span></span></span><span style="top:-3.23em;"><span class="pstrut" style="height:3em;"></span><span class="frac-line" style="border-bottom-width:0.04em;"></span></span><span style="top:-3.677em;"><span class="pstrut" style="height:3em;"></span><span class="mord"><span class="mord mathnormal">d</span><span class="mord mathnormal">L</span></span></span></span><span class="vlist-s">​</span></span><span class="vlist-r"><span class="vlist" style="height:0.686em;"><span></span></span></span></span></span><span class="mclose nulldelimiter"></span></span><span class="mspace" style="margin-right:0.2778em;"></span><span class="mrel">=</span><span class="mspace" style="margin-right:0.2778em;"></span></span><span class="base"><span class="strut" style="height:3.2421em;vertical-align:-1.4138em;"></span><span class="mop op-limits"><span class="vlist-t vlist-t2"><span class="vlist-r"><span class="vlist" style="height:1.8283em;"><span style="top:-1.8829em;margin-left:0em;"><span class="pstrut" style="height:3.05em;"></span><span class="sizing reset-size6 size3 mtight"><span class="mord mtight"><span class="mord mathnormal mtight" style="margin-right:0.02778em;">r</span><span class="mrel mtight">=</span><span class="mord mtight">1</span></span></span></span><span style="top:-3.05em;"><span class="pstrut" style="height:3.05em;"></span><span><span class="mop op-symbol large-op">∑</span></span></span><span style="top:-4.3em;margin-left:0em;"><span class="pstrut" style="height:3.05em;"></span><span class="sizing reset-size6 size3 mtight"><span class="mord mtight"><span class="mord mathnormal mtight" style="margin-right:0.00773em;">R</span></span></span></span></span><span class="vlist-s">​</span></span><span class="vlist-r"><span class="vlist" style="height:1.2671em;"><span></span></span></span></span></span><span class="mspace" style="margin-right:0.1667em;"></span><span class="mord"><span class="mopen nulldelimiter"></span><span class="mfrac"><span class="vlist-t vlist-t2"><span class="vlist-r"><span class="vlist" style="height:1.3714em;"><span style="top:-2.314em;"><span class="pstrut" style="height:3em;"></span><span class="mord"><span class="mord" style="margin-right:0.05556em;">∂</span><span class="mord"><span class="mord mathnormal">h</span><span class="msupsub"><span class="vlist-t vlist-t2"><span class="vlist-r"><span class="vlist" style="height:0.3283em;"><span style="top:-2.55em;margin-left:0em;margin-right:0.05em;"><span class="pstrut" style="height:2.7em;"></span><span class="sizing reset-size6 size3 mtight"><span class="mord mathnormal mtight" style="margin-right:0.00773em;">R</span></span></span></span><span class="vlist-s">​</span></span><span class="vlist-r"><span class="vlist" style="height:0.15em;"><span></span></span></span></span></span></span></span></span><span style="top:-3.23em;"><span class="pstrut" style="height:3em;"></span><span class="frac-line" style="border-bottom-width:0.04em;"></span></span><span style="top:-3.677em;"><span class="pstrut" style="height:3em;"></span><span class="mord"><span class="mord" style="margin-right:0.05556em;">∂</span><span class="mord mathnormal">L</span></span></span></span><span class="vlist-s">​</span></span><span class="vlist-r"><span class="vlist" style="height:0.836em;"><span></span></span></span></span></span><span class="mclose nulldelimiter"></span></span><span class="mspace" style="margin-right:0.1667em;"></span><span class="minner"><span class="mopen delimcenter" style="top:0em;"><span class="delimsizing size4">(</span></span><span class="mop op-limits"><span class="vlist-t vlist-t2"><span class="vlist-r"><span class="vlist" style="height:1.8283em;"><span style="top:-1.8723em;margin-left:0em;"><span class="pstrut" style="height:3.05em;"></span><span class="sizing reset-size6 size3 mtight"><span class="mord mtight"><span class="mord mathnormal mtight" style="margin-right:0.05724em;">j</span><span class="mrel mtight">=</span><span class="mord mathnormal mtight" style="margin-right:0.02778em;">r</span><span class="mbin mtight">+</span><span class="mord mtight">1</span></span></span></span><span style="top:-3.05em;"><span class="pstrut" style="height:3.05em;"></span><span><span class="mop op-symbol large-op">∏</span></span></span><span style="top:-4.3em;margin-left:0em;"><span class="pstrut" style="height:3.05em;"></span><span class="sizing reset-size6 size3 mtight"><span class="mord mtight"><span class="mord mathnormal mtight" style="margin-right:0.00773em;">R</span></span></span></span></span><span class="vlist-s">​</span></span><span class="vlist-r"><span class="vlist" style="height:1.4138em;"><span></span></span></span></span></span><span class="mspace" style="margin-right:0.1667em;"></span><span class="mord"><span class="mopen nulldelimiter"></span><span class="mfrac"><span class="vlist-t vlist-t2"><span class="vlist-r"><span class="vlist" style="height:1.3714em;"><span style="top:-2.314em;"><span class="pstrut" style="height:3em;"></span><span class="mord"><span class="mord" style="margin-right:0.05556em;">∂</span><span class="mord"><span class="mord mathnormal">h</span><span class="msupsub"><span class="vlist-t vlist-t2"><span class="vlist-r"><span class="vlist" style="height:0.3117em;"><span style="top:-2.55em;margin-left:0em;margin-right:0.05em;"><span class="pstrut" style="height:2.7em;"></span><span class="sizing reset-size6 size3 mtight"><span class="mord mtight"><span class="mord mathnormal mtight" style="margin-right:0.05724em;">j</span><span class="mbin mtight">−</span><span class="mord mtight">1</span></span></span></span></span><span class="vlist-s">​</span></span><span class="vlist-r"><span class="vlist" style="height:0.2861em;"><span></span></span></span></span></span></span></span></span><span style="top:-3.23em;"><span class="pstrut" style="height:3em;"></span><span class="frac-line" style="border-bottom-width:0.04em;"></span></span><span style="top:-3.677em;"><span class="pstrut" style="height:3em;"></span><span class="mord"><span class="mord" style="margin-right:0.05556em;">∂</span><span class="mord"><span class="mord mathnormal">h</span><span class="msupsub"><span class="vlist-t vlist-t2"><span class="vlist-r"><span class="vlist" style="height:0.3117em;"><span style="top:-2.55em;margin-left:0em;margin-right:0.05em;"><span class="pstrut" style="height:2.7em;"></span><span class="sizing reset-size6 size3 mtight"><span class="mord mathnormal mtight" style="margin-right:0.05724em;">j</span></span></span></span><span class="vlist-s">​</span></span><span class="vlist-r"><span class="vlist" style="height:0.2861em;"><span></span></span></span></span></span></span></span></span></span><span class="vlist-s">​</span></span><span class="vlist-r"><span class="vlist" style="height:0.9721em;"><span></span></span></span></span></span><span class="mclose nulldelimiter"></span></span><span class="mclose delimcenter" style="top:0em;"><span class="delimsizing size4">)</span></span></span><span class="mspace" style="margin-right:0.1667em;"></span><span class="mord"><span class="mopen nulldelimiter"></span><span class="mfrac"><span class="vlist-t vlist-t2"><span class="vlist-r"><span class="vlist" style="height:1.427em;"><span style="top:-2.314em;"><span class="pstrut" style="height:3em;"></span><span class="mord"><span class="mord" style="margin-right:0.05556em;">∂</span><span class="mord mathnormal" style="margin-right:0.02778em;">θ</span></span></span><span style="top:-3.23em;"><span class="pstrut" style="height:3em;"></span><span class="frac-line" style="border-bottom-width:0.04em;"></span></span><span style="top:-3.677em;"><span class="pstrut" style="height:3em;"></span><span class="mord"><span class="mord" style="margin-right:0.05556em;">∂</span><span class="mord"><span class="mord mathnormal" style="margin-right:0.13889em;">F</span><span class="msupsub"><span class="vlist-t vlist-t2"><span class="vlist-r"><span class="vlist" style="height:0.3361em;"><span style="top:-2.55em;margin-left:-0.1389em;margin-right:0.05em;"><span class="pstrut" style="height:2.7em;"></span><span class="sizing reset-size6 size3 mtight"><span class="mord mathnormal mtight" style="margin-right:0.02778em;">θ</span></span></span></span><span class="vlist-s">​</span></span><span class="vlist-r"><span class="vlist" style="height:0.15em;"><span></span></span></span></span></span></span><span class="mopen">(</span><span class="mord mathnormal">x</span><span class="mpunct">,</span><span class="mspace" style="margin-right:0.1667em;"></span><span class="mord"><span class="mord mathnormal">h</span><span class="msupsub"><span class="vlist-t vlist-t2"><span class="vlist-r"><span class="vlist" style="height:0.3011em;"><span style="top:-2.55em;margin-left:0em;margin-right:0.05em;"><span class="pstrut" style="height:2.7em;"></span><span class="sizing reset-size6 size3 mtight"><span class="mord mtight"><span class="mord mathnormal mtight" style="margin-right:0.02778em;">r</span><span class="mbin mtight">−</span><span class="mord mtight">1</span></span></span></span></span><span class="vlist-s">​</span></span><span class="vlist-r"><span class="vlist" style="height:0.2083em;"><span></span></span></span></span></span></span><span class="mclose">)</span></span></span></span><span class="vlist-s">​</span></span><span class="vlist-r"><span class="vlist" style="height:0.686em;"><span></span></span></span></span></span><span class="mclose nulldelimiter"></span></span><span class="mpunct">,</span><span class="mspace" style="margin-right:2em;"></span><span class="mspace" style="margin-right:0.1667em;"></span><span class="mord"><span class="mord mathnormal" style="margin-right:0.03588em;">g</span><span class="msupsub"><span class="vlist-t vlist-t2"><span class="vlist-r"><span class="vlist" style="height:0.3361em;"><span style="top:-2.55em;margin-left:-0.0359em;margin-right:0.05em;"><span class="pstrut" style="height:2.7em;"></span><span class="sizing reset-size6 size3 mtight"><span class="mord mtight"><span class="mord mtight"><span class="mord mathrm mtight">last</span></span></span></span></span></span><span class="vlist-s">​</span></span><span class="vlist-r"><span class="vlist" style="height:0.15em;"><span></span></span></span></span></span></span><span class="mspace" style="margin-right:0.2778em;"></span><span class="mrel">=</span><span class="mspace" style="margin-right:0.2778em;"></span></span><span class="base"><span class="strut" style="height:2.263em;vertical-align:-0.836em;"></span><span class="mord"><span class="mopen nulldelimiter"></span><span class="mfrac"><span class="vlist-t vlist-t2"><span class="vlist-r"><span class="vlist" style="height:1.3714em;"><span style="top:-2.314em;"><span class="pstrut" style="height:3em;"></span><span class="mord"><span class="mord" style="margin-right:0.05556em;">∂</span><span class="mord"><span class="mord mathnormal">h</span><span class="msupsub"><span class="vlist-t vlist-t2"><span class="vlist-r"><span class="vlist" style="height:0.3283em;"><span style="top:-2.55em;margin-left:0em;margin-right:0.05em;"><span class="pstrut" style="height:2.7em;"></span><span class="sizing reset-size6 size3 mtight"><span class="mord mathnormal mtight" style="margin-right:0.00773em;">R</span></span></span></span><span class="vlist-s">​</span></span><span class="vlist-r"><span class="vlist" style="height:0.15em;"><span></span></span></span></span></span></span></span></span><span style="top:-3.23em;"><span class="pstrut" style="height:3em;"></span><span class="frac-line" style="border-bottom-width:0.04em;"></span></span><span style="top:-3.677em;"><span class="pstrut" style="height:3em;"></span><span class="mord"><span class="mord" style="margin-right:0.05556em;">∂</span><span class="mord mathnormal">L</span></span></span></span><span class="vlist-s">​</span></span><span class="vlist-r"><span class="vlist" style="height:0.836em;"><span></span></span></span></span></span><span class="mclose nulldelimiter"></span></span><span class="mord"><span class="mopen nulldelimiter"></span><span class="mfrac"><span class="vlist-t vlist-t2"><span class="vlist-r"><span class="vlist" style="height:1.427em;"><span style="top:-2.314em;"><span class="pstrut" style="height:3em;"></span><span class="mord"><span class="mord" style="margin-right:0.05556em;">∂</span><span class="mord mathnormal" style="margin-right:0.02778em;">θ</span></span></span><span style="top:-3.23em;"><span class="pstrut" style="height:3em;"></span><span class="frac-line" style="border-bottom-width:0.04em;"></span></span><span style="top:-3.677em;"><span class="pstrut" style="height:3em;"></span><span class="mord"><span class="mord" style="margin-right:0.05556em;">∂</span><span class="mord"><span class="mord mathnormal" style="margin-right:0.13889em;">F</span><span class="msupsub"><span class="vlist-t vlist-t2"><span class="vlist-r"><span class="vlist" style="height:0.3361em;"><span style="top:-2.55em;margin-left:-0.1389em;margin-right:0.05em;"><span class="pstrut" style="height:2.7em;"></span><span class="sizing reset-size6 size3 mtight"><span class="mord mathnormal mtight" style="margin-right:0.02778em;">θ</span></span></span></span><span class="vlist-s">​</span></span><span class="vlist-r"><span class="vlist" style="height:0.15em;"><span></span></span></span></span></span></span><span class="mopen">(</span><span class="mord mathnormal">x</span><span class="mpunct">,</span><span class="mspace" style="margin-right:0.1667em;"></span><span class="mop"><span class="mord mathrm" style="margin-right:0.01389em;">sg</span></span><span class="mopen">(</span><span class="mord"><span class="mord mathnormal">h</span><span class="msupsub"><span class="vlist-t vlist-t2"><span class="vlist-r"><span class="vlist" style="height:0.3283em;"><span style="top:-2.55em;margin-left:0em;margin-right:0.05em;"><span class="pstrut" style="height:2.7em;"></span><span class="sizing reset-size6 size3 mtight"><span class="mord mtight"><span class="mord mathnormal mtight" style="margin-right:0.00773em;">R</span><span class="mbin mtight">−</span><span class="mord mtight">1</span></span></span></span></span><span class="vlist-s">​</span></span><span class="vlist-r"><span class="vlist" style="height:0.2083em;"><span></span></span></span></span></span></span><span class="mclose">))</span></span></span></span><span class="vlist-s">​</span></span><span class="vlist-r"><span class="vlist" style="height:0.686em;"><span></span></span></span></span></span><span class="mclose nulldelimiter"></span></span><span class="mord">.</span></span></span></span></span></div>

这条梯度式只展示共享迭代模块的贡献；input embedder、输出 decoder 和各 head 还可能有自己的直接梯度通路。这个 `g_last` 是截断梯度/semigradient，不是完整展开目标的无偏梯度。它忽略了 theta 对前面状态的影响，因此没有“每多一轮都更准”的保证，也没有稳定固定点的保证。高于训练深度的推理属于需要验证的泛化。

**最后输出才放 loss，不等于只反传最后一轮。** 若没有 detach，即使只有一个最终 loss，梯度也可以穿过所有早期调用。Activation checkpointing 也不同：它用重算换激活显存，通常保留原本的梯度；stop-gradient 则改变计算图和梯度估计。

本工作区的 `gradient_demo.py` 已实际执行一个标量检查：`h_next = a·h+b`，a=0.5、b=0.25、三轮后 h=0.4375，对目标 1 的半平方误差，完整梯度 `(a,b)=(-0.28125,-0.984375)`，末轮截断为 `(-0.2109375,-0.5625)`。两者分别通过针对各自计算图的有限差分核验。

另一个显式收敛的 toy map `h_next=h+sigmoid(w)·(x-h)` 仅用末轮梯度训练共享步长，训练后 1/2/3/4 轮绝对误差为 0.26845/0.07207/0.01935/0.00519。该例的单调性来自人为选定的收敛形式；它说明共享参数为什么能被训练，不是 OFold 或蛋白准确率实验。

## 3.5 公开训练能力要分四级

研究预训练工程，先读 **OpenFold3、Protenix-v1 和 Boltz-1**。想用自己的结构微调，可以先比较 Mol-1 和 Protenix-v1。下表分别核对四件事。L3 的随机初始化路径可以只有训练器，也可以附带完整初训配置。L4 还需重建原始数据和分阶段配方，实际复现作者成绩。**本次没有任何一项已完成 L4 验证。**

| 模型与版本 | L1 训练入口 | L2 自有数据微调 | L3 随机初始化训练 | L4 原始预训练与成绩 |
|---|---|---|---|---|
| OpenFold3 | 有 | 要求专用格式，通用 non-PDB 流程待完善 | 有初训与分阶段配置 | preview 数据证据强，OpenBind-0 需另核对，成绩未复现 |
| Protenix-v1 | 有 | 有 CIF、MSA 和模板流程 | 默认可不加载 checkpoint | 蒸馏数据与混合配方尚未完整对应 |
| Protenix-v2 | 共享代码有相关配置 | 原权重不开放，完整流程未确证 | 完整训练链未确证 | v1 的证据不能沿用 |
| OFold Medium/High | 有 | 支持自有结构与预训练权重 | 可构建新模型 | 默认 EDM 损失与论文完整配方有差距 |
| Mol-1 | 有 | 有小规模官方教程 | 可不加载 checkpoint | 完整预训练及合成数据交付未核实 |
| Boltz-1 | 有，配置路径已过时 | 有数据处理与预训练加载 | 有 | 结构与置信度训练及重要数据已公开，成绩未复现 |
| Boltz-2 | 公开部分组件 | 未见受支持的端到端流程 | 未见完整启动配方 | 官方仍标注 coming soon |
| OpenDDE-v1 | 统一微调入口 | 有，配置受限 | 该入口必须加载 checkpoint | 未见完整预训练交付 |
| OpenDDE-v2 | 统一微调入口 | 有，配置受限 | 同样要求 checkpoint，另有 tiny 随机模型单步测试源码 | 小模型测试无法验证原始预训练 |
| IntelliFold-v1 | 未见受支持入口 | 未见受支持流程 | 未见完整流程 | 未证实 |
| IntelliFold-v2 | 未见受支持入口 | 未见受支持流程 | 未见完整流程 | 未证实 |
| Chai-1 | 未见受支持入口 | 未见受支持流程 | 未见完整流程 | 未证实 |

[训练开放度核验全文](../training-audit/)列出 8 个仓库的提交和 27 条证据链接。“有”和“未见”只描述 2027-01-01 核验的官方版本。这次做了源码审查，未安装依赖、下载完整训练集、运行训练或复算论文成绩。离线包保留原文 `course/TRAINING_OPENNESS_AUDIT.source.zh.md`。

**数据与版本。** OpenFold3-preview 公开了约 13M 条 MGnify 长单体蒸馏样本，当前默认 OpenBind-0 的训练截止和架构已有变化。Protenix-v1 报告中的约 13M 单体与 14k 无序蒸馏样本，仍需逐项对应下载清单和采样权重。Boltz-1 的三份 YAML 引用旧类路径，Boltz-2 虽有 `training_step` 等组件，仍缺完整覆盖结构与亲和力训练的公开流程。

**看损失如何进入反向传播。** OFold 的 CLI 有 `pred / infer / train / eval`。[公共 Runner](https://github.com/valhalla-technology/OFold/blob/b0dec8457f9fe354817ac2a6efc5405640cd7bb6/ofold/runners/runner.py#L192) 固定使用 [`denoising_criterion`](https://github.com/valhalla-technology/OFold/blob/b0dec8457f9fe354817ac2a6efc5405640cd7bb6/ofold/model/training.py) 计算 EDM 坐标损失，默认 `compute_auxiliary_heads=False`。仅打开辅助头前向不会自动加入 distogram 和 confidence 损失。要对应论文，还要接入监督目标、安排阶段切换，并检验各项损失的梯度。

[OFold 报告 Table 5](https://github.com/valhalla-technology/OFold/blob/b0dec8457f9fe354817ac2a6efc5405640cd7bb6/report/OFold-Technical-Report.pdf) 两阶段的 trunk 深度均为 U{1…10}。第一阶段 crop 512、64 个噪声样本、关闭 EDR、冻结 confidence。第二阶段 crop 768、32 个噪声样本、启用 EDR，并用切断梯度的 20 步 mini-rollout 监督 confidence。报告还涉及 Muon + AdamW、跨领域采样、ERMA 领域风险重加权与 EMA 参数指数平均。[训练 `forward`](https://github.com/valhalla-technology/OFold/blob/b0dec8457f9fe354817ac2a6efc5405640cd7bb6/ofold/model/model.py) 默认按配置跑 10 次 trunk，能看到 EDR 深度采样。未传 `msa_indices` 时使用全部已准备的行，每轮抽 MSA 对应 `predict` 路径。

**看微调器真正更新哪些模块。** Mol-1 的示例用 384-token crop 和 48 个训练噪声实例，作者称这套默认配置可在一张配备 95 GiB 显存的 GPU 上运行。本次未测量峰值显存占用。推理时的 5 个输出样本是另一种计数。OpenDDE-v1/v2 微调默认只训练 diffusion。`all` 增加 trunk 和 distogram，confidence 仍冻结，v2 的 `constraint_embedder` 也冻结。这个入口关闭 MSA、RNA MSA 和模板，不能据此推断推理能力。

**许可按对象核对。** 固定版 AF3 代码为 Apache-2.0，官方权重另有非商业条件。OpenFold3 代码和参数为 Apache-2.0，preview 数据为 CC BY 4.0。Protenix-v1 的 Apache-2.0 不覆盖 [v2 专有、保密权重](https://github.com/bytedance/Protenix/blob/85767b811c40ed46e73a9b39519cf6bfca8701ba/README.md#L26)。OpenDDE 代码和 v1 权重为 Apache-2.0，v2 权重及衍生模型适用独立 Community License。OFold 主仓与当前 Medium、High 官方权重卡均标 MIT，历史 AGPL 镜像需另查。Mol-1 代码的 Apache-2.0、Boltz 代码的 MIT 都不能替代对权重或上游数据的逐项核验。

# 4. Technical points：recycle、seed、trunk、diffusion 与运行时

<figure class="diagram"><div class="diagram-scroll" tabindex="0"><img src="../figures/07.svg" alt="Seed 与样本预算" loading="lazy"></div><figcaption>图 7 · Seed 与样本预算</figcaption></figure>

## 4.1 五个预算加一个内存控制

| 参数 | 控制什么 | 增加最终候选数吗 |
| --- | --- | --- |
| Seeds，M | 不同随机流/模型运行；可能影响特征抽样、dropout、diffusion | 通常增加 |
| Samples per seed，K | 给定 trunk 条件下的独立坐标轨迹 | 增加 |
| Trunk passes，R | single/pair 的共享权重更新深度 | 不直接增加 |
| Diffusion steps，T | 每条采样轨迹的数值更新步数 | 不直接增加 |
| Token-refiner passes，D | 一个 denoiser 调用内部的 token 细化深度 | 不直接增加 |
| Chunk size | 同一运算一次处理多大的块，影响峰值显存与速度 | 不增加，也不是新的逻辑深度 |

以 5 seeds × 5 samples 为例，通常得到 25 个最终候选。每个 seed 的 5 条 diffusion 轨迹共享该 seed 最终 trunk 表征。增加到 10 seeds × 5 samples 和 5 seeds × 10 samples 都是 50 个候选，但前者通常需更多 trunk 计算，也可能探索更多 MSA/随机特征路径。两者不是等价搜索。

“5×5”是常见预算，不是所有论文、服务和模型的强制标准。原文“几乎所有标准评测都是5×5”过强；须保留实际实验预算和筛选规则。

## 4.2 Seed 与 recycle 是有条件的联系

Seed 是伪随机数生成器的初始化，不是一个三维 seed point。具体影响取决于在哪些代码路径调用随机数：训练可含数据 shuffle/crop、MSA 抽样、随机 recycle depth、噪声尺度、噪声、刚体增强和 dropout；推理可含 MSA 行选择、diffusion 初始噪声/逐步扰动、增强，有些实现启用 MC dropout。

OFold 的 `predict()` 确实在每个 trunk pass 抽 MSA；其低层训练 `forward()` 默认却接受全部已准备行。AF3、Protenix、OpenFold3 的抽样位置也要逐版本检查。**并非每个 AF3-like 模型的每次 recycle 都必然重采样 MSA，也并非所有推理都开启 dropout。** 若 trunk 是确定性的、输入固定，换 seed 可能只改变 diffusion。

还要注意 RNG 消耗顺序：增加 R 会多消耗随机数；如果 MSA 和 diffusion 共用一个串行随机流，即使 seed 数值相同，随后 diffusion 噪声也可能改变。科学对照应尽可能分别固定 MSA、trunk、diffusion 子随机流，或缓存最终条件/采样噪声。仅写“same seed”不足以证明只改了一个因素。

同一个 seed 在不同 GPU、kernel、精度或 CP rank 数下不一定逐 bit 一致。报告应写 reproducibility level：相同输入和配置、相同候选标识、数值容差下等价，还是要求逐 bit。候选之间有关联，25 个输出不等于 25 个独立实验。

## 4.3 Recycle 的 off-by-one 与 quick variants

| 已检实现/设置 | 配置值如何计数 | 解读 |
| --- | --- | --- |
| 官方 AF3 `num_recycles=10` | 初次 + 10 次额外 recycle | 11 次 trunk pass |
| OpenFold3 `num_recycles=3` 基础配置 | 额外次数，`num_cycles = num_recycles + 1` | 训练抽 0–3，评估固定 3，合计 4 passes；本工作区较深预算另设 10，不是上游默认 |
| Protenix Base `N_cycle=10` | `range(N_cycle)` | 10 次 trunk pass，通常 200 sampling steps |
| Protenix Mini/Tiny 默认 | 4 cycles、5 diffusion steps | 特定训练过的快速配置，不能理解成任意大模型直接少跑就等价 |
| Mol-1 开源推理默认 | 20 Pairformer passes、200 steps、5 samples | 默认微调示例却为较浅循环，不能把预训练课程套到微调默认值 |
| OFold-High | `num_recycles=10` 包括初次 | 10 passes；EDR 另有 D=2 高噪声开关 |
| OpenDDE-v2 | `N_cycle=10` 为总次数 | 默认200 steps；官方另建议25 steps作较快选项，困难目标用200 |
| Chai-1 | 已检 `num_trunk_recycles=3` 用于 `range()` | 3 passes，200 steps、默认1个trunk sample与5个diffusion samples；逐轮MSA子采样默认关闭 |

AF3 论文训练时常见 1–4 次 trunk 前向（0–3 额外 recycle）与推理更深，是训练和推理预算不同的例子。Mol-1 报告还讨论训练阶段随 crop/depth 调整与更深推理；特定基准使用 10/20/30 的结果必须附对应任务，不能用一个数字代表所有评测。

Protenix Mini v0.5 的公开配置约 134.06M 参数、16 Pairformer blocks、8 diffusion token blocks；Tiny 约 109.50M、8 Pairformer blocks、8 diffusion token blocks，二者 MSA blocks 为1。Mini ESM/ISM 的约135.22M是共折叠网络的表项，不能当作包含 ESM2-3B 特征模型的整条链路参数量。它们的5-step sampler还改变 `gamma0` 与 `step_scale_eta`，不是只改循环上限。

“Quick”至少有四种不同改动：更小架构；减少 R/T/K；MSA-free 或语言模型特征；蒸馏/专门训练的快速采样。更小架构和较少轮数减少计算量；MSA-free 改变输入信息，蒸馏则改变训练目标及模型适用的采样预算。配置名字并不能保证精度收益，适配 checkpoint 和公开评测才是依据。Protenix 的 ESM/ISM 相关变体还要区分“支持 MSA”与“默认不使用 MSA”。

## 4.4 与 Looped Transformer 的真正关系

<figure class="diagram"><div class="diagram-scroll" tabindex="0"><img src="../figures/08.svg" alt="三类共享权重循环" loading="lazy"></div><figcaption>图 8 · 三类共享权重循环</figcaption></figure>

共同点是 recurrent depth：同一组参数多次作用于变化的状态，在参数存储相近的情况下增加计算深度。例如同一个 12-layer block 运行四轮，经过 48 次层计算，但没有 48 层独立权重。

区别在状态与目标：AF3-like 维护显式 pair 几何关系，输出原子坐标；Looped LM 通常更新语言 token 隐状态，优化 next-token loss，可能需要每轮独立的 KV cache、iteration conditioning 或退出门。CoT 是生成额外可见 token，latent loop 是一个输出 token 之前的内部计算；二者可并存。

| 训练策略 | 梯度经过哪些调用 | 主要取舍 |
| --- | --- | --- |
| 完整 BPTT | 所有循环 | 跨轮信用分配完整；激活/重算成本与深度增加 |
| 末轮截断 | 仅最后一次 | 低激活成本；忽略早期状态对参数的依赖 |
| 后 k 轮截断 | 最后若干次 | 控制成本，同时保留局部跨轮梯度 |
| 多深度辅助 loss | 取决于 detach 与 loss 放置 | 鼓励不同深度可用；不自动保证退出策略或更深更好 |

Huginn 是可查源码的对照：它把 no-grad 前缀和带梯度后缀明确分开；公开 checkpoint 配置记录 `mean_recurrence=32`、`mean_backprop_depth=8`。**“mean backprop depth=8”不能粗略改写成所有调用都硬上限8轮**，实际 sampler 可随训练方案改变。其共享 block 与 AF3 recycling 属于同类参数复用思想，而不是“语言模型都完整反传、AlphaFold 都只末轮”的二分。

[Huginn 论文](https://arxiv.org/abs/2502.05171) · [实现 `iterate_forward`](https://github.com/seal-rg/recurrent-pretraining/blob/main/recpre/model_dynamic.py#L1164-L1197) · [模型配置](https://huggingface.co/tomg-group-umd/huginn-0125/blob/main/config.json)。更早的 [Universal Transformer](https://arxiv.org/abs/1807.03819) 已研究跨深度共享和自适应计算。

关于 Grok 5、GLM-5.4、Dory2.0、Inkling 2、Nanbeige、Loopie、Ouro/LoopLM、Closing the Loop 与 SMELT 等具体产业宣称和数值，当前没有逐项完成一手核验，不作为本课程的已证实事实。它们留下两个需要阅读原论文的问题：比较是否配平参数/FLOPs/数据/KV cache；节省的是权重显存、训练 FLOPs、串行延迟，还是达到相同正确率的总成本。对闭源产品，thinking 行为或 MoE 披露不能单独证明其使用共享权重 loop。

## 4.5 cuEq × BioIR × Fold-CP：结合点在哪里

<figure class="diagram"><div class="diagram-scroll" tabindex="0"><img src="../figures/09.svg" alt="BioIR、cuEq 与 Fold-CP" loading="lazy"></div><figcaption>图 9 · BioIR、cuEq 与 Fold-CP</figcaption></figure>

**cuEquivariance 是算子层。** 在这条链路上，应具体看 triangle attention/multiplication 的支持形状、dtype、训练 backward 和版本。库名字里的 equivariance 不表示 Pairformer 的全部隐表征因此自动具有 SE(3) 等变性；结构模型的旋转处理、坐标增强与局部原子模块需要分别检查。

**BioIR 是推理执行层。** 当前公开说明使用普通 PyTorch `nn.Module`，不要求先构建 TensorRT engine；提供模型适配、输入 processor、内核选择、CUDA graph、批量/流水线等能力。trunk recycling、diffusion step 与 confidence 可成为图捕获范围，形状/容量超过阈值时可退回 eager。CUDA Graph replay 主要减少重复启动与调度成本；torch.compile 还可能融合运算并生成不同内核。两者都不能直接证明预测更准。

一些 runtime 控制会改变算法近似，例如 `frame_reuse_period`。它需要独立质量验证，不能和保持同一数学运算的算子替换混为一类。各模型支持状态、是否使用 MC dropout、如何处理 MSA/seed 也属于适配器行为。

**Fold-CP 是模型激活分布层。** 它将 pair/sequence 上下文切给多个 GPU，同时通过通信保留全局依赖。单个大复合物需要多 GPU 合作；这与“一张卡一个 seed”的数据并行不同。 在 2×2 四卡示意中，pair z 的两个 token 轴都分片，每卡保留 N/2×N/2×Cz；single s 按行分片、按列复制；MSA 可同时按序列行与 token 轴切分。原子随所属 token 分片，边界窗口与不等长原子数需要 padding/通信。非对角 pair tiles 保留跨分区相互作用，不能用删掉它们来冒充精确 CP。当前公开实现有 1D 与 2D 路线，不应沿用“所有 CP GPU 数必须是完全平方数”的旧说法。当前仓库以 Boltz-2 proof of concept 为主，prediction guide 只接收预处理输入，`use_templates` 被保留供未来使用，distributed TemplateModule 尚未实现；这不等于 AF3 全功能的即插即用分布式版本。

已检 Fold-CP 指南的重要细节：triangle attention 可由 CP 层流动 K/V/bias，再用 cuEq/TRIFAST 计算本地块并合并 log-sum-exp；distributed triangle multiplication 则采用分布式 BMM 与矩阵乘法，**不是将原单卡 cuEq triangle-multiplication kernel 完全照搬到每个 shard**。通信包括布局变换、gather/reduce 类操作或 ring 流动，具体由算子与 placement 决定。

[BioIR 固定提交的支持表](https://github.com/NVIDIA-BioNeMo/BioNeMo-Inference-Runtime/blob/4d2c20e46befac7ac7283dfeedbb68564a3a5335/docs/ref/support-matrix.md#L31-L113)列出 `openfold3`、`protenix-v2`、`opendde`（OpenDDE v2.0.0）和 Boltz-1/2 的折叠工作流。`boltz-2-affinity` 走单独的实验性评分工作流。此版 `build_workflow` 多卡执行仅支持独立副本。把一次前向分到多卡的上下文并行仍在规划中。独立的 Fold-CP 项目已在 Boltz-2 上实现上下文并行，不能据此推断 BioIR 已内置 Fold-CP。以上结论对应仓库提交 `4d2c20e`，安装的 0.3.0 发行包可能不同。[BioIR](https://github.com/NVIDIA-BioNeMo/BioNeMo-Inference-Runtime/blob/4d2c20e46befac7ac7283dfeedbb68564a3a5335/README.md) · [Fold-CP 论文](https://arxiv.org/abs/2603.14806) · [cuEquivariance](https://github.com/NVIDIA/cuEquivariance)

## 4.6 内存、通信与计算预算怎样一起算

共享参数节省参数及 optimizer 状态存储；反复前向仍需计算。末轮截断减少要保留的 recurrent activations；checkpointing 通过重算省显存；chunking 限制中间临时张量；CP 把同一个样本的激活分到多卡。这四种操作在不同维度工作。

一个粗略计算量模型是：

<div class="equation" tabindex="0" aria-label="数学公式"><span class="katex-display"><span class="katex"><span class="katex-mathml"><math xmlns="http://www.w3.org/1998/Math/MathML" display="block"><semantics><mrow><msub><mi>C</mi><mrow><mi mathvariant="normal">t</mi><mi mathvariant="normal">o</mi><mi mathvariant="normal">t</mi><mi mathvariant="normal">a</mi><mi mathvariant="normal">l</mi></mrow></msub><mo>≈</mo><mi>M</mi><mtext> ⁣</mtext><mrow><mo fence="true">[</mo><mi>R</mi><mtext> </mtext><msub><mi>C</mi><mrow><mi mathvariant="normal">t</mi><mi mathvariant="normal">r</mi><mi mathvariant="normal">u</mi><mi mathvariant="normal">n</mi><mi mathvariant="normal">k</mi></mrow></msub><mo>+</mo><mi>K</mi><munderover><mo>∑</mo><mrow><mi>t</mi><mo>=</mo><mn>1</mn></mrow><mi>T</mi></munderover><mrow><mo fence="true">(</mo><msub><mi>C</mi><mrow><mi mathvariant="normal">a</mi><mi mathvariant="normal">t</mi><mi mathvariant="normal">o</mi><mi mathvariant="normal">m</mi></mrow></msub><mo>+</mo><msub><mi>D</mi><mi>t</mi></msub><msub><mi>C</mi><mrow><mi mathvariant="normal">t</mi><mi mathvariant="normal">o</mi><mi mathvariant="normal">k</mi><mi mathvariant="normal">e</mi><mi mathvariant="normal">n</mi></mrow></msub><mo fence="true">)</mo></mrow><mo>+</mo><mi>K</mi><msub><mi>C</mi><mrow><mi mathvariant="normal">c</mi><mi mathvariant="normal">o</mi><mi mathvariant="normal">n</mi><mi mathvariant="normal">f</mi><mi mathvariant="normal">i</mi><mi mathvariant="normal">d</mi><mi mathvariant="normal">e</mi><mi mathvariant="normal">n</mi><mi mathvariant="normal">c</mi><mi mathvariant="normal">e</mi></mrow></msub><mo fence="true">]</mo></mrow><mi mathvariant="normal">.</mi></mrow><annotation encoding="application/x-tex">C_{\mathrm{total}}\approx M\!\left[R\,C_{\mathrm{trunk}}+K\sum_{t=1}^{T}\left(C_{\mathrm{atom}}+D_t C_{\mathrm{token}}\right)+K C_{\mathrm{confidence}}\right].</annotation></semantics></math></span><span class="katex-html" aria-hidden="true"><span class="base"><span class="strut" style="height:0.8333em;vertical-align:-0.15em;"></span><span class="mord"><span class="mord mathnormal" style="margin-right:0.07153em;">C</span><span class="msupsub"><span class="vlist-t vlist-t2"><span class="vlist-r"><span class="vlist" style="height:0.3361em;"><span style="top:-2.55em;margin-left:-0.0715em;margin-right:0.05em;"><span class="pstrut" style="height:2.7em;"></span><span class="sizing reset-size6 size3 mtight"><span class="mord mtight"><span class="mord mtight"><span class="mord mathrm mtight">total</span></span></span></span></span></span><span class="vlist-s">​</span></span><span class="vlist-r"><span class="vlist" style="height:0.15em;"><span></span></span></span></span></span></span><span class="mspace" style="margin-right:0.2778em;"></span><span class="mrel">≈</span><span class="mspace" style="margin-right:0.2778em;"></span></span><span class="base"><span class="strut" style="height:3.0954em;vertical-align:-1.2671em;"></span><span class="mord mathnormal" style="margin-right:0.10903em;">M</span><span class="mspace" style="margin-right:-0.1667em;"></span><span class="mspace" style="margin-right:0.1667em;"></span><span class="minner"><span class="mopen delimcenter" style="top:0em;"><span class="delimsizing size4">[</span></span><span class="mord mathnormal" style="margin-right:0.00773em;">R</span><span class="mspace" style="margin-right:0.1667em;"></span><span class="mord"><span class="mord mathnormal" style="margin-right:0.07153em;">C</span><span class="msupsub"><span class="vlist-t vlist-t2"><span class="vlist-r"><span class="vlist" style="height:0.3361em;"><span style="top:-2.55em;margin-left:-0.0715em;margin-right:0.05em;"><span class="pstrut" style="height:2.7em;"></span><span class="sizing reset-size6 size3 mtight"><span class="mord mtight"><span class="mord mtight"><span class="mord mathrm mtight">trunk</span></span></span></span></span></span><span class="vlist-s">​</span></span><span class="vlist-r"><span class="vlist" style="height:0.15em;"><span></span></span></span></span></span></span><span class="mspace" style="margin-right:0.2222em;"></span><span class="mbin">+</span><span class="mspace" style="margin-right:0.2222em;"></span><span class="mord mathnormal" style="margin-right:0.07153em;">K</span><span class="mspace" style="margin-right:0.1667em;"></span><span class="mop op-limits"><span class="vlist-t vlist-t2"><span class="vlist-r"><span class="vlist" style="height:1.8283em;"><span style="top:-1.8829em;margin-left:0em;"><span class="pstrut" style="height:3.05em;"></span><span class="sizing reset-size6 size3 mtight"><span class="mord mtight"><span class="mord mathnormal mtight">t</span><span class="mrel mtight">=</span><span class="mord mtight">1</span></span></span></span><span style="top:-3.05em;"><span class="pstrut" style="height:3.05em;"></span><span><span class="mop op-symbol large-op">∑</span></span></span><span style="top:-4.3em;margin-left:0em;"><span class="pstrut" style="height:3.05em;"></span><span class="sizing reset-size6 size3 mtight"><span class="mord mtight"><span class="mord mathnormal mtight" style="margin-right:0.13889em;">T</span></span></span></span></span><span class="vlist-s">​</span></span><span class="vlist-r"><span class="vlist" style="height:1.2671em;"><span></span></span></span></span></span><span class="mspace" style="margin-right:0.1667em;"></span><span class="minner"><span class="mopen delimcenter" style="top:0em;">(</span><span class="mord"><span class="mord mathnormal" style="margin-right:0.07153em;">C</span><span class="msupsub"><span class="vlist-t vlist-t2"><span class="vlist-r"><span class="vlist" style="height:0.2806em;"><span style="top:-2.55em;margin-left:-0.0715em;margin-right:0.05em;"><span class="pstrut" style="height:2.7em;"></span><span class="sizing reset-size6 size3 mtight"><span class="mord mtight"><span class="mord mtight"><span class="mord mathrm mtight">atom</span></span></span></span></span></span><span class="vlist-s">​</span></span><span class="vlist-r"><span class="vlist" style="height:0.15em;"><span></span></span></span></span></span></span><span class="mspace" style="margin-right:0.2222em;"></span><span class="mbin">+</span><span class="mspace" style="margin-right:0.2222em;"></span><span class="mord"><span class="mord mathnormal" style="margin-right:0.02778em;">D</span><span class="msupsub"><span class="vlist-t vlist-t2"><span class="vlist-r"><span class="vlist" style="height:0.2806em;"><span style="top:-2.55em;margin-left:-0.0278em;margin-right:0.05em;"><span class="pstrut" style="height:2.7em;"></span><span class="sizing reset-size6 size3 mtight"><span class="mord mathnormal mtight">t</span></span></span></span><span class="vlist-s">​</span></span><span class="vlist-r"><span class="vlist" style="height:0.15em;"><span></span></span></span></span></span></span><span class="mord"><span class="mord mathnormal" style="margin-right:0.07153em;">C</span><span class="msupsub"><span class="vlist-t vlist-t2"><span class="vlist-r"><span class="vlist" style="height:0.3361em;"><span style="top:-2.55em;margin-left:-0.0715em;margin-right:0.05em;"><span class="pstrut" style="height:2.7em;"></span><span class="sizing reset-size6 size3 mtight"><span class="mord mtight"><span class="mord mtight"><span class="mord mathrm mtight">token</span></span></span></span></span></span><span class="vlist-s">​</span></span><span class="vlist-r"><span class="vlist" style="height:0.15em;"><span></span></span></span></span></span></span><span class="mclose delimcenter" style="top:0em;">)</span></span><span class="mspace" style="margin-right:0.2222em;"></span><span class="mbin">+</span><span class="mspace" style="margin-right:0.2222em;"></span><span class="mord mathnormal" style="margin-right:0.07153em;">K</span><span class="mord"><span class="mord mathnormal" style="margin-right:0.07153em;">C</span><span class="msupsub"><span class="vlist-t vlist-t2"><span class="vlist-r"><span class="vlist" style="height:0.3361em;"><span style="top:-2.55em;margin-left:-0.0715em;margin-right:0.05em;"><span class="pstrut" style="height:2.7em;"></span><span class="sizing reset-size6 size3 mtight"><span class="mord mtight"><span class="mord mtight"><span class="mord mathrm mtight">confidence</span></span></span></span></span></span><span class="vlist-s">​</span></span><span class="vlist-r"><span class="vlist" style="height:0.15em;"><span></span></span></span></span></span></span><span class="mclose delimcenter" style="top:0em;"><span class="delimsizing size4">]</span></span></span><span class="mspace" style="margin-right:0.1667em;"></span><span class="mord">.</span></span></span></span></span></div>

M 为 seed 数、K 为每 seed 样本数，R 为总 trunk passes，T 为采样更新数。这个式子忽略 solver 多次调用、并行批处理、编译与通信，描述计算量，不预测墙钟时间。对 OFold EDR，D_t 随 sigma 改变，不是整条轨迹固定乘2。

以 N=4096、Cz=128、BF16 为教学例，一个 pair 张量的原始存储是 4 GiB；Cz=512 则是 16 GiB。4-way 理想均分分别为 1/4，但实际还需参数、其他激活、通信 buffer、padding 和临时存储。CP 不保证显存完全按 P 分之一、速度完全乘 P；大 GPU 数下通信可能成为瓶颈。

训练多卡要同步影响执行控制流的深度选择，并保持 dropout/RNG 与重算一致；随机循环与编译图缓存相互作用。MoE 的 expert parallelism、tensor parallelism、data parallelism 和 CP 是不同维度，只有源码真正支持的组合才能写进 launch command。

# 5. Slurm scripts of AF3-like applications

<figure class="diagram"><div class="diagram-scroll" tabindex="0"><img src="../figures/10.svg" alt="Slurm 准备、阵列与汇总" loading="lazy"></div><figcaption>图 10 · Slurm 准备、阵列与汇总</figcaption></figure>

完整部署说明见 Slurm 操作教程（工作区文件 `slurm/OPERATIONS.zh.md`）。本次收到的是粘贴的讲义与脚本；已根据固定源码改成可以审阅的 pipeline，当前没有集群，尚未提交真实作业。`slurm/pipeline.py plan` 固定输入、MSA、预算与站点资源；`submit` 默认打印命令，仅 `--execute` 提交。

CPU/GPU解耦的关键是数据交接。`run_openfold align-msa-server` 调用远程 ColabFold 服务，并非离线本地搜库。其产物 `query_msa.json` 必须进入后续GPU输入；仅创建A3M目录不会让模型自动读取。预先计算MSA模式和single-sequence smoke模式有独立配置，不会默默发送序列到公共服务。

每个 array task 对应一个明确seed；一个seed可生成多个diffusion samples。日志目录在提交前创建，输出按attempt/seed隔离，`afterok`控制准备依赖，`afterany`保证失败也有汇总。重跑写新attempt，不覆盖失败记录。分区/account/共享路径由site配置提供；模板不能猜集群设置，也不能仅分配多张GPU就宣布启用了CP。

抗体、多肽、环肽和大环分子的输入合同见教程。当前OF3原生schema包含 `cyclic: true`；非天然残基位置为1-based。OFold的token-bond component索引为0-based，端点使用`first`/`second`。模型间转换必须明确，不能只替换命令名。

费用汇总区分wall time、分配GPU-hours与实际利用率，保留失败/取消/OOM，避免把`.batch`/`.extern`重复计费。主机MaxRSS不是显存峰值。离线契约测试验证seed配置、MSA交接、任务ID/依赖、部分提交失败、产物缺失和成本聚合；`application.py`进一步调用真实评估器和显式选择策略，缺产物或缺策略会留下blocked状态。这些测试不证明站点环境与实际吞吐，当前结果见`slurm/validation.json`。

七阶段 `design_campaign.py` 已串起 RFD4→输入bridge→prep→seed array→collect→eval→selection，31项离线测试全部通过且无跳过。内置bridge只接受完整标准蛋白、精确target序列、显式链角色与空约束；环肽、非标准残基、配体、大环需要保留化学连接的专用bridge。涉及参考指标的选择策略强制声明reference kind、双向coverage与所需参考链；设计自洽度不能冒充实验准确率。未执行真实GPU模型或Slurm提交。

# 6. Model evaluation 与个人研究工作台

<figure class="diagram"><div class="diagram-scroll" tabindex="0"><img src="../figures/11.svg" alt="模型分歧与实验评估" loading="lazy"></div><figcaption>图 11 · 模型分歧与实验评估</figcaption></figure>

## 6.1 多模型结构研究流程

个人研究工作台把模型学习、实验配置和证据比较连在一起：从同一抗体–抗原输入出发，记录 Template/Pocket 与 MSA 条件，比较不同 seed 和模型产生的结构，检查 Protein Contacts Profile，并保留每个候选的来源、置信度和运行成本。

示例参考结构为 PDB 9PI9。公开 PDB 的标题为 **sacituzumab Fab bound to TROP2 dimer**：重链 A/C、轻链 B/D、TROP2 E/F。PDB 还包含 G 链的 NAG 等非蛋白记录，六链说的是六条蛋白链。因此界面用 Fab；Fv 与完整 Fab 不是同一结构范围。做 Fv 对照时应显式裁定 variable-domain 残基范围，不能只改标签。

“6 模型 × 5 samples = 30”是一个可配置实验设计。原型中的真实 reference、导入的模型结果、教学合成数据必须区分。本轮不声称已经生成 30 个 AF3-like 预测。Template/Pocket 是输入条件和结果解释的一部分，只有模型 API 真正支持时才能作为已执行约束；从参考结构提取 pocket 再用于预测也会改变基准的盲测性质。

## 6.2 指标各回答什么

| 指标 | 是否需要实验参考 | 合理解读与限制 |
| --- | --- | --- |
| pLDDT / PAE / ipTM 等 | 不需要 | 模型自身估计；跨模型未经校准不直接排序 |
| Protein contacts profile | 不需要 | 统计界面残基/原子接触与候选间频率；阈值、链选择、原子选择须明确 |
| RMSD | 需要 | 对应原子经过刚体拟合后的偏差；全复合物拟合可能掩盖某条链的对接误差 |
| lDDT | 需要 | 保留参考局部距离的比例，不依赖全局刚体拟合；必须声明原子集合、邻域与缺失规则 |
| DockQ | 需要 | 蛋白界面质量，结合接触和界面/配体 RMSD；多链与链排列必须正确映射 |
| Clash screening | 不一定 | 坐标近接触筛查；若没有键图、元素半径与氢处理，不能叫标准 MolProbity clashscore |
| Runtime / GPU-hours / memory | 不需要结构参考 | 保留 warm/cold start、MSA、编译、所有 seed/sample 和失败重试的计费边界 |

标准 lDDT 思路：在参考距离小于 15 Å 的有效邻居对上，分别统计预测距离误差小于 0.5、1、2、4 Å 的比例并平均。若只取 Cα，这是 Cα-lDDT；不能写成全原子 lDDT。脚本应公开缺失残基的处理和覆盖率，避免把难预测原子删掉后获得虚高分数。

本工作区实现明确命名为 `lddt_pair_mean`：它按参考的跨残基原子对加权，未声称与 OpenStructure 的残基平均/立体化学处理完全一致。默认 contacts 是所有跨链重原子最小距离小于 5 Å 的残基对；需按 chain pair 筛选真正的抗体–抗原界面；近接触是跨链重原子对小于 2 Å，漏掉链内碰撞，可能把共价跨链键或金属配位标出来，因此只作筛查。DockQ 通过可选官方程序调用；本轮已在独立环境安装2.1.3，并用mmCIF、刚体变换和固定受体3 Å位移做实际接口验证。

不同候选做 contact frequency 前必须先统一 canonical chain/residue 映射；当前评估器的 `chain_map` 用于参考对应，contacts 仍保留输入编号，不能直接跨不同链名相加。默认缺失/额外原子会导致映射失败；只有显式 `--allow-partial` 才在交集上评分并报告覆盖率，而且不惩罚缺失。没有有效邻居对、没有参考或映射失败时，输出分别保留 null/错误，不补造分数。

独立六原子对照表明：删掉整条B链后，partial评分仍可得到RMSD≈0、lDDT=1，预测端覆盖率100%，参考端覆盖率却只有66.7%。因此界面同时展示双向覆盖率、缺失链及实际参与评分的链。链完整性必须先于高分解释，按原子名匹配也不自动解决配体对称性。

RMSD 先确定 chain/residue/atom 对应关系，再做 Kabsch 刚体拟合；配体对称原子与同源链交换需要专门处理。抗体–抗原评测常需要固定抗原后观察抗体偏差，或用标准 DockQ 评估界面，不能仅依赖全复合物 RMSD。

## 6.3 没有晶体结构，怎样选择模型与候选

没有实验参考时，不计算“准确度=多少”。两个预测仍可以计算 RMSD/lDDT，但只能称结构一致性；没有任何比较结构时，当前脚本的这些指标保留为空。先检查化学与链完整性、置信度分布、严重碰撞、接触是否落在合理区域，再检查不同 seeds/模型对界面的支持程度，并聚类保留不同假设。多个模型一致也可能来自共同训练偏差，不能当独立实验确认。

最高 ranking score 不一定正确，更不能保证真实结合。跨模型选型应在预先固定的验证集合上比较任务分层表现；在新靶标上，使用自己的选择规则并记录候选来源。既报告模型自身排序的 top-1，也可报告有实验真值后的 oracle best-of-N，但后者只是搜索上限，不能作为部署时可实现的选型成绩。

比较 5×5 与 1×25、10/20 passes、200/少步 sampler、cuEq/原生 kernel、单卡/CP 时，应固定输入、checkpoint、MSA、模板、选择规则和有效随机流，并记录全部候选及失败。推荐先做小而配对的消融，而不是同时改五个旋钮后只比较最佳结构。

## 6.4 一个能暴露全局指标盲点的实测对照

完整操作见 跨模型评估教程（工作区文件 `EVALUATION_GUIDE.zh.md`）。把9PI9的A链相对E链平移3 Å，再整体旋转平移：全重原子RMSD为0.926945 Å，`lddt_pair_mean`为0.978660；固定E后A链偏差为3.000007 Å，官方DockQ为0.689924。链内距离大量保留，全局拟合又能分摊位移，因此“全局分数很好”不能替代界面判断。这是人为几何对照，不是模型预测成绩。

## 6.5 外部基准、模型选择与研究资产

工作台收录了 [CoFold Arena](https://cofoldarena.ai/) 2026-12-25 的公开结果。研究页可切换 440 个目标的完整窗口，以及从 2025-07-01 开始的 277 个目标。后者包含 276 个 PDB，9YXV 有两个抗体条目，需要按 PDB 与抗体 ID 一起配对。这份榜单只评测抗体–蛋白抗原。AF3 类模型使用 1 个 seed、5 个扩散样本和总共 10 次主干前向。AF-Multimer 使用一个结构。ESMFold2-Fast 只有无 MSA 成绩，官网汇总表保留这一例外，工作台的 MSA 配对页将它排除。OpenFold3 的成绩来自 preview2，不能套用到 OpenBind-0。

较严格MSA窗口的平均DockQ为OFold-High 0.39642、OpenDDE-v2 0.38692；acceptable成功率却是OpenDDE-v2 52.35%、OFold-High 50.90%。按277个target、10,000次探索性配对bootstrap，平均差的95%区间为[-0.03442,0.05306]，跨过0。不能从均值排序宣称明确胜出。原始来源、计算口径与日期保存在`catalog/external-benchmarks.json`，重计算保存在`catalog/arena-comparison.json`。

### 多测一个模型，能多覆盖多少目标？

在[评估工作台](/digital-biology/workspace/cofold/)选择 CoFold Arena、共享 MSA 和 DockQ ≥ 0.49。277 个抗体–抗原目标里，OFold-High 命中 124 个，OpenDDE-v2 命中 120 个。**只有前者达标的有 40 个，只有后者达标的有 36 个。** 两者都能做对的有 84 个，都没做对的有 117 个。点击 [9LAD](/digital-biology/workspace/cofold/?case=9LAD) 和 [9PUO](/digital-biology/workspace/cofold/?case=9PUO)，看同一对模型如何在两个靶标上互换优势。三维视图展示实验坐标，分数来自[公开评测](https://cofoldarena.ai/methodology)。

再打开 [FoldBench 蛋白–RNA](/digital-biology/workspace/cofold/?benchmark=protein_rna)。从[原论文](https://doi.org/10.1038/s41467-025-67127-3)源表按组装体和链对取交集，70 个界面中有 46 个在五个模型上均可评分。AlphaFold 3 和 Boltz-1 各命中 30 个，其中 29 个重合。8EY8 只有前者命中，8EY7 只有后者命中。排除缺测会改变样本构成，复算时要保留分母和[评估器版本](https://github.com/BEAM-Labs/FoldBench)。

**如何判断第二个模型值不值得跑？** 第一例中至少一个模型达标的有 160 个，覆盖率为 57.8%。这个上限用到了实验答案。实际选型时，让同一个模型多采样作为等算力对照，预先定好选样规则，在留出的靶标上比较最终只交一份结构的命中率、失败率和 GPU 小时。

### 每周看前五，长期跟踪哪些版本？

[CoFold Arena](https://cofoldarena.ai/) 在 2026-12-25 更新的默认榜覆盖 277 个抗体–抗原目标。选择 Unseen、Fab 与 VHH、MSA，按家族分组并依平均 DockQ 排名。前五依次是 **OFold-High 0.39642、OpenDDE-v2 0.38692、Mol-1 0.34883、Promera-2 0.32151、ESMFold2 0.25822**。同一家族只占一个名次。每周核验新进、离榜、换版和目标集变化。以下模型即使不在前五，也保留在工作台。

**[官方 AlphaFold 3 × 论文版 Protenix](/digital-biology/workspace/cofold/?pair=af3)**　[Google DeepMind 的 AlphaFold 3](https://github.com/google-deepmind/alphafold3) 使用 JAX 和 Haiku，AF3-TF 是工作台里的检索别名。Arena 当前没有该模型的同口径分数，改看 [FoldBench 论文](https://doi.org/10.1038/s41467-025-67127-3) 的补充表 2 和 3。五个模型共同可评的 160 个抗体界面里，按 DockQ ≥ 0.23，AF3 命中 78 个，Protenix 命中 57 个，双方都命中 44 个。增加 Protenix 能覆盖另外 13 个，合计上限为 91 个。论文使用 AF3 提交 `948827f4` 和 Protenix 提交 `ca0170c2`。这组成绩不能记到下面的 v1 或 v2 名下。

**[Protenix v1 × v2](/digital-biology/workspace/cofold/?pair=protenix)**　Arena 已将 [Protenix-v2](https://github.com/bytedance/Protenix/blob/85767b811c40ed46e73a9b39519cf6bfca8701ba/docs/PX2.pdf) 标为历史版本。277 个目标中有 13 个缺测，保留 264 个共同目标。使用 MSA 和 DockQ ≥ 0.49，训练截止于 2021-09-30 的 v1 与 v2 分别命中 56、93 个，其中各自独有 11、48 个。[训练截止于 2025-06-30 的 v1](/digital-biology/workspace/cofold/?pair=protenix-2025) 命中 60 个。比较版本时同时记录训练截止和可评目标。

**[Mol-1 × ESMFold2](/digital-biology/workspace/cofold/?pair=mol-esm)**　沿用同一门槛，在 277 个目标上各自独有 46、22 个。打开 9GVN 和 8VTD 查看两种相反分歧对应的实验坐标。展开“再加一个模型”，选历史 v2。把三者限制到同一批 264 个目标后，前两者合计覆盖 121 个，再加 v2 可达 134 个。新增的 13 个代表已知实验答案时的覆盖上限。

本地实验库保存结果、模型/seed/checkpoint与比较协议；相同内容重复导入幂等，新结果保留新记录。方法对照与教学数据不进入排名。每周一10:00（上海时间）的本机更新会核验模型、论文和基准变化，保存版本快照；已验证执行基线与历史实验保持可追溯。

## 6.6 本工作区的验证边界

源码阅读、版本固定、命令构造检查、标量梯度演示与几何评测单元测试，均可在本机完成。它们验证脚本和解释的一部分；不能证明大型模型环境、权重和数据齐备，也不能替代实际 GPU 训练收敛、结构准确度或集群可用性。

网页与macOS WebView提供全原子WebGL、模型结果导入、chain/anchor叠合、局部误差、contacts联动、官方DockQ、成本和实验归档。Slurm操作教程与脚本已根据收到的材料更新；真实提交与模型运行仍需实际站点配置和GPU验收。

## 主要核验来源

- [AF3：固定源码与计数](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/model.py)。

- [OpenFold3：固定训练指南](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/docs/source/training.md)、[官方自有数据微调管线](https://github.com/OpenFoldConsortium/atomworks-openfold3-finetune-pipeline)。

- [Protenix：模型变体](https://github.com/bytedance/Protenix/blob/85767b811c40ed46e73a9b39519cf6bfca8701ba/configs/configs_model_type.py)、[Mol-1：微调](https://github.com/molence/Mol-1/blob/442a4df50f0b299c52dc89d0fd30491cae39f0a8/docs/finetune.md)。

- [OpenDDE-v2：官方说明](https://github.com/aurekaresearch/OpenDDE/blob/41f404af54df1a810c22d256cc9f314dbbf9a149/README.md#minimal-finetuning)、[Boltz：训练状态](https://github.com/jwohlwend/boltz/blob/b1ebfc46ecf57f5414e0d1a6f9027bbb122c53bc/README.md#training)、[Chai-1](https://github.com/chaidiscovery/chai-lab/blob/27e6055bed9e2abeb455674108aaec453a42d84e/README.md)。

- [OFold trunk 梯度](https://github.com/valhalla-technology/OFold/blob/b0dec8457f9fe354817ac2a6efc5405640cd7bb6/ofold/model/model.py#L821-L885)、[EDR 梯度](https://github.com/valhalla-technology/OFold/blob/b0dec8457f9fe354817ac2a6efc5405640cd7bb6/ofold/modules/denoiser/coordinate.py#L472-L539)。

- [Fold-CP 技术指南](https://github.com/NVIDIA-BioNeMo/boltz-cp/blob/dedfdba3f33fd650aeb8f2da1005b44ebd03f95e/plugins/fold-cp/reference/cp_tech_guide.md)、[cuEq 本地 attention 调用](https://github.com/NVIDIA-BioNeMo/boltz-cp/blob/dedfdba3f33fd650aeb8f2da1005b44ebd03f95e/src/boltz/distributed/model/layers/triangular_attention.py#L737-L752)。

- [PDB 9PI9](https://www.rcsb.org/structure/9PI9)：网页参考结构来源；不是本轮模型预测。



