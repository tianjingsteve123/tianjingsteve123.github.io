# AF3 架构逐模块：从输入分子到可验证的结构

这张图描述的是一条数据流：给定分子的身份和连接关系，先构造进化、模板与化学特征，反复更新关系表征，再在这些条件下生成原子坐标，最后估计各候选的误差。它把不同粒度的运算画在同一平面上。读图时应同时问：这个箭头传的是序列、特征还是坐标？这个框内部有几层？这个框在一次预测中被调用几次？

<figure class="architecture-figure"><div class="architecture-scroll" tabindex="0" aria-label="AF3 架构图，可横向滚动"><img src="../figures/af3-server.png" alt="用户提供的 AlphaFold Server 架构图：检索与参考构象进入输入嵌入，模板、MSA、Pairformer 组成主干，single 与 pair 回收，扩散模块迭代坐标，置信度模块评估候选。"></div><figcaption>你提供的 AlphaFold Server 架构图。蓝色虚线表示表征回收，绿色虚线表示坐标采样迭代。<a href="../figures/af3-server.png" target="_blank">打开原图</a>。</figcaption></figure>

下面按图中全部模块阅读，并把抽象箭头落到两份固定源码。官方 AlphaFold 3 固定为 `d620e0a7b89320a23c5a80937e549748982efde3`；OpenFold3 固定为 `914f5877c2bbd93f4edfb35d9dfab51319f2611d`。AlphaFold Server 是托管服务，公开代码的默认值不能证明服务某次任务的实际配置。官方仓库用 JAX/Haiku，主要开放推理；OpenFold3 用 PyTorch/Lightning，能继续追踪训练与反向。两者的特征布局、基础配置和 checkpoint 不可互换。

## 先把图上的六种数字分开

| 你在图或命令中看到的量 | 正确的计数单位 | 一个具体解释 |
|---|---|---|
| `48 blocks` | 一遍 Pairformer 内部的层数 | 48 层通常各有参数；recycling 重复调用整套层 |
| `3 + 24 + 3 blocks` | 一次去噪网络内部的原子编码层、token 层、原子解码层 | 合计 30 个 Transformer blocks，既不是 30 个 sample，也不是 30 个噪声步 |
| recycle / trunk pass | 重算整个主干的次数 | 官方 AF3 基础 `num_recycles=10` 表示首次之后再回收 10 次，合计 11 次 |
| diffusion step | 把一批带噪坐标从当前噪声水平推进到下一水平的一次采样更新 | 200 steps 会重复调用同一个去噪网络约 200 次，不能把每次内部的 24 层叫 24 steps |
| seed 与 sample | 一个随机流的初始化标识；在一份主干条件下生成的候选数 | 5 seeds × 5 samples 给出 25 个候选，但主干通常只为 5 个 seed 分别计算 |
| chunk / padding bucket | 一次运算的切块方式；编译或张量组织时使用的容量 | 它们改变内存、编译与速度；不意味着额外一次模型细化 |

表中的默认值只用于解释计数。OpenFold3 当前基础配置的额外 recycle 数是 3，并非 AF3 的 10。每次实验必须保留最终合并后的配置。相同的 25 个候选也不是相同成本：在每个 seed 走 11 遍主干的例子中，5×5 要走 55 遍，1×25 只走 11 遍；两者给去噪器的主干条件多样性不同。

## 生物信息学与计算机背景各自补哪几步

有生物信息学基础的读者，可以把张量看成带多个索引的表。`s[i,c]` 是位置 i 的第 c 个学到的特征，`z[i,j,c]` 是位置 i 与 j 的关系特征。c 并没有预先指定为“氢键”或“距离”。网络通过训练决定如何使用这些通道。矩阵的两个 token 轴不等于一张已知的真实距离图。

有计算机背景的读者，先区分残基、原子、链和实体。同样的氨基酸序列可以出现两份，属于同一实体却有不同链身份；一个配体的 CCD 定义包含元素、连接和立体化学；一条蛋白通常按残基建 token，小分子通常按原子建 token。token 数与原子数不是同一个维度。误把两个同源链的 MSA 行按任意顺序拼接，输入形状可能完全正确，生物学配对却已改变。

每个模块下面都按同一条线解释：要解决的生物问题 → 输入与输出 → 数学计算 → 两套源码 → 容易误判的行为。初读先沿所有二级标题走完一遍，再查函数正文。只看 `forward` 名字无法确定它是在编码参考构象、处理带噪坐标还是计算置信度。

## 做一个能一直追下去的张量例子

设体系含一条 20 残基的常规蛋白、一个 6 重原子配体和一个镁离子。在按常规残基与非聚合物重原子 token 化的教学设定下，实际 token 数为 N=20+6+1=27。真正的原子数 A 要从输入化学定义和掩码计算，不能用 27×固定原子数代替。若执行时把 token 轴补到 T 个位置，则模型还要携带哪些位置有效的 mask。

- single 表征按 token 储存，概念形状为 `[T,Cs]`；pair 表征为 `[T,T,Cz]`。
- 深度为 M 的 MSA 特征具有 `[M,T,Cm]`，每一行、每个位置都有有效性信息；配体部分不能被解释为蛋白同源序列。
- 坐标必须回到原子层。OpenFold3 常用 `[B,S,A,3]`，官方 AF3 还使用带填充原子槽的布局及映射。二者表达同一物理对象时，内存布局也不相同。
- 只把 token 数翻倍时，pair 表征的元素数约变为四倍；若 M 不变，MSA 表征元素数约翻倍。具体注意力的时间复杂度还要看轴向、局部窗口、内核与切块。

假设仅为教学计算取 T=32、Cz=128、每个元素 2 字节，一份 pair 张量占 `32×32×128×2=262144` 字节，约 0.25 MiB。这只是一个张量。梯度、注意力中间量、优化器状态和其他层都不在这个数字里，不能把它当作显存预算。

## 从这里对照源码

[官方 AF3 源码浏览器](../af3-source/)与[OpenFold3 源码浏览器](../source/)保留固定版本的函数、签名、原文和静态控制流。原代码依各自 Apache-2.0 许可证提供；权重和模型输出另有发布条款。逐句控制流由语法树提取，核心函数另有机制注释。索引覆盖不等于每个函数都做过人工机制解释，也不等于运行过模型测试。

若目标是实际部署，配合[训练与数据实验课](../openfold3-guide/)；若目标是理解最后一轮如何产生梯度，配合[训练与预测调用链](../model-walkthrough/)；若目标是读懂托管页面每段话，配合[Server 逐段伴读](../server-guide/)。



把图上半部分想成一个问题。给定蛋白链和小分子，在还没有预测复合物三维坐标时，模型凭什么判断哪两处值得一起考虑？可以从两处下手。去进化历史中找一起变化的位点，再用已有结构、化学键和局部原子几何检查这些线索能否互相支持。主干把这些信息写进向量。下半张图的去噪网络才据此生成一份份原子坐标。

这份伴读对照 [AlphaFold 3 原论文图 1 与补充方法](https://doi.org/10.1038/s41586-024-07487-w)、[Google DeepMind 的官方 AF3 本地推理代码](https://github.com/google-deepmind/alphafold3/tree/d620e0a7b89320a23c5a80937e549748982efde3) 和 [OpenFold3 的训练与推理代码](https://github.com/aqlaboratory/openfold-3/tree/914f5877c2bbd93f4edfb35d9dfab51319f2611d)。下文分别记作 AF3 和 OF3。行号按这两版源码固定。下文的数字来自代码或手算，未在 GPU 上运行，也不代表托管 Server 的内部日志。

## 01　先辨认四个轴，再读箭头

假设只看一个教学用的小系统。标准蛋白 A 有四个位置，另一条不同的蛋白 B 也有四个位置，配体 L 在清理后有三个非氢原子。这里只借用编号演示数据结构，不需要真实序列。

| 编号从 0 开始 | 图上对象 | 模型如何使用 |
|---|---|---|
| 0、1、2、3 | A 的四个残基 | 每个标准残基占一个 token，背后挂着多个原子 |
| 4、5、6、7 | B 的四个残基 | 和 A 共用 token 轴，链身份独立 |
| 8、9、10 | L 的三个原子 | 每个原子各占一个 token，可以共享同一个组分参考坐标系 |

**token 是主干分配一个向量的单位。** 该例有 11 个 token。下文以 `N` 表示实际位置数，`T` 表示补齐后的 token 轴长，`A` 表示原子轴长，`M` 表示当前所看的比对行数，`K` 表示模板槽位数。图中颜色深浅通常在画特征，方括号里最后一维才是每个位置能存几个数。省略 OF3 的批次前缀 `*`。一个样本的 `[T,T,128]` 可以看作一张 T 行 T 列的表，每个格子放 128 个数。

```text
分子身份 → token 类型 ───────────────────────┐
组分化学 → 参考构象 → 局部原子编码 ×3 ────────┼→ Inputs X
序列 → 遗传检索 → 比对列统计 ─────────────────┘
       ├───────→ 各条同源序列的比对行 ───────────────────┐
       └───────→ 模板检索 → 结构映射 ──────────────┐    │
                                                  ↓    ↓
X、位置与键、上一轮 Z → 本轮初始 Pair ────────→ 模板 ×2 → MSA ×4 ─┐
X 和上一轮 S ────────→ 本轮初始 Single ──────────────────────────┴→ Pairformer ×48
                                                                   ↓
                                                        新的 S、Z 回到下一轮
最后一次主干返回 X、S、Z ────────────────────────────→ 扩散与置信度估计
```

读图时区分“画了几层”和“这一步运行几次”。右边的 `×48` 是一个主干内部的深度。沿回收箭头再走一遍，会重新执行这组层。输入原子编码的 `×3` 位于回收循环外。图上的层数也不能告诉我们一次作业会生成几个候选。

**在代码中找到图的边界。** AF3 的 `Model.__call__` 先造 `target_feat`，再定义 `recycle_body`，循环结束后才调用 `_sample_diffusion`。OF3 在 `OpenFold3.run_trunk` 的第一段调用 `input_embedder`，在最后一行交回三个张量。先跟踪这三个变量，可以暂时跳过设备卸载、混合精度和分块选项。

[AF3 · `Model.__call__` L272–343](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/model.py#L272-L343) · [OF3 · `OpenFold3.run_trunk` L175–235](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/model.py#L175-L235) · [OF3 · `OpenFold3.run_trunk` L308–325](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/model.py#L308-L325)

## 02　Input sequence、Ligand 和 Covalent bonds 分别告诉模型什么

**序列给出顺序，组分字典补充原子身份。** 蛋白、RNA 和 DNA 的输入有各自的字母表。一个字母代表一个位置，链拷贝决定哪些位置属于不同的分子。CCD 是 PDB 的化学组分字典，可按编号找到组分中的原子名与连接信息。SMILES 用字符串描述分子图。AF3 的 `Ligand.__post_init__` 要求这两种表达二选一，SMILES 还需能被 RDKit 解析。同一共价图往往容许多个立体构象，单凭连接关系不能确定最终空间姿势。

**显式共价键连接两个有名字的原子。** AF3 的 `bondedAtomPairs` 使用“链 ID、链内从 1 开始的残基或组分序号、原子名”三元组。两端都检查链和范围，拒绝引用仅用 SMILES 定义的配体。举例说，`A` 的第 2 个残基在本例恰好对应 token 1，`B` 的第 2 个残基却是 token 5。把 2 直接当成两张表里的行号会查错位置。若使用自定义组分，还要核对具体原子名与字典是否一致。

[AF3 · `Ligand.__post_init__` L865–896](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/common/folding_input.py#L865-L896) · [AF3 · `Input.from_json` L1183–1263](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/common/folding_input.py#L1183-L1263) · [AF3 · `Input.from_json` L1265–1311](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/common/folding_input.py#L1265-L1311)

**接收一个字段和用它计算是两步。** AF3 预处理清除水、氢和不合要求的键，并显式开启 `remove_polymer_polymer_bonds`。主干所用的这条键特征路径分别收集聚合物与配体间、配体与配体间的连接，非标准组分的内部键也会补入。聚合物端先映射到代表 token，蛋白通常用 Cα，核酸通常用 C1′。模型将有效端点写入 `[T,T]` 二值表，补齐产生的无效端点归到 `[0,0]` 后被清零，最后将一维键标记投影到 128 维并加到 Pair。这个通道不会完整保存原子名、键级和键长，也不能保证输出严格满足给定的键几何。仅看 JSON 解析成功，无法确认某个聚合物闭环已作为约束进入主干。

[AF3 · `WholePdbPipeline.process_structure` L183–210](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/pipeline/pipeline.py#L183-L210) · [AF3 · `PolymerLigandBondInfo.compute_features` L1151–1199](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/features.py#L1151-L1199) · [AF3 · `RefStructure.compute_features` L1727–1765](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/features.py#L1727-L1765) · [AF3 · `Evoformer._embed_bonds` L128–177](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/evoformer.py#L128-L177)

**OF3 对照。** `Query.covalent_bonds` 的两个端点采用整型 `atom_id`。当前固定版本的 Python 代码中可找到这个字段的声明，未找到推理路径读取该字段的其他语句。另一方面，`create_token_bonds` 确实会把经过筛选的 `AtomArray.bonds` 写入两个方向。两项事实可以同时成立。核查跨项目转换时，应追到最终的 `token_bonds`。同一版 `structure_with_ref_mols_from_query` 还对一条配体链里的多个 CCD 编号和直接 SDF 输入抛出 `NotImplementedError`。

[OF3 · `Atom / Bond` L40–48](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/config/inference_query_format.py#L40-L48) · [OF3 · `Query` L210–217](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/config/inference_query_format.py#L210-L217) · [OF3 · `structure_with_ref_mols_from_query` L642–710](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/data/primitives/structure/query.py#L642-L710) · [OF3 · `create_token_bonds` L116–163](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/data/primitives/featurization/structure.py#L116-L163)

## 03　Tokenization、padding 和 mask 补上图中略去的索引

**先分组，再决定粒度。** AF3 的 `tokenizer` 按链类型、链 ID 和残基号分组。标准蛋白通常以 Cα 为代表，标准核酸通常以 C1′ 为代表，缺失代表原子时有回退分支。非聚合物逐原子分配 token。开启默认的非标准残基展开后，许多修饰也逐原子拆开，蛋白分支对 MSE 有例外。代表原子用于索引，残基的其他原子仍在原子布局中。`standard_token_idxs` 保留展开前的位置，因而一个修饰拆成多个 token 时可以把同一个比对列映射给它们。

OF3 的分组规则还检查标准聚合物残基是否通过非常规键连接到其他化学组分。若被识别为这种修饰，原先按残基分配的 token 会改成按原子分配。对比两套模型的 PAE 或 Pair 表时，应先按链、残基和原子身份建立索引映射。输入里的残基数相同，不能保证输出的第 i 行对应同一对象。

[AF3 · `tokenizer` L206–292](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/features.py#L206-L292) · [AF3 · `MSA.compute_features` L633–665](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/features.py#L633-L665) · [OF3 · `tokenize_atom_array` L142–232](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/data/primitives/structure/tokenization.py#L142-L232)

**四类身份不能互换。** `residue_index` 记录链内位置，`token_index` 区分建模单元，`asym_id` 区分链实例，`entity_id` 区分分子实体。第五个标识 `sym_id` 标出同类实体的不同拷贝。假设把 B 换成 A 的另一个拷贝，二者依然属于不同链，`asym_id` 不同，但可以共享 `entity_id`。相反，一个小分子中的两个原子 token 可以共享链和残基号，只靠 `residue_index` 无法区分。

[AF3 · `_compute_asym_entity_and_sym_id` L127–169](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/features.py#L127-L169) · [AF3 · `TokenFeatures.compute_features` L931–997](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/features.py#L931-L997) · [OF3 · `OpenFold3.forward` L515–559](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/model.py#L515-L559)

**补齐是计算上的选择。** AF3 会按可用长度桶确定 `T`，以便编译后的计算图复用。每个 token 的稠密原子布局预留 24 个槽，另为局部注意力准备按 32 对齐的原子轴。OF3 经常直接传扁平的 `[*,A,3]` 和原子到 token 的映射。若只为手算把 11 个位置补到 16，`token_mask` 是 11 个 1 加 5 个 0，`pair_mask[i,j] = token_mask[i] × token_mask[j]`。256 个格中只有 121 个真实位置对，另 135 个是填充。16 是课堂假设，实际长度桶由运行配置决定。

| 掩码 | 置零要表达的含义 | 不能由它推断的事 |
|---|---|---|
| `token_mask`、`pair_mask` | 计算空间中不存在相应的真实位置 | 两个有效位置是否接触 |
| 原子存在掩码 | 某个稠密槽没有对应的预测原子 | 参考构象是否给出了可靠位置 |
| 参考原子掩码与 `ref_space_uid` | 参考特征是否可用，参考坐标系能否直接比较 | 是否已知两个组分在复合物中的距离 |
| `msa_mask` | 对齐表的该格是否进入相应计算 | 一个合法 gap 是否等于补齐。AF3 先给实际对齐矩形置 1，之后才补零 |
| 模板伪 β 与骨架框架掩码 | 模板能否提供这一对的距离或方向 | 整个模板、整条预测链是否可信 |

掩码只在具体运算中生效。某个无效位置在带偏置的线性层之后出现非零数值，并不自动说明信息泄漏。应检查它会不会作为注意力的键、平均值的分母或最终得分的有效样本参与计算。

[AF3 · `WholePdbPipeline.Config` L139–156](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/pipeline/pipeline.py#L139-L156) · [AF3 · `WholePdbPipeline.process_structure` L265–302](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/pipeline/pipeline.py#L265-L302) · [AF3 · `Evoformer._seq_pair_embedding` L103–126](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/evoformer.py#L103-L126) · [OF3 · `OpenFold3.forward` L586–595](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/model.py#L586-L595)

## 04　Genetic search 从同源序列得到两类进化证据

**要解决的问题。** 同一蛋白家族可以有很多成员。某个位置在家族里几乎从不变化，提示该位置可能受到较强约束。另两个位置经常一起变化，提示其中一处变化的代价可能由另一处补偿。共同祖先、抽样偏差或功能选择也可造成类似统计现象。因此观测到共同变化，只增加一条候选解释。

**检索先于模型前向。** 在官方本地程序里，`process_fold_input` 先按开关执行 `DataPipeline.process`。`predict_structure` 随后为不同 seed 准备模型特征，再把各自的随机键交给网络。缓存一份已有检索结果的输入，意味着同一个比对池可以交给多个 seed。重新选择池中的行和去数据库重新搜索有不同的计算代价。

| 官方自动路径 | 检索对象 | 得到什么 |
|---|---|---|
| 蛋白 unpaired | Jackhmmer 分别查 UniRef90、Small BFD、MGnify | 合并去重得到每条链自己的家族成员，可估计单链位点分布 |
| 蛋白 paired 候选 | Jackhmmer 查 UniProt | 先保留候选与物种标识，后续将不同蛋白链的同源序列放到同一行 |
| RNA | nhmmer 查 NT-RNA、Rfam、RNAcentral | 合并去重的单链比对 |
| DNA、配体 | `DataPipeline.process` 的其他类型分支 | 保留原实体。该分支没有为 DNA 或配体运行上述同源搜索 |

[AF3 · `process_fold_input` L874–899](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/run_alphafold.py#L874-L899) · [AF3 · `predict_structure` L585–612](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/run_alphafold.py#L585-L612) · [AF3 · `_get_protein_msa_and_templates` L80–164](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/data/pipeline.py#L80-L164) · [AF3 · `_get_rna_msa` L169–213](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/data/pipeline.py#L169-L213) · [AF3 · `DataPipeline.__init__` L310–432](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/data/pipeline.py#L310-L432) · [AF3 · `DataPipeline.process` L594–612](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/data/pipeline.py#L594-L612)

**怎样给两条链配行。** 教学例中的 A、B 是不同蛋白序列。假定物种甲有两条 A 命中和一条 B 命中，乙只有 A 命中。在仅含 A、B 的例子里，甲最多贡献一行完整配对，乙无法单独拼成一行完整配对。实际 `create_paired_features` 用物种分组，优先让覆盖更多链的物种入选，再用各链原始行排名的乘积排序，数值上通过对数求和实现。这只是一种确定配对的规则。同一物种存在多个旁系同源物时，排在一起的两条序列不一定在细胞中互作。

AF3 此处按**蛋白序列的不同种类数**作判断。把示例改为 A 的两个拷贝，即使另有 L，`need_msa_pairing` 仍为假。保留查询行、按物种配对、去掉与 paired 重叠的 unpaired 行、裁剪、合并和映射到 token 分属不同步骤。配对器保留首行并不意味着网络后面的随机子采样也一定保留首行。

[AF3 · `MSA.compute_features` L438–447](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/features.py#L438-L447) · [AF3 · `MSA.compute_features` L489–545](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/features.py#L489-L545) · [AF3 · `create_paired_features` L117–196](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/msa_pairing.py#L117-L196) · [AF3 · `MSA.compute_features` L549–646](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/features.py#L549-L646)

**怎样读一行 A3M。** 例如 `AcdG-T`。小写的 `cd` 是相对查询序列插入的两个字符，去掉它们，保留四个对齐列 `AG-T`。按 OF3 的 `parse_a3m` 逐字符累加，四列对应计数为 `[0,2,0,0]`。字段沿用 `deletion_matrix` 的命名。这里的 2 记录 G 前的小写字符数，横杠自身是有效的 gap 类别。模型再把 2 转成两个数，`has_deletion = 1`，`deletion_value = (2/π) arctan(2/3) ≈ 0.374`。后者把极大的计数压缩在有限范围内。

**从同一表提取两种信息。** AF3 在配对和本轮抽样之前，先从各链 unpaired 表计算 `profile` 和 `deletion_mean`。前者回答某一列各字符有多常见，后者是该列的平均插入计数。二者进入固定的 Inputs。逐行的字母和计数则保留给每轮的 MSA 模块。两张比对即使每一列比例完全一致，列之间的同行搭配仍可能不同。只保留 profile 会丢失这部分信息。

[AF3 · `get_profile_features` L35–47](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/data3.py#L35-L47) · [AF3 · `create_msa_feat` L120–137](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/featurization.py#L120-L137) · [OF3 · `parse_a3m` L105–150](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/data/io/sequence/msa.py#L105-L150) · [OF3 · `MsaFeaturizerOF3` L91–113](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/data/pipelines/featurization/msa.py#L91-L113) · [OF3 · `map_msas_to_tokens` L161–213](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/data/primitives/featurization/msa.py#L161-L213)

**自定义输入要读本地分支。** 官方 AF3 本地处理蛋白链时，两个 MSA 字段都省略或为 `null`、模板也未给时执行自动检索。若两个 MSA 都未给但模板为 `[]`，仍搜索序列，跳过模板。两个 MSA 都已给、模板未给时，模板搜索使用提供的 unpaired 比对。两个 MSA 都设成空字符串且模板为 `[]`，则跳过这些搜索，保留查询本身所需的数据。只填写一个 MSA 字段等不完整组合会触发报错。不要把托管网页的表单补全逻辑代入这段 Python。

OF3 把检索编排、文件选择、样本处理和张量化拆开。`MSA_Snakefile` 按数据库选择不同工具。其中也有 HHblits 路径。`InferenceDataset.create_msa_features` 接收指定比对材料，经 `MsaSampleProcessorInference` 转成特征。相同的输入序列不保证两套实现拿到相同的同源行。做模型对照时至少核对数据库快照、最终 A3M、去重、配对及覆盖度。

[AF3 · `DataPipeline.process_protein_chain` L473–561](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/data/pipeline.py#L473-L561) · [OF3 · `run_alignment` L365–385](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/scripts/snakemake_msa/MSA_Snakefile#L365-L385) · [OF3 · `InferenceDataset.create_msa_features` L243–258](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/data/framework/single_datasets/inference.py#L243-L258) · [OF3 · `MsaSampleProcessor.__call__` L530–561](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/data/pipelines/sample_processing/msa.py#L530-L561)

## 05　Template search 把序列命中变成带缺口的坐标证据

**模板搜索先搜什么？** 搜索目标是有已知结构的参考链。官方全自动路径专门取去重后的 UniRef90 比对，转换为 Stockholm 格式，标记参考列，通过 hmmbuild 建立描述各位置偏好的隐马尔可夫模型，再由 hmmsearch 搜索结构库对应的序列。命中后需要读取坐标并把模板位置对应到查询位置。第 04 节给过例外，若用户已完整提供两类 MSA 而省略模板，传到这里的是所给的 unpaired 比对。

[AF3 · `_get_protein_msa_and_templates` L153–164](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/data/pipeline.py#L153-L164) · [AF3 · `_get_protein_templates` L40–76](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/data/pipeline.py#L40-L76) · [AF3 · `run_hmmsearch_with_a3m` L968–993](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/data/templates.py#L968-L993) · [OF3 · `run_template_search` L419–450](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/scripts/snakemake_msa/MSA_Snakefile#L419-L450)

**命中之后还有筛选。** 官方本地默认最大模板日期是 2021-09-30。`Hit.keep` 会排除日期过晚、命中长度不足 10、有效性不合格、对齐比例不超过 0.1 等情况。另有一个容易误读的 0.95。一段命中的长度比大于 0.95 且该段是查询序列的子串，才触发这条重复过滤规则。把它写成“序列一致性超过 95% 一律删除”会误读代码。该检索配置还按序列去重，最多保留 4 个命中。手动提供的模板走另一条输入路径，不能用自动检索的阈值担保不存在时间泄漏。

[AF3 · `max_template_date` L302–310](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/run_alphafold.py#L302-L310) · [AF3 · `TemplateFilterConfig` L462–469](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/data/pipeline.py#L462-L469) · [AF3 · `Hit.keep` L311–368](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/data/templates.py#L311-L368)

**对应关系比序号更重要。** 假设查询 A 的第 0、1、3 列分别映射到模板的第 8、9、12 列。模板原子坐标和存在掩码应写到查询的这三个位置。未映射的第 2 列保留缺失标记，即使坐标数组以零初始化，也不能当作原点上有一颗真实原子。模板第 9 列如果只缺侧链，可以有骨架方向证据而缺少某种侧链距离证据。

AF3 将每链槽位补齐，按查询位置合并，得到类型 `[K,T]`、坐标 `[K,T,24,3]` 和存在掩码 `[K,T,24]`。两条链都填在第 0 个模板槽，不代表它们来自同一复合物。OF3 的推理数据集也按链组织模板，模型可以直接接收 `[K,T,3]` 的伪 β 坐标与 `[K,T,3,3]` 的骨架参考点。后者两个 3 的含义依次是三个原子、每个原子的三个坐标分量。

[AF3 · `get_polymer_features` L879–901](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/data/templates.py#L879-L901) · [AF3 · `Templates.compute_features` L775–859](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/features.py#L775-L859) · [AF3 · `TemplateEmbedding.__call__` L161–179](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/template_modules.py#L161-L179) · [OF3 · `InferenceDataset.create_template_features` L260–295](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/data/framework/single_datasets/inference.py#L260-L295) · [OF3 · `OpenFold3.forward` L570–585](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/model.py#L570-L585)

## 06　Conformer generation 提供局部参考形状

**三个坐标对象要分开。** 模板坐标来自其他已经解析的结构，参考构象坐标提供单个化学组分的几何信息，扩散坐标描述本次预测系统在某个噪声级别的状态。它们都可能有长度为 3 的末轴，含义不同。图里把构象生成画在配体旁边容易令人误以为仅对配体执行。AF3 的 `RefStructure.compute_features` 会遍历 token 原子布局，按链 ID 和组分序号缓存参考构象，标准残基的原子也能获得这些参考特征。

**从分子图得到一个空间样本。** RDKit 的 ETKDGv3 用距离几何和经验扭转角偏好生成三维候选。AF3 从该 seed 的 NumPy 随机状态中抽一个整数交给 RDKit。生成失败时会尝试 CCD 的理想坐标，在日期等条件满足时允许使用另一套模型坐标。依然缺失的数值有告警与填零分支。随后会对局部坐标做随机旋转和平移。重跑时，seed、RDKit 版本、CCD 快照和参考坐标日期规则都值得记录。

[AF3 · `get_reference` L1605–1648](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/features.py#L1605-L1648) · [AF3 · `get_random_conformer` L534–551](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/data/tools/rdkit_utils.py#L534-L551) · [AF3 · `_get_reference_positions_from_ccd_cif` L1504–1540](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/features.py#L1504-L1540) · [AF3 · `random_augmentation` L1489–1501](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/features.py#L1489-L1501)

**为什么要有 `ref_space_uid`？** 教学例中 L 的三个 token 共享同一组分参考系。若其中两个原子在局部坐标中相差 2 Å，旋转和平移整组原子都不会改变这段距离。A 的第一个残基有自己的参考系。用两组原始坐标直接相减得到一个数值，即使恰好是 2 Å，也没有对应的跨分子距离意义。AF3 用链与残基号组成参考系标识。后面的原子注意力只在标识相同时采纳相对位移和距离特征。跨参考系的原子在局部窗口中仍可通过其他特征交换信息。

**可复现性里有两个细节。** 第一，默认 `deterministic_frames=True` 时，AF3 还会以固定随机状态生成用于定义 frames 的参考几何。该分支不会把传给输入编码器的随机参考构象全部固定。第二，OF3 直接按构象实例给 `ref_space_uid` 编号，源码以连接糖链为例解释与按残基编号的差异。其推理特征路径分别向构象生成和坐标增强传入 Python 与 PyTorch 的随机源。单独指定一个库的随机种子不足以控制全部步骤。

[AF3 · `RefStructure.compute_features` L1717–1776](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/features.py#L1717-L1776) · [AF3 · `WholePdbPipeline.process_structure` L356–383](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/pipeline/pipeline.py#L356-L383) · [AF3 · `WholePdbPipeline.process_structure` L408–417](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/pipeline/pipeline.py#L408-L417) · [OF3 · `featurize_reference_conformers_of3` L35–78](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/data/pipelines/featurization/conformer.py#L35-L78) · [OF3 · `featurize_reference_conformers_of3` L131–160](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/data/pipelines/featurization/conformer.py#L131-L160) · [OF3 · `InferenceDataset.create_all_features` L311–348](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/data/framework/single_datasets/inference.py#L311-L348)

## 07　Input embedder ×3 把多个原子读成一个 token

先看函数实参。AF3 的 `create_target_feat_embedding` 在输入阶段调用 `atom_cross_att_encoder` 时，`token_atoms_act`、`trunk_single_cond` 和 `trunk_pair_cond` 全是 `None`。此时尚无带噪结构，也没有上一轮主干条件。扩散模块同样使用原子注意力，却会传入不同条件。读到同名函数，要结合调用者判断正在处理哪一批信息。

**第一步，给原子建立向量。** 参考位置、存在标记、元素编号、电荷与原子名分别线性投影后相加。元素编号用 128 类独热编码，原子名最多四个字符，每个字符 64 类，电荷先做 `asinh` 压缩。独热编码指仅在所属类别的位置写 1，其余写 0。原子名和元素都重要，例如同为碳元素的两个原子，其在组分里的作用可能不同。相加后每原子 128 维，再施加参考掩码。

[AF3 · `create_target_feat_embedding` L152–180](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/model.py#L152-L180) · [AF3 · `Evoformer.Config` L46–74](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/evoformer.py#L46-L74) · [AF3 · `RefStructure` L1654–1684](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/features.py#L1654-L1684) · [AF3 · `_per_atom_conditioning` L43–72](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/atom_cross_attention.py#L43-L72)

**第二步，建立局部原子窗口。** 若每个原子都与整份结构的每个原子计算注意力，打分表有 `A²` 个位置。AF3 沿展平后的原子顺序，每组取 32 个查询位置，从附近选 128 个键位置，边界处平移窗口。这里的“附近”由数组顺序决定。此时没有预测出的复合物坐标，不能按最终的三维距离选邻居。若补齐后有 320 个原子槽，便有 10 组，每个头每层计算 `10 × 32 × 128 = 40,960` 个打分位置，全局形式为 `320² = 102,400` 个。实际耗时还取决于访存、掩码和实现。

**第三步，用局部关系调整注意力。** 设 `G` 为窗口组数。查询与键的原子向量分别投影后相加，产生 `[G,32,128,16]` 的原子对表示。若参考系相同，再加入位移向量与 `1/(1+距离²)` 的投影，并将参考系是否相同这一标记单独编码。距离为 2 时该标量是 0.2。这个值最终会与其他信息共同影响注意力，不能当作接触概率。原子对通道是 16 维，和稍后 token 对的 128 维各有自己的含义。

[AF3 · `AtomCrossAtt.compute_features` L1919–1972](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/features.py#L1919-L1972) · [AF3 · `atom_cross_att_encoder` L193–217](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/atom_cross_attention.py#L193-L217) · [AF3 · `atom_cross_att_encoder` L263–322](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/atom_cross_attention.py#L263-L322)

**第四步，按层更新并聚合。** 每个头把当前查询与一组键逐一比较，加入成对偏置和掩码，沿键轴做 softmax，让有效键的权重加起来为 1。再用这些权重混合值向量，经门控后加回查询。每层还包含位置内的非线性变换。AF3 把三层各四个头所需的偏置一次投影出来，再逐层使用。投影后的原子特征经 ReLU 后按 token 内有效原子取平均，得到 `[T,384]`。若某一通道的有效原子值为 1、3、5，另外 21 个槽为空，得到的是 3，不能除以 24。单原子 token 的这一步保留该原子的特征。

OF3 的 `AtomAttentionEncoder.forward` 也把原子表示聚合到 token。训练或普通路径可按 `atom_to_token_index` 分组，满足设备等条件的无梯度推理可走分段归约。两种实现应保持同一层级的语义。

[AF3 · `cross_attention` L266–336](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/diffusion_transformer.py#L266-L336) · [AF3 · `CrossAttTransformer.__call__` L368–411](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/diffusion_transformer.py#L368-L411) · [AF3 · `atom_cross_att_encoder` L325–353](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/atom_cross_attention.py#L325-L353) · [OF3 · `AtomAttentionEncoder.forward` L570–639](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/model/layers/sequence_local_atom_attention.py#L570-L639)

## 08　Inputs、Single、Pair 是三份不同的张量

**Inputs X 保存原始条件。** 一份 token 的原子摘要、类型、比对列分布和平均插入计数按通道拼接。代码里的 `cat` 或 `concatenate` 会把宽度相加。线性投影则把已有的数字重新加权组合，输出指定宽度。一个很适合练习源码核对的差异是，AF3 和 OF3 的 X 连宽度都不完全相同。

| 张量 | AF3 固定版本 | OF3 固定版本 |
|---|---|---|
| X 的拼接次序 | `aatype 31 + profile 31 + deletion_mean 1 + atom 384 = 447` | `atom 384 + restype 32 + profile 32 + deletion_mean 1 = 449` |
| Single S | `[T,384]`，代码为 `single` | `[*,T,384]`，代码为 `s` |
| Pair Z | `[T,T,128]`，代码为 `pair` | `[*,T,T,128]`，代码为 `z` |
| 每个 MSA 格子的原始通道 | `(31+1) + 2 = 34` | `32 + 2 = 34` |

AF3 这里的未知核酸类别合并处理，OF3 的字母表单列 RNA 的 N 和 DNA 的 DN。类型和 profile 各多一维，这就是 447 和 449 相差 2 的原因。AF3 在逐行 MSA 独热编码中又额外加了一个通道。因此即使两边 MSA 都是 34 维，也不能据此推定索引次序相同。涉及权重或张量迁移，需按类别逐项映射。

[AF3 · `POLYMER_TYPES_NUM_WITH_UNKNOWN_AND_GAP` L381–416](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/constants/residue_names.py#L381-L416) · [AF3 · `create_target_feat` L145–174](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/featurization.py#L145-L174) · [AF3 · `get_profile_features` L35–47](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/data3.py#L35-L47) · [AF3 · `create_target_feat_embedding` L162–178](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/model.py#L162-L178) · [OF3 · `STANDARD_RESIDUES_WITH_GAP_1` L93–126](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/data/resources/residues.py#L93-L126) · [OF3 · `c_s_input` L28–43](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/config/model_config.py#L28-L43) · [OF3 · `InputEmbedderAllAtom.forward` L131–176](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/model/feature_embedders/input_embedders.py#L131-L176)

**Single S 是每个位置的当前解释。** 输入层把 X 投影到 384 维。下一轮还会读上一轮的 S，经 LayerNorm 和线性变换后与基础值相加。LayerNorm 在单个位置的通道之间调整尺度，避免把不同轮数的向量幅度直接累加。X 保持原样供后续使用，S 则随推理过程改变。

**Pair Z 为每对位置保留方向。** 把 `X[i]` 与 `X[j]` 分别投影到 128 维。左侧张量形状 `[T,1,128]`，右侧 `[1,T,128]`。广播相加让一个左向量与所有右向量组合，得到 `[T,T,128]`。两套投影的参数独立。假设把一个通道简化成 `2X[i]+3X[j]`，取 `X[i]=1`、`X[j]=4`，则 `Z[i,j]=14`，`Z[j,i]=11`。成对特征可以有方向，即使最终欧氏距离必须对称。每格的 128 个数也不是 128 个以 Å 为单位的距离。

**相对位置也要区分层级。** AF3 把同链残基的索引差截断到 −32 至 32，共 65 种，再增加一个跨链类别。只有同链同残基内才比较 token 序号差，同样占 66 类。另加 1 维同实体标记，最后对同实体的拷贝序号差使用 −2 至 2 五类与一个不同实体类别。合计 `66 + 66 + 1 + 6 = 139` 个数，投影至 128 维加入 Z。这样，A 的位置 1 与 B 的位置 1 不会因为编号碰巧相同就被视为同一残基。OF3 另支持按 `cyclic_mask` 改写同链残基偏移量，改变相对索引本身不保证几何闭环。

[AF3 · `Evoformer._seq_pair_embedding` L103–126](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/evoformer.py#L103-L126) · [AF3 · `create_relative_encoding` L177–257](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/featurization.py#L177-L257) · [OF3 · `relpos_complex` L158–209](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/utils/relpos.py#L158-L209) · [AF3 · `Evoformer.__call__` L270–317](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/evoformer.py#L270-L317)

## 09　Template module ×2 把已知形状写进 Pair

上游模板搜索回答“哪里有可借鉴的结构”，本模块回答“这些参考点怎样改变当前这对位置的判断”。它会重新读取本轮的 Z。因此，即使模板文件一字未改，不同轮次产生的模板更新也可能不同。

1. **距离。** 蛋白通常用 Cβ 代表侧链位置，甘氨酸用 Cα。逐对计算伪 β 距离，把连续值编码到 39 个区间。该实现的下界从 3.25 Å 到 50.75 Å，间距 1.25 Å，最后一格的上界另行处理。6.0 Å 落入 5.75 至 7.00 Å 的一格。源码用平方距离严格比较，边界值不能想当然地按四舍五入分配。
2. **方向。** 取第 i 个位置的骨架原子建立局部坐标轴，把第 j 个位置的参考点变换到 i 的局部坐标后取单位方向。两个候选都离 i 六埃，一个在其左、一个在其右，距离特征相同，方向特征能够区分。骨架点缺失时，方向部分也要失效。
3. **有效范围。** 距离掩码依赖两端的伪 β 是否存在，方向掩码依赖两个骨架框架能否建立。两者都要求同链。跨链位置对仍然是全局 Pair 表的合法位置，不能用来自两份单链模板的坐标直接为它们填入跨链实测距离。
4. **融合。** 距离分箱、掩码、两端残基类型、三维方向与归一化后的查询 Z 分别投影并相加。每个模板形成 `[T,T,64]`，通过两个只更新 Pair 的块，再做层归一化。AF3 逐模板累加，用模板轴长度加极小量作分母，经 ReLU 和线性层变回 `[T,T,128]`，再加回当前 Z。

[AF3 · `dgram_from_positions` L36–73](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/template_modules.py#L36-L73) · [AF3 · `TemplateEmbedding.Config` L118–127](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/template_modules.py#L118-L127) · [AF3 · `SingleTemplateEmbedding.__call__` L265–332](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/template_modules.py#L265-L332) · [AF3 · `SingleTemplateEmbedding.__call__` L334–360](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/template_modules.py#L334-L360) · [AF3 · `TemplateEmbedding.__call__` L181–213](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/template_modules.py#L181-L213) · [AF3 · `Evoformer._embed_template_pair` L180–206](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/evoformer.py#L180-L206)

**两层与四个槽位是不同的计数。** 两层说的是每条模板经过的网络深度，四个槽位说的是可存放多少条模板。分母所用的是张量的模板轴长度，不能从它反推每个位置恰好存在四条有效结构证据。OF3 在 `TemplatePairEmbedderAllAtom` 中现场计算距离分箱和方向，`TemplateEmbedderAllAtom.forward` 也沿模板轴求和取平均。另一个读源码的细节是，AF3 这里虽然把子随机键传给每份模板，`SingleTemplateEmbedding` 的这一版正文没有据此随机替换模板。不能只凭 `split(key)` 就推定模板被重新检索或抽样。

[OF3 · `TemplatePairEmbedderAllAtom._embed_feats` L138–207](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/model/feature_embedders/template_embedders.py#L138-L207) · [OF3 · `TemplatePairEmbedderAllAtom.forward` L211–227](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/model/feature_embedders/template_embedders.py#L211-L227) · [OF3 · `TemplateEmbedderAllAtom.forward` L678–712](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/model/latent/template_module.py#L678-L712) · [OF3 · `template_pair_stack` L222–242](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/config/model_config.py#L222-L242)

## 10　MSA module ×4 从同行搭配得到位置关系

**先选本轮看哪几行。** 上游的最大比对槽位数为 16,384，AF3 主干每轮取 1,024 行。`shuffle_msa` 给至少有一个有效位置的行相同的基础分，整行填充则得到极低分。随后每行加一份 Gumbel 随机扰动，按分数排序，截前 1,024。排序得到的是行号的一个排列，同一次选择不会重复抽到同一行号。实际对齐表中不同的行仍可能包含相同字符。阅读时应以排序代码为准，函数文档首句的 “with replacement” 和后续实现并不一致。

若有 2,048 条有效行，单条行进入本轮的概率约为 1/2。假定两轮独立抽样，期望有 512 条重叠，合起来期望见到 1,536 条。若仅有 80 条有效行，这些行通常都会进入网络，其余槽位由 padding 补齐。此时另一轮的变化可能主要是行顺序，不能据此说另一轮一定获得了新的进化信息。`index_msa_rows` 只同步重排字母、掩码和插入计数，保留已有的列统计量。

[AF3 · `gumbel_argsort_sample_idx` L90–117](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/featurization.py#L90-L117) · [AF3 · `shuffle_msa` L260–277](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/featurization.py#L260-L277) · [AF3 · `MSA.index_msa_rows` L675–685](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/features.py#L675-L685) · [AF3 · `Evoformer._embed_process_msa` L209–250](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/evoformer.py#L209-L250)

**把比对表变成向量。** 对每行 m 的每个位置 i，把 34 维特征投影到 64 维，再加上 `X[i]` 的另一份线性投影，后者在所有行间广播。结果记为 `H[m,i,:]`。形状是 `[M,T,64]`。H 多出同源序列轴，而 Z 多出第二个 token 轴。四个块需要来回传递这两种信息。

**从 H 到 Z，外积均值 OPM。** 把同一行 i、j 两个位置的表示分别投影成 32 维向量 a 和 b。外积 `a⊗b` 是一张 32×32 的表，第 u 行第 v 列等于 `a[u] × b[v]`。对所有行中同一格的乘积累加，以同时有效的行数归一化，就能捕捉两列之间的同行搭配。实现将外积与输出权重合并到一次 `einsum`，输出投影为 128 维，带偏置，分母加 `0.001` 防止除零。无需永久保存 `[M,T,T,32,32]` 的大张量。

| 四行的简化二值特征 | 第 i 列 | 第 j 列 | 两列各自均值 | 同行乘积的均值 |
|---|---|---|---|---|
| 表甲 | 1，1，0，0 | 1，1，0，0 | 0.5 与 0.5 | 0.5 |
| 表乙 | 1，1，0，0 | 0，0，1，1 | 0.5 与 0.5 | 0 |

两张表的 profile 一样，但外积中至少一个通道不同。这就是保留整张 MSA 的理由。这个小例子省略了投影、偏置和稳定项。真实 OPM 用的是学习得到的特征，没有显式减去各列均值，不能把它直接叫作协方差，也不能把一个通道读成接触概率。

[AF3 · `OuterProductMean.__call__` L343–377](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/modules.py#L343-L377) · [AF3 · `OuterProductMean.__call__` L384–419](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/modules.py#L384-L419)

**从 Z 回到 H，按 Pair 加权平均。** AF3 把更新后的 Z 投影为 8 个头的分数 `[8,T,T]`，对没有任何有效行的键列施加掩码，沿键位置做 softmax。每一行使用同一套位置权重，从该行自己的值向量里取加权平均，再由门控制更新量。这里的权重由 Z 提供，不需要为每条同源序列另建一套查询与键。随后的 MSA transition 在单格内更新通道，Pair 分支还会做下一节解释的三角更新。经过四个块，主干取出更新后的 Z，H 的整行状态不会直接传入下一轮 recycle。

**OF3 如何做同一件事。** 固定版基础配置开启 `subsample_all_msa`，上下限都是 1,024。有效行足够时采用 `torch.randperm`，不足时保留有效行，再从已有无效行中补取，输入本身不够长时可能少于 1,024。可选的 `subsample_main_msa` 走另一条路径，先分开 paired 和 main，再对 main 分链处理。基础配置采用 `opm_first=True`。最后一个块已经把 H 的信息写入 Z，后面不再读取 H，因而 OF3 直接跳过该块剩下的 MSA 更新，仍然执行 Pair 更新。这是读两个仓库时能看见的计算差异。

[AF3 · `MSAAttention.__call__` L96–137](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/modules.py#L96-L137) · [AF3 · `EvoformerIteration.__call__` L572–633](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/modules.py#L572-L633) · [OF3 · `msa_module` L257–282](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/config/model_config.py#L257-L282) · [OF3 · `MSAModuleEmbedder._subsample_all_msa` L390–421](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/model/feature_embedders/input_embedders.py#L390-L421) · [OF3 · `MSAModuleEmbedder.forward` L516–578](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/model/feature_embedders/input_embedders.py#L516-L578) · [OF3 · `MSAModuleBlock.__init__` L126–133](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/model/latent/msa_module.py#L126-L133) · [OF3 · `MSAModuleBlock.forward` L180–202](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/model/latent/msa_module.py#L180-L202) · [OF3 · `MSAModuleStack.__init__` L375–405](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/model/latent/msa_module.py#L375-L405)

## 11　Pairformer ×48 怎样把三点关系写进两点表

到这一步，H 已退出，继续更新的是 Z 和 S。想象手里有两条线索，i 与 k 可能相邻，j 与 k 也可能相邻。它们能缩小 i 与 j 的可能关系范围，却不能唯一确定 i 与 j 的距离。要利用这类间接线索，可以逐个考虑所有第三点 k，再把结果写回 `Z[i,j]`。这就是三角更新的出发点。

**一层的前五个子步骤都更新 Pair。** 表中的 A、B 表示对当前 Pair 做不同线性投影与门控的结果，c 为通道，k 为第三个 token。中间结果通过残差相加写回原表，因此后一个子步骤看到的是前一步更新后的特征。

| 顺序 | 对 `Z[i,j]` 做什么 | 读公式时固定谁 |
|---|---|---|
| 1. Outgoing 三角乘法 | `Σₖ A[i,k,c] × B[j,k,c]`，看两条边指向同一 k 时的组合 | i 和 j 不变，沿 k 求和 |
| 2. Incoming 三角乘法 | `Σₖ A[k,j,c] × B[k,i,c]`，看从同一 k 出发的两条边 | 方向反转，和上式拥有各自参数 |
| 3. 起点三角注意力 | 以 `Z[i,j]` 查询同行的 `Z[i,k]`，第三边的信息参与打分 | 共享起点 i，沿 k 归一化 |
| 4. 终点三角注意力 | 交换两条 token 轴做相应的注意力，再换回来 | 共享终点 j |
| 5. Pair transition | 单格内对通道做归一化、门控非线性与投影 | 固定 i 和 j，改变单格内容 |

**手算乘法和注意力的区别。** 假设在一个通道中，两个 k 对应的投影值为 `A=[2,1]`、`B=[3,4]`。乘法的中间和是 `2×3 + 1×4 = 10`，还要经过归一化、投影与输出门。若改为注意力，两个打分取 `[0,ln 3]`，softmax 后是 `[0.25,0.75]`，混合值 `[2,6]` 得到 5。若第二个 k 不存在，注意力会把有效权重重新分给第一个 k。三角乘法负责组合两个位置对提供的特征，注意力则让不同第三点竞争更新权重。两者都没有硬性执行三角不等式。

[AF3 · `TriangleMultiplication.__call__` L254–340](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/modules.py#L254-L340) · [AF3 · `GridSelfAttention` L160–251](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/modules.py#L160-L251) · [AF3 · `TransitionBlock.__call__` L50–93](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/modules.py#L50-L93) · [AF3 · `PairFormerIteration.__call__` L475–511](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/modules.py#L475-L511)

**第六步，让 Z 影响 S。** 更新后的 `Z[i,j]` 被归一化并投影成 16 个注意力头各自的偏置 `b[h,i,j]`。对单个头，打分可简写为 `dot(q[i],k[j])/√24 + b[h,i,j] + mask_bias[j]`。其中 `24 = 384/16` 是每头的特征宽度，和原子布局预留的 24 个槽位无关。沿 j 做 softmax，再对 `v[j]` 求加权和。即使两个位置的内容打分相近，成对关系也能让其中一个更受关注。

**第七步，更新 Single 的通道。** 位置内的 transition 将 S 更新一次。默认的门控前馈层把归一化后的输入投影成两路，执行 `swish(a) × b` 后投回原宽度。残差连接使一个块前后的张量形状相同。在这个版本的 Pairformer 块里，先更新 Z，再用 Z 引导 S。没有把 S 直接外积写回 Z 的对称步骤。早先看过的外积均值，读取的是 MSA。三者容易因为图中箭头紧挨而混淆。

[AF3 · `PairFormerIteration.__call__` L513–537](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/modules.py#L513-L537) · [AF3 · `self_attention` L123–185](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/diffusion_transformer.py#L123-L185) · [AF3 · `Evoformer.__call__` L319–355](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/evoformer.py#L319-L355) · [OF3 · `PairBlock.forward` L448–485](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/model/latent/base_blocks.py#L448-L485) · [OF3 · `PairFormerBlock.forward` L177–214](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/model/latent/pairformer.py#L177-L214) · [OF3 · `pairformer` L293–305](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/config/model_config.py#L293-L305)

**为什么这一块会占用很多显存？** 对 `T=1024`，单份 Pair 即有 `1024² × 128` 个数。每个数用 2 字节存储时约 256 MiB，若用 FP32 则是 512 MiB。长度加倍，Pair 存储变为四倍。三角操作若遍历 i、j、k，理想化算术规模变为八倍。分块可以降低同时驻留的中间张量大小，不能将网络的 48 层改写成更少层。AF3 的 `GridSelfAttention` 有子批处理路径，OF3 把 chunk、cuEquivariance 或 Triton 等设置传给 Pair 操作。配置入口存在也不能证明本次调用确实启用了某个内核。

## 12　沿 Recycling 箭头回去，哪些内容真正重算

一轮主干可以按以下伪代码阅读。`P` 表示学习到的投影，不同位置的 P 通常使用不同权重。`LN` 表示 LayerNorm。`+=` 表示当前表示加上本模块给出的改变量。为便于同时阅读两套实现，式子把不变的基础项写到循环前，AF3 源码在循环体内构造部分投影，OF3 则预先构造 `s_init`、`z_init`。

```text
X = 输入编码(参考原子, token 类型, profile, deletion_mean)
S_base = P_s(X)
Z_base = P_left(X)[:,None] + P_right(X)[None,:] + 位置项 + 键项
S_prev = 0
Z_prev = 0
重复 R+1 次
    Z = Z_base + P_z(LN(Z_prev))
    Z += 模板模块(本轮 Z, 已映射的模板)
    H = 从固定候选池选择本轮 MSA 行，并与 X 融合
    Z = 四个 MSA 块(H, Z) 的 Pair 输出
    S = S_base + P_prev_s(LN(S_prev))
    S_prev, Z_prev = 四十八个 Pairformer 块(S, Z)
返回 X, S_prev, Z_prev
```

AF3 的 `Model.__call__` 在每次循环分出随机子键，把上一轮 S、Z 回写为 FP32 以供后续使用。`hk.running_init()` 是参数初始化分支。正常模型执行走 `num_recycles+1`，本地默认 10 次额外回收就是 11 次主干前向。若一份输入和一个 seed 得到 5 个候选，输入原子编码执行一次，Pairformer 块在主干中逻辑上共执行 `11 × 48 = 528` 次，各候选共享最后一份主干条件。528 是层的使用次数。网络参数没有因此扩成 528 套。这个计数没有包括模板分支、MSA 分支或置信度头内部的 Pair 运算。

[AF3 · `num_recycles / num_diffusion_samples` L381–391](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/run_alphafold.py#L381-L391) · [AF3 · `Model.__call__` L283–325](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/model.py#L283-L325) · [AF3 · `Evoformer.__call__` L270–317](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/evoformer.py#L270-L317) · [AF3 · `featurise_input` L90–121](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/data/featurisation.py#L90-L121)

**OF3 的循环条件值得逐字读。** `OpenFold3.forward` 在训练模式从 0 到 `shared.num_recycles` 含两端随机取整数，评估模式用配置值本身，两者都加 1 转成前向次数。固定版本的基础配置写 3，若运行配置未覆盖，就对应训练 1 至 4 次前向、评估 4 次前向。对比论文或其他模型须记录最终生效的配置，不能把官方 AF3 的 10 填入所有实现。

**最后一轮有梯度，前几轮仍然有用。** OF3 把 `input_embedder` 放在循环外，循环内的梯度开关要求外层允许梯度、当前为最后一次、并且没有开启只训置信度头。前几次的 S、Z 决定了最后一次看到的输入。最后一次的损失会训练共享的更新函数，也可以沿本轮直接使用的 `s_init`、`z_init`、`s_input` 返回输入嵌入器。它不会沿历史状态逐轮重新分配责任。当训练随机抽到一次前向，模型学习怎样从零状态开始。当抽到四次，它学习怎样接收已有三轮更新的状态。共享参数让这两种经验作用于同一个更新函数。这解释了为什么截断训练可以学会反复使用，同时也说明它不能保证增加回收次数后指标单调上升。

[OF3 · `shared.num_recycles` L170–182](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/config/model_config.py#L170-L182) · [OF3 · `OpenFold3.forward` L654–668](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/model.py#L654-L668) · [OF3 · `OpenFold3.run_trunk` L208–246](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/model.py#L208-L246) · [OF3 · `OpenFold3.run_trunk` L288–325](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/model.py#L288-L325)

**与 Looped Transformer 的共同点是跨轮重复使用更新模块。** 堆叠的 48 层各有自己的参数。跨主干轮次复用的是这整组参数。共享权重和反向传播展开深度是两个独立选择。Looped Transformer 可以把末端损失沿所有循环反传、只沿最后若干步反传，或增加中间监督。仅凭一张回环图不能推出训练策略。这里的训练结论直接来自 OF3 的梯度开关，官方 AF3 本地推理代码不能替代训练代码作为证据。

### 读完后，用三个问题检查自己

1. **把同一 MSA 的行整体重新排序，再保留全部有效行，究竟增加了什么信息？** 原有列统计量和同行搭配没变。若运算对行置换等变、最后又按行归约，理想算术下上下文可不变。实际差异还可能来自截断、随机层、浮点归约顺序和其他随机源。
2. **A 链和 B 链各自的模板都很完整，为什么仍然可能预测错界面？** 两个单链模板缺少共同的参考系。同链几何掩码不会为跨链位置直接填入实验距离。界面要靠其他证据和模型先验推断。
3. **主干已经迭代了 11 次，能否从中取出 11 个配体结合姿势？** 这条回收路径传递的是 S 和 Z。要得到 11 份坐标，需要额外执行并记录相应的坐标生成过程。把主干次数、去噪步数和候选数拆开记录，才知道实际比较了什么。

下一步读图时只需带走三个形状。`X[T,C_in]` 给出固定输入，`S[T,384]` 给出每个位置的上下文，`Z[T,T,128]` 给出有方向的位置关系。扩散模块还需要原子布局、参考特征、噪声水平和当前坐标。它与输入阶段的原子编码器都能使用三个局部注意力块，负责回答的问题不同。

## 13　扩散如何把一份主干表征变成五套坐标

假设第一个候选的两条链都折得很好，第二个候选也一样，两者却在两条链如何靠近上有明显分歧。它们可以出自同一个 seed。主干只给出一份关于整个系统的表征，采样器可以从不同噪声出发，给出多种符合这些条件的坐标。置信度头需要看过每套坐标，才有机会辨别它们。

为免与样本数混淆，下面把上文的 Single 和 Pair 表征写成小写 s、z。沿用 N 表示实际 token 数，T 表示补齐后的 token 长度，A 表示展平的原子轴。另用 S 表示一个 seed 的采样条数，D 表示每条轨迹的更新步数，r 表示额外的主干回收次数。行号对应 [官方 AF3 本地实现](https://github.com/google-deepmind/alphafold3/tree/d620e0a7b89320a23c5a80937e549748982efde3) 与 [OF3 训练及推理实现](https://github.com/aqlaboratory/openfold-3/tree/914f5877c2bbd93f4edfb35d9dfab51319f2611d)。这些默认值只适用于下文明确标出的代码版本。托管 Server 后端可能使用其他配置。以下数值均由源码或手算得到，没有运行模型。

### 先在图上圈出各个循环

```text
一个模型 seed
   └─ 生成输入 → 主干执行 r+1 遍 → s、z、原始输入特征
                                 │       └─ 从 z 预测距离分布及接触概率
                                 ↓
                           S 份独立初始噪声
                                 ↓
             ┌───── 每条轨迹沿 D 个噪声区间更新 ──────┐
             │ 当前坐标 → 刚体增强和增噪 → 一次去噪器 │
             │   ┌────────────────────────────────┐  │
             │   │ 原子编码 3 层 → token 变换 24 层 │  │
             │   │        └─ 局部特征 ─┐    ↓       │  │
             │   │                    原子解码 3 层   │  │
             │   └────────────────────────────────┘  │
             │ 干净坐标估计 → 数值更新 → 下一组坐标  │
             └────────────────────────────────────────┘
                                 ↓
                       S 份最终全原子坐标
                                 ↓
              每份坐标与 s、z 一起进入 4 层置信度头
```

**把数字乘对。** AF3 本地默认 r=10、S=5、D=200。一次正常推理先过 11 遍主干，随后 5 条轨迹共享主干输出。每条走 200 步，所以按单样本计有 1,000 次去噪，其中执行 24,000 个 token Transformer 块。每条轨迹走完后才过 4 个置信度 PairFormer 块，共 20 个。若作业配置 5 个不同 seed，候选数变成 25，主干执行 55 遍。所有计数均假设作业成功完成且没有重试。

**为什么性能分析器上的调用次数不一样？** `hk.vmap` 把 S 条轨迹组合成批，`hk.scan` 依次走 D 个区间。代码中的 `unroll=4` 调整编译器展开循环的方式。分块计算还可以把某一层拆成多次内核调用。想估算耗时，需分别测主干、批量去噪、置信度与写盘，不能用 24,000 乘上一次 GPU 内核时间。

[OF3 · `shared.diffusion` L172–188](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/config/model_config.py#L172-L188) · [AF3 · `num_recycles / num_diffusion_samples` L381–390](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/run_alphafold.py#L381-L390) · [AF3 · `make_model_config` L441–458](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/run_alphafold.py#L441-L458) · [OF3 · `OpenFold3.forward` L652–689](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/model.py#L652-L689) · [AF3 · `predict_structure` L608–642](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/run_alphafold.py#L608-L642) · [AF3 · `Model.__call__` L289–349](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/model.py#L289-L349) · [AF3 · `DiffusionHead.Config` L113–130](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/diffusion_head.py#L113-L130) · [AF3 · `sample` L359–381](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/diffusion_head.py#L359-L381)

### 从同一个 seed 再生成一份，能增加哪种信息

AF3 在每遍主干内部把主干的随机键分成两份，取一份交给当前遍。末遍后，扩散分支通过 `hk.next_rng_key()` 获取采样的起始键。采样器再为初始坐标和不同轨迹分配随机数，每步各自抽刚体增强和噪声。增加 S 主要探索同一份条件下的坐标不确定性。换 seed 会重走特征处理和主干，MSA 选择、参考构象和坐标噪声都有可能变化。MSA 池很浅时，换 seed 可能只换了比对行的顺序。

同样做 25 份候选，1 个 seed 各取 25 份只过 11 遍主干。5 个 seed 各取 5 份要过 55 遍。前者更集中地测同一主干下的构象分散程度，后者还能看不同主干结果之间的分歧。做比较时可分别报告每个 seed 内候选的差异，以及各 seed 代表结构之间的差异。多份共享主干的结构不能按同等数量的独立实验计数。

[AF3 · `Model._sample_diffusion` L250–270](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/model.py#L250-L270) · [AF3 · `Model.__call__` L289–300](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/model.py#L289-L300) · [AF3 · `sample` L333–376](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/diffusion_head.py#L333-L376)

在工作台对照函数　[AF3 · `Model.__call__`](../af3-source/?symbol=src/alphafold3/model/model.py:Model.__call__) · [OF3 · OpenFold3.forward](../source/?symbol=openfold3/projects/of3_all_atom/model.py:OpenFold3.forward)

## 14　一步去噪如何读取主干条件和噪声水平

### 两张条件表各自解决什么问题

`s[i]` 是第 i 个 token 从主干拿到的 384 个数，`z[i,j]` 是第 i 与第 j 个 token 之间的 128 个数。采样时主干已经算完。当前轨迹的位置和噪声水平不断变化，去噪器要决定这一步应相信当前坐标多少。

| 表 | 如何得到 | 在哪里使用 |
|---|---|---|
| 成对条件 P，形状 `[T,T,128]` | 把 z 和相对编码拼接。残基间隔 66 维，同残基内 token 间隔 66 维，实体相同标志 1 维，拷贝间隔 6 维。共 128+139=267 维，经 LayerNorm 和投影回 128 维，再做两次带残差的过渡变换 | 局部原子对与全局 token 对的注意力偏置。公式中没有当前噪声和当前坐标 |
| 单体条件 C，形状 `[T,384]` | 把 s 与固定输入 `target_feat` 拼接，归一化后投影为 384 维，加噪声嵌入投影，再做两次带残差的过渡变换 | 注入 token 状态，并调制各层归一化与输出门 |

AF3 的固定输入宽度是 447，因此与 s 拼接后宽度为 831，OF3 对应为 449+384=833。用 t 表示实际交给去噪器的噪声标准差，d 表示数据尺度 `SIGMA_DATA=16 Å`。噪声嵌入先算 `u=log(t/d)/4`，再对 256 对固定频率和相位计算 `cos(2π(w·u+b))`。t=d 时 u=0，余弦仍依赖相位 b。这里的 16 负责缩放。把 16 解读为打开或关闭额外 token 循环的阈值，在这两个版本的去噪器中找不到相应分支。

**读条件开关要追到调用位置。** 官方 AF3 推理把 `use_conditioning` 固定为真。尽管配置出现 `prob=0.8`，本地预测不会因此随机丢弃 20% 的条件。即使手动把开关关掉，`_conditioning` 中的 s 和 z 会乘零，原始目标特征、相对位置仍保留，原子编码器还单独读原始 s。OF3 的对应调用也保留这条 s 路径。要判断哪些信息消失，需沿每条传参路径检查。

[AF3 · `SIGMA_DATA` L39–39](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/diffusion_head.py#L39-L39) · [AF3 · `DiffusionHead._conditioning` L143–209](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/diffusion_head.py#L143-L209) · [AF3 · `create_relative_encoding` L177–257](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/featurization.py#L177-L257) · [AF3 · `noise_embeddings` L144–150](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/noise_level_embeddings.py#L144-L150) · [AF3 · `DiffusionHead.__call__` L221–246](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/diffusion_head.py#L221-L246) · [OF3 · `DiffusionConditioning` L197–229](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/model/layers/diffusion_conditioning.py#L197-L229) · [OF3 · `DiffusionModule.forward` L276–302](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/model/structure/diffusion_module.py#L276-L302)

### 为什么推理时可以缓存一部分条件

在同一主干输出和同一特征布局下，P 对各采样步相同，C 随 t 更新。OF3 的 `prepare_cache` 可先保存成对条件或投影得到的偏置，随后每一步重新算 C。这减少重复计算，也要付出保留张量的显存。对 T=256 的输入，一张 `[256,256,128]` 的 BF16 表约占 16 MiB。若把所有 24 层和 16 个头的偏置都按 BF16 展开，约占 48 MiB。这只是张量大小的算例，具体分配还受实现、数据类型和临时缓冲影响。更换模型权重、特征、掩码或主干输出后，旧缓存不能直接复用。

[OF3 · `DiffusionModule.prepare_cache` L152–200](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/model/structure/diffusion_module.py#L152-L200) · [OF3 · `DiffusionModule.forward` L263–285](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/model/structure/diffusion_module.py#L263-L285) · [OF3 · `SampleDiffusion.forward` L490–536](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/model/structure/diffusion_module.py#L490-L536)

在工作台对照函数　[AF3 · DiffusionHead._conditioning](../af3-source/?symbol=src/alphafold3/model/network/diffusion_head.py:DiffusionHead._conditioning) · [OF3 · DiffusionModule.prepare_cache](../source/?symbol=openfold3/core/model/structure/diffusion_module.py:DiffusionModule.prepare_cache)

## 15　原子编码器的 3 层如何把带噪坐标汇总为 token

### 一次完整的形状追踪

换一个稍大的教学例子。设系统有 N=140 个有效 token，按 AF3 本地默认分桶补齐到 T=256。输入坐标要为每个 token 预留 24 个原子槽。展平的窗口容量取 24T 向上补齐到 32 的倍数，本例为 6,144，对应 192 组查询。实际原子数由掩码决定。以下除首行外均看一条轨迹、一步去噪。

| 此刻在看什么 | 张量形状 | 各轴表示什么 |
|---|---|---|
| 采样器保留的坐标 | `[5,256,24,3]` | 样本、token、该 token 内的原子槽、xyz |
| 送进编码器的坐标 | `[256,24,3]` | 选一份后先乘原子掩码，再按噪声尺度归一化 |
| 局部原子查询 | `[192,32,128]` | 窗口、每窗 32 个待更新原子、128 个特征 |
| 局部原子键 | `[192,128,128]` | 窗口、每窗 128 个可读取的位置、128 个特征 |
| 局部原子对条件 | `[192,32,128,16]` | 窗口、查询序号、键序号、每对 16 个特征 |
| 全局 token 状态 | `[256,768]` | 经过掩码汇总，每个 token 有 768 个特征 |
| 解码器输出 | `[256,24,3]` | 每个原子槽一个三维更新向量，最后只保留有效原子 |

OF3 常把传递的原子坐标写成 `[B,S,A,3]`，B 是批量。其基础配置里的 `max_atoms_per_token=23` 用于若干内部展开与预测头。移植时要用 token 到原子的显式映射核对顺序。直接把 AF3 的 24 槽张量拉直会混入大量空位。

[AF3 · `buckets` L359–364](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/run_alphafold.py#L359-L364) · [AF3 · `WholePdbPipeline.Config` L139–151](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/pipeline/pipeline.py#L139-L151) · [AF3 · `WholePdbPipeline.process_structure` L277–294](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/pipeline/pipeline.py#L277-L294) · [AF3 · `AtomCrossAtt.compute_features` L1919–2016](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/features.py#L1919-L2016) · [OF3 · `sigma_data / max_atoms_per_token` L39–54](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/config/model_config.py#L39-L54) · [OF3 · `AuxiliaryHeadsAllAtom.forward` L220–235](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/model/heads/head_modules.py#L220-L235)

### 编码器如何区分同一个 token 的不同原子

**原子身份与坐标分别编码。** 参考位置、有效性、元素、压缩后的电荷、原子名字符各自投影并相加。每个原子还会得到所属 token 的主干 s 投影。带噪坐标通过独立线性层投影到 128 维，再加上这些条件。与最前面的输入编码器相比，这次多了当前样本的坐标和主干条件，使用扩散分支自己的参数。

**每个原子对读到哪一个 z？** 假定查询原子属于 token 2，键原子属于 token 9。把成对条件按行展平，索引就是 `2×256+9=521`。同一对 token 的其他原子组合也能取到这份投影。两个原子自己的行列特征仍不相同。若它们共享 `ref_space_uid`，还会加上参考坐标差 Δ 和 `1/(1+‖Δ‖²)` 的投影。距离 2 Å 对应 0.2。不同参考系之间不使用这两项几何数值，仍保留有效性标记及其他条件。小型前馈网络最后再更新这 16 维原子对特征。

**每层都在更新谁？** 原子按展平顺序组成 32 个查询和 128 个键的重叠窗口。这个邻域由索引定义，不随每步 xyz 变化。每层把最新的查询状态按照索引重排成键状态，执行 4 头交叉注意力，每头 32 维，再做按原子计算的过渡层。三层都带残差。三层的原子对偏置可一起投影成 `[3,192,4,32,128]`，各层再取各自的一片。

**先保留局部状态，再汇总。** 编码器先把每个原子的 128 维状态另存给解码器。另一条路径先投影为 768 维，恢复 token 内原子顺序，做 ReLU，再按真实原子取平均。若某一维的三个有效数是 −2、1、5，汇总得到 `(0+1+5)/3=2`。若把空槽也算进分母，便会错误地得到 0.25。即便汇总值完全相同，解码器仍可通过保存的局部状态区分原子。

[AF3 · `AtomCrossAttEncoderConfig` L34–40](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/atom_cross_attention.py#L34-L40) · [AF3 · `_per_atom_conditioning` L43–72](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/atom_cross_attention.py#L43-L72) · [AF3 · `atom_cross_att_encoder` L126–203](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/atom_cross_attention.py#L126-L203) · [AF3 · `atom_cross_att_encoder` L204–322](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/atom_cross_attention.py#L204-L322) · [AF3 · `atom_cross_att_encoder` L324–360](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/atom_cross_attention.py#L324-L360) · [AF3 · `CrossAttentionConfig` L266–269](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/diffusion_transformer.py#L266-L269) · [AF3 · `cross_attention` L272–337](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/diffusion_transformer.py#L272-L337) · [AF3 · `CrossAttTransformer.__call__` L358–411](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/diffusion_transformer.py#L358-L411) · [OF3 · `AtomAttentionEncoder.forward` L607–639](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/model/layers/sequence_local_atom_attention.py#L607-L639)

在工作台对照函数　[AF3 · atom_cross_att_encoder](../af3-source/?symbol=src/alphafold3/model/network/atom_cross_attention.py:atom_cross_att_encoder) · [OF3 · AtomAttentionEncoder.forward](../source/?symbol=openfold3/core/model/layers/sequence_local_atom_attention.py:AtomAttentionEncoder.forward)

## 16　Token Transformer 的 24 层如何协调远距离原子

若两个原子在序列数组中相距很远，局部窗口未必让它们直接相互看见。汇总到 token 以后，每个有效 token 可以读取其他 token 的信息。主干的成对条件 P 在这里进入注意力分数，给目前坐标下的匹配关系提供另一条证据。

### 拆开一层看

1. 先把 C 经归一化和投影加到编码器得到的 token 状态上。进入各子层时再做自适应 LayerNorm。用归一化过的条件生成缩放与偏移，形式为 `sigmoid(scale) × LN(a) + bias`。即使原子坐标相同，不同 t 也会改变各通道的作用。
2. 把 768 个通道分成 16 个头，每头 48 维。一个头把第 i 行的分数写成 `qᵢ·kⱼ/√48 + Bᵢⱼ + maskⱼ`。B 由 P 投影得到。补齐的键位置获得很大的负偏置。对 j 做 softmax，再加权汇总各位置的值向量。源码特意将点积输入转为 FP32。
3. 注意力输出经过门控和投影，加回原状态。逐 token 的过渡层在中间宽度 1,536 上计算 `SiLU(u) × v`，再投影并加回。前者负责位置之间的信息交换，后者逐位置重组通道。
4. 条件还控制每个子层写回多少。函数名 `adaptive_zero_init` 中的 zero 容易引起误会。有条件分支中门的权重初值为零，偏置是 −2，因此初始增益约为 `sigmoid(−2)=0.119`。这是初始化值，训练后会改变。

手算一个头。假定只有两个有效键，内容点积相同，成对偏置分别为 0 和 ln 3。softmax 后权重为 1/4 和 3/4。若值向量某一维分别为 2、10，这一维的加权结果为 8。去掉偏置得到 6。这个变化发生在输出门和残差之前。

### 24 层与重复调用的区别

AF3 把 24 层分成 6 组，每组一次投影出形状为 `[4,16,T,T]` 的注意力偏置，依次给 4 层使用。层之间各有参数。走到下一个噪声水平时，才重新调用同一个完整去噪器。OF3 的基础配置也给出 24 层、16 个头、每头 48 维。图上看到的 24 层本身不能证明存在额外的共享权重 token-refiner 循环。

[AF3 · `DiffusionHead.__call__` L249–281](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/diffusion_head.py#L249-L281) · [AF3 · `adaptive_layernorm` L32–60](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/diffusion_transformer.py#L32-L60) · [AF3 · `adaptive_zero_init` L63–84](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/diffusion_transformer.py#L63-L84) · [AF3 · `transition_block` L87–120](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/diffusion_transformer.py#L87-L120) · [AF3 · `self_attention` L129–186](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/diffusion_transformer.py#L129-L186) · [AF3 · `Transformer.Config` L192–197](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/diffusion_transformer.py#L192-L197) · [AF3 · `Transformer.__call__` L209–263](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/diffusion_transformer.py#L209-L263) · [OF3 · `diffusion_transformer` L350–389](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/config/model_config.py#L350-L389) · [OF3 · `DiffusionModule.forward` L302–318](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/model/structure/diffusion_module.py#L302-L318)

在工作台对照函数　[AF3 · `Transformer.__call__`](../af3-source/?symbol=src/alphafold3/model/network/diffusion_transformer.py:Transformer.__call__) · [OF3 · DiffusionModule.forward](../source/?symbol=openfold3/core/model/structure/diffusion_module.py:DiffusionModule.forward)

## 17　原子解码器的 3 层如何还原到 xyz

**先把全局信息发回原子。** 最终 token 状态经归一化，再从 768 维投影到 128 维。属于同一 token 的每个原子分到相同的全局信息。随后加回编码器保存的原子状态，恢复位点间差异。假设一个通道的全局值为 3，两个原子分别保留 0.2 和 −0.6，送入解码器的值便是 3.2 和 2.4。

**再做三层局部更新。** 解码器复用编码端的原子条件、成对条件与索引，使用自己的注意力参数。每层仍按局部窗口交换信息。三层后做归一化，线性映射为每原子三个数 v，恢复到原坐标槽位。v 要经过尺度变换，才得到网络对干净坐标的估计。

```text
输入网络的坐标       x_in = x̃ / √(t² + d²)
原坐标的系数         c_skip = d² / (t² + d²)
网络更新量的系数     c_out = td / √(t² + d²)
本步干净坐标估计     x̂ = c_skip × x̃ + c_out × v
```

取一个坐标分量，d=t=16 Å，x̃=8 Å，v=0.25。输入约 0.354，原坐标的系数是 0.5，更新系数约 11.314 Å，最终 x̂ 约为 6.828 Å。t 很小时，原坐标占比接近 1，网络只需做小幅修正。t 很大时，归一化把输入噪声压到较稳定的量级，原坐标的直接贡献减小。所有输出再乘原子掩码。

图上有三种跨层连线。子层残差传递同一层级的特征。编码器到解码器的连线保存逐原子信息。最后这条从 x̃ 到 x̂ 的连线按噪声水平分配坐标贡献。三者都出现在一次去噪内部，没有把结果送回主干。

[AF3 · `AtomCrossAttDecoderConfig` L363–367](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/atom_cross_attention.py#L363-L367) · [AF3 · `atom_cross_att_decoder` L370–429](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/atom_cross_attention.py#L370-L429) · [AF3 · `DiffusionHead.__call__` L284–303](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/diffusion_head.py#L284-L303) · [OF3 · `AtomAttentionDecoder.forward` L750–780](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/model/layers/sequence_local_atom_attention.py#L750-L780) · [OF3 · `DiffusionModule.forward` L287–341](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/model/structure/diffusion_module.py#L287-L341)

在工作台对照函数　[AF3 · atom_cross_att_decoder](../af3-source/?symbol=src/alphafold3/model/network/atom_cross_attention.py:atom_cross_att_decoder) · [OF3 · AtomAttentionDecoder.forward](../source/?symbol=openfold3/core/model/layers/sequence_local_atom_attention.py:AtomAttentionDecoder.forward)

## 18　采样器怎样把一步估计接成 200 步轨迹

### 201 个端点只形成 200 个区间

令 i 从 0 到 D，u=i/D。AF3 默认日程为

```text
cᵢ = 16 × [(1−u) × 160^(1/7) + u × 0.0004^(1/7)]⁷ Å
```

| 端点 i | 0 | 100 | 150 | 180 | 200 |
|---|---:|---:|---:|---:|---:|
| cᵢ，Å | 2560 | 55.975 | 2.375 | 0.1264 | 0.0064 |

这里的数是噪声尺度。不能把起点 2560 Å 理解成蛋白的直径，也不能将终点 0.0064 Å 当成实际预测精度。初始坐标从标准正态噪声乘以 c₀ 得到。采样先在大尺度上调整整体位置，接近末段时用更密的低噪声步修正局部细节。单个结构的真值误差未必每一步都减小。

### 先做刚体变换，再加随机噪声

每步按有效原子计算几何中心，移到中心后整组旋转和平移。旋转矩阵由两个随机向量正交化、再取叉积组成，保持右手性。这一步本身不会改变原子间距离。计算两帧的位移时应先去掉整体刚体运动，否则会把整体换方向误读成内部构象变化。

之后对每个坐标分量加入噪声。令 ε 表示独立标准高斯噪声，`x_aug` 表示刚体增强后的坐标，`x̂` 表示去噪器输出。按此版本的顺序计算

```text
γ = 0.8  当 cᵢ₊₁ > 1 Å，否则 γ = 0
t = (1 + γ)cᵢ
x̃ = x_aug + 1.003 × √max(0, t² − cᵢ²) × ε
x̂ = 去噪器(x̃, t, 固定主干条件)
方向 = (x̃ − x̂) / t
xᵢ₊₁ = x̃ + 1.5 × (cᵢ₊₁ − t) × 方向
```

注意三个细节。开关检查**下一个端点**，增噪尺度却使用当前端点 cᵢ。网络实际看到的 t 可以高于日程表的 cᵢ。代码把更新方向命名为 `grad`，这里是坐标之差除以噪声尺度，全程没有求损失对网络参数的导数。

选一个方便手算的假想区间，cᵢ=1，cᵢ₊₁=0.8，故 γ=0，t=1。某分量 x̃=3，网络估计 x̂=2，方向为 1。更新后得到 `3+1.5×(0.8−1)×1=2.7`。下一步从 2.7 继续。直接把 2 当下一步输入会改变采样算法。OF3 还允许可选的末段重采样，启用后要另外计入这部分计算量。

[AF3 · `random_rotation` L42–50](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/diffusion_head.py#L42-L50) · [AF3 · `random_augmentation` L53–85](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/diffusion_head.py#L53-L85) · [AF3 · `noise_schedule` L88–92](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/diffusion_head.py#L88-L92) · [AF3 · `SampleConfig` L101–107](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/diffusion_head.py#L101-L107) · [AF3 · `sample.apply_denoising_step` L333–357](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/diffusion_head.py#L333-L357) · [AF3 · `sample` L359–381](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/diffusion_head.py#L359-L381) · [OF3 · `create_noise_schedule` L65–102](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/model/structure/diffusion_module.py#L65-L102) · [OF3 · `SampleDiffusion._sample_rollout` L402–440](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/model/structure/diffusion_module.py#L402-L440) · [OF3 · `SampleDiffusion.forward` L529–587](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/model/structure/diffusion_module.py#L529-L587)

在工作台对照函数　[AF3 · sample.apply_denoising_step](../af3-source/?symbol=src/alphafold3/model/network/diffusion_head.py:sample.apply_denoising_step) · [OF3 · SampleDiffusion._sample_rollout](../source/?symbol=openfold3/core/model/structure/diffusion_module.py:SampleDiffusion._sample_rollout)

## 19　置信度头的 4 层怎样判断一套具体坐标是否可信

把两套候选的 A 链先叠合。假如 B 链自身几乎不变，但整个 B 链在两份候选中的方向不同，A、B 的局部评分都可能很高。要看两链的相对方向，需要读跨链 PAE 和对应链对的 ipTM。这也解释了为什么模型必须等采样完成后再逐份评估。

### 从 xyz 回到成对特征

1. 依据 `token_atoms_to_pseudo_beta` 索引，为每个 token 选一个代表点。常见蛋白残基取 Cβ，甘氨酸取 Cα。常见嘌呤取 C4，嘧啶取 C2，按原子划分的非聚合物配体直接用该原子。找不到指定原子时还有回退分支。
2. 根据当前候选的代表点坐标计算两两距离，编码为 39 个距离区间，区间下边界从 3.25 到 50.75 Å。源实现使用严格不等号，距离低于首个下界时这一组特征全零。
3. 将这些距离特征投影后，与原始输入 X 在行和列上的独立投影相加，再加入主干 z。与主干 s 一起，进入置信度分支自己的 4 个 PairFormer 块。每块都能更新单体与成对特征，内部包含用第三个位置核对两处关系的三角运算。
4. 更新后的 s 产生逐原子预测，z 产生逐 token 对的预测。它们只负责评分。原始候选坐标保持不变。

[AF3 · `PseudoBetaInfo.compute_features` L1354–1444](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/features.py#L1354-L1444) · [AF3 · `ConfidenceHead` L38–60](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/confidence_head.py#L38-L60) · [AF3 · `ConfidenceHead._embed_features` L72–99](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/confidence_head.py#L72-L99) · [AF3 · `DistogramFeaturesConfig` L36–43](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/template_modules.py#L36-L43) · [AF3 · `dgram_from_positions` L46–73](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/template_modules.py#L46-L73) · [AF3 · `ConfidenceHead.__call__` L125–164](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/confidence_head.py#L125-L164) · [OF3 · `heads` L403–464](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/config/model_config.py#L403-L464)

### 一张图中为什么出现好几种距离矩阵

| 对象 | 数从哪里来 | 何时随样本改变 | 如何读 |
|---|---|---|---|
| 39 档坐标距离特征 | 从当前预测的两个代表点直接量距离 | 每个候选都可能变 | 给置信度网络看的输入 |
| Distogram 与 `contact_probs` | 直接从主干 z 生成 64 档距离 logits，按转置对称化后做 softmax | 同一个 seed 的候选共享 | 汇总上界在 8 Å 内的距离档概率，表示模型预计两处会接触的程度 |
| PDE | 置信度分支对 64 档绝对距离误差的概率加权平均 | 依赖候选 | 距离可能错了多少 Å，矩阵对称 |
| PAE | 置信度分支对 64 档局部对齐误差的概率加权平均 | 依赖候选 | 用第 i 个 token 的局部坐标系对齐时，第 j 个 token 的位置可能错多少 Å，矩阵一般不对称 |

logits 是还没有归一化的实数，softmax 会把同一组 logits 转成和为 1 的概率。PDE 与 PAE 的误差代表值为 0.25、0.75、…、31.75 Å，尾档吸收大误差。导出的期望值无法区分所有远超末档的真实误差。两份结构的接触概率表完全一致、PAE 却不同，符合上面的计算路径。

**手算距离对、方向错的例子。** 固定 i 的局部坐标系，设 i 的代表点在原点，j 的真值坐标为 (5,0,0)，预测为 (0,5,0)。两者到 i 均为 5 Å，所以距离误差为 0。按 i 对齐后，j 的位置误差为 √50≈7.07 Å。这里算出的是有真值时的误差标签。预测的 PDE 与 PAE 各自还要经过网络估计和分箱，未必恰好等于这两个数。

**看热图先确认轴。** 官方输出 `pae[i,j]` 以行 i 为对齐参考，列 j 为观察对象。A 行 B 列与 B 行 A 列要分别看。某些离子或近共线的小组分无法定义稳定的三点参考系。AF3 的 pTM 汇总会过滤无效参考行，原始 PAE 数组仍可能保留对应数值。只取跨链子矩阵最小值容易把某个局部锚点的可信度推广到整个界面。

[AF3 · `_CONTACT_THRESHOLD` L33–34](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/distogram_head.py#L33-L34) · [AF3 · `DistogramHead` L37–92](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/distogram_head.py#L37-L92) · [AF3 · `ConfidenceHead.__call__` L166–200](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/confidence_head.py#L166-L200) · [AF3 · `ConfidenceHead.__call__` L202–243](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/confidence_head.py#L202-L243) · [AF3 · `full array outputs` L198–211](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/docs/output.md#L198-L211) · [OF3 · `pae_loss` L310–364](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/loss/confidence.py#L310-L364) · [OF3 · `pde_loss` L398–431](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/loss/confidence.py#L398-L431)

### pLDDT 的 88 分从哪里来

AF3 对每个原子槽输出 50 个 logits，形状为 `[T,24,50]`。分箱中心为 0.01、0.03、…、0.99。取 softmax 期望再乘 100。若 79 分档占 25%，91 分档占 75%，输出就是 `0.25×79+0.75×91=88`。这个值估计局部距离关系能保留多少，不能读成该配体有 88% 的概率结合，也不能读成坐标误差为 12 Å。

**用 OF3 训练代码理解监督标签。** 以一个已解析的原子为中心，按真值距离寻找满足条件的标准聚合物代表原子。蛋白用 Cα 且距离小于 15 Å，核酸用 C1′ 且距离小于 30 Å。排除自身和无效项。对每个邻居检查距离误差是否小于 0.5、1、2、4 Å，满足几档就得几个 1/4。假设只有两个邻居，误差分别为 0.3 和 1.4 Å，各得 1 和 0.5，平均 0.75。把该标签分箱后，以交叉熵训练对应预测。即使中心原子来自配体，这个标签的邻居选择仍与通用全原子 lDDT 实现可能不同。

另一个 `[T,24,2]` 输出预测原子能否在实验结构中被解析。OF3 用真值 `atom_resolved_mask` 作为二分类标签。分数反映模型预期的实验可见性，不能用作本次实验确实观测到该原子的证据。

[AF3 · `ConfidenceHead.__call__` L246–279](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/confidence_head.py#L246-L279) · [OF3 · `all_atom_plddt_loss` L181–270](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/loss/confidence.py#L181-L270) · [OF3 · `all_atom_experimentally_resolved_loss` L434–468](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/loss/confidence.py#L434-L468)

在工作台对照函数　[AF3 · `ConfidenceHead.__call__`](../af3-source/?symbol=src/alphafold3/model/network/confidence_head.py:ConfidenceHead.__call__) · [OF3 · all_atom_plddt_loss](../source/?symbol=openfold3/core/loss/confidence.py:all_atom_plddt_loss)

## 20　pTM、ipTM 和模型排序怎样从预测分布得到

### 为什么只下载 PAE 无法精确还原 ipTM

设 n 是这次评分使用的有效 token 长度，eᵦ 为第 b 个 PAE 档的中心，pᵢⱼᵦ 为其概率。AF3 先计算

```text
d₀ = 1.24 × (max(n,19)−15)^(1/3) − 1.8
gᵢⱼ = Σᵦ pᵢⱼᵦ / [1 + (eᵦ/d₀)²]
```

取 n=140，得到 d₀=4.4 Å。假设同一对 token 的误差概率在 0.25 Å 和 4.25 Å 两档各占一半。PAE 期望为 2.25 Å，正确的 g 约为 `(0.9968+0.5173)/2=0.7571`。如果直接把 2.25 Å 代进公式，只会得到 0.7927。先做非线性变换再求平均，与先平均再变换会产生不同结果。标准 PAE 文件只给出均值，已经丢失各档概率。

**再按行汇总。** 对每个有效的参考行 i，先在允许的列 j 上求 g 的平均，再取这些行平均值的最大值。pTM 用全部有效位置，ipTM 只保留与 i 分属不同链的 j。即使名为 interface，这个筛选也没有要求两处在当前候选中相距小于 8 Å。假设仅两行有效，第一行的跨链分数为 0.8、0.6，第二行为 0.4、0.5，结果取 max(0.70,0.45)=0.70。

**多链例子。** A、B、C 各有 80、40、20 个 token。AF3 的全局 pTM 和全局 ipTM 都用 n=140。若只看 A 与 B 的 `chain_pair_iptm`，则用 n=120 并只对这两链评分。矩阵对角线是单链 pTM。全局 ipTM 无法靠简单平均各链对分数还原。短链和小分子使分母尺度敏感，尤其需要连同链长度、参考系和跨链 PAE 一起看。

[AF3 · `ConfidenceHead._get_tmscore_adjusted_pae` L281–329](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/confidence_head.py#L281-L329) · [AF3 · `_compute_ptm` L183–202](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/model.py#L183-L202) · [AF3 · `Model.get_inference_result` L384–403](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/model.py#L384-L403) · [AF3 · `Model.get_inference_result` L453–465](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/model.py#L453-L465) · [AF3 · `predicted_tm_score` L579–631](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/confidences.py#L579-L631) · [AF3 · `chain_pairwise_predicted_tm_scores` L634–672](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/confidences.py#L634-L672) · [OF3 · `compute_ptm` L130–155](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/metrics/confidence.py#L130-L155)

### AF3 本地程序如何选出第一名

```text
ranking_score = 0.8 × ipTM + 0.2 × pTM + 0.5 × fraction_disordered − 100 × has_clash
```

当 ipTM 无有效配对而返回 NaN 时，前两项合起来改用 pTM。举例取 ipTM=0.72、pTM=0.85、无序比例=0.10，未触发碰撞惩罚时得 0.796。触发后变成 −99.204。这个分数用于同一查询内排序，可能大于 1 或小于 0，不能当作概率。

- **无序项。** AF3 对蛋白链通过 DSSP 求溶剂可及面积，按残基类型归一化，在 25 个残基的窗口取平均，超过 0.581 的比例进入排序。它与低 pLDDT 原子的比例含义不同。
- **碰撞项。** 在蛋白、DNA、RNA 原子中查找半径 1.1 Å 内的邻居，考虑跨链或同链残基编号相差大于 1 的情况。每个受影响原子只计一次。任一链超过 100 个受影响原子，或比例超过 50%，就触发惩罚。少量局部冲突、非聚合物配体的碰撞都可能未被标记。
- **OF3 的差异。** `compute_has_clash` 检查不同聚合物链，按小于 1.1 Å 的原子对数计数，比例分母取两链中较小的原子数。单链 ipTM 通常记 0，调整 pTM 权重。记录结果时应同时保留实现名和版本，不能把两套标记直接合并为同一种几何检查。

[AF3 · `ranking weights` L56–59](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/confidences.py#L56-L59) · [AF3 · `windowed_solvent_accessible_area` L62–96](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/confidences.py#L62-L96) · [AF3 · `fraction_disordered` L99–137](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/confidences.py#L99-L137) · [AF3 · `has_clash` L140–191](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/confidences.py#L140-L191) · [AF3 · `get_ranking_score` L194–206](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/confidences.py#L194-L206) · [OF3 · `full_complex_sample_ranking_metric` L102–124](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/metrics/sample_ranking.py#L102-L124) · [OF3 · `compute_has_clash` L127–179](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/metrics/sample_ranking.py#L127-L179)

### 哪些数可以在输出文件中找到

| 读取位置 | 可以验证什么 |
|---|---|
| AF3 的 `*_ranking_scores.csv` | 每条成功候选的 seed、从 0 开始的 sample 和排序分数。根目录另存分数最高者，不能把它重复计作一个新样本 |
| AF3 的 `*_summary_confidences.json` | pTM、ipTM、链对指标及排序项。数字保留两位小数，NaN 写成 null。四舍五入后并列时回看 CSV |
| AF3 的 `*_confidences.json` | PAE、各原子 pLDDT、接触概率及 token 到链与残基的映射。内部 `full_pde` 和解析概率没有写进这个标准文件 |
| OF3 的 `*_confidences_aggregated.json` | 各样本汇总指标，文件名中的 sample 从 1 开始。若另开完整输出，JSON 或 NPZ 可含 `plddt`、`pde` 与 `pae` |

**区分模型挑选与事后最优。** OF3 的一条验证路径用接触概率对 PDE 加权，得到 `gPDE = Σ(p接触 × PDE) / Σp接触`，分母另加极小量。先按最小 gPDE 挑出一份，再按每项真实指标分别寻找事后最优候选，两者各占一半。若三份候选的真实 lDDT 是 0.60、0.80、0.70，gPDE 最小的是第一份，则该项验证混合值为 0.70，实际选出的只有 0.60。部署时无法预知 0.80 属于哪一份。报告多模型结果时应分别列出所用排序规则、该规则的首选结果、相同预算的事后最优、失败率和计算成本。

[AF3 · `write_outputs` L682–733](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/run_alphafold.py#L682-L733) · [AF3 · `Model.get_inference_result` L487–525](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/model.py#L487-L525) · [AF3 · `_dump_json` L35–43](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/confidence_types.py#L35-L43) · [AF3 · `StructureConfidenceSummary` L178–233](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/confidence_types.py#L178-L233) · [AF3 · `StructureConfidenceFull` L237–296](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/confidence_types.py#L237-L296) · [OF3 · `OF3OutputWriter.write_confidence_scores` L191–230](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/runners/writer.py#L191-L230) · [OF3 · `OF3OutputWriter.write_all_outputs` L232–260](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/runners/writer.py#L232-L260) · [OF3 · `compute_global_predicted_distance_error` L49–76](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/metrics/confidence.py#L49-L76) · [OF3 · `compute_valid_model_selection_metrics` L74–122](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/metrics/model_selection.py#L74-L122)

在工作台对照函数　[AF3 · predicted_tm_score](../af3-source/?symbol=src/alphafold3/model/confidences.py:predicted_tm_score) · [OF3 · compute_ptm](../source/?symbol=openfold3/core/metrics/confidence.py:compute_ptm)

## 21　OF3 的训练图里，哪些路径真正参与反向传播

以下只对固定提交的 OF3 全模型训练作判断。AF3 官方仓库能核对本地推理实现，无法据此还原未公开的训练计算图。OF3 的基础配置也可能被训练阶段的预设覆盖。设本批抽到两次额外回收，输入中有真值，外层允许求导，且没有开启仅训练置信度的选项。

```text
输入嵌入 ──────────── 直接提供给每一遍 ──────────┐
   ↓                                             ↓
第 1 遍主干 → 第 2 遍主干 ── 只传中间值 ──→ 第 3 遍主干
   不建图         不建图                    保留反向图
                                              ├─ z → 距离图损失
                                              ├─ 无梯度短采样 1×20 → 候选
                                              │      ├─ 分离输入后 → 置信度损失
                                              │      └─ 确定等价链排列 → 更新真值
                                              └─ 配合更新真值的 48 份加噪副本
                                                     → 单步监督去噪 → 扩散损失
```

### 为何同一批里既有 20 步又有 48 份

**20 步短采样。** 模型从噪声走出一条完整但较短的轨迹，让置信度分支看到自身生成的候选。若有两条相同的链，标签中的 A 和 B 可能正好对应预测中的 B 和 A。随后按预测处理等价链排列并更新真值。短采样的 20 步和排列决策都在 `no_grad` 中。计算置信度 logits 的代码已退出短采样的无梯度区。

**48 份监督样本。** 另取调整过的真值，按已解析原子居中、随机旋转和平移。每份独立抽取标准正态数 n，令 `t=16×exp(−1.2+1.5n)`，再逐坐标加 `tε`。n=0 时 t 约为 4.82 Å，n=1 时约为 21.60 Å。把这些副本一起送入去噪器，训练它们各自从当前噪声级别估计干净结构。副本之间没有时间依赖，监督信号可以穿过一次去噪器中的全部 3+24+3 层。

**这解释了为什么可以在预测时走 200 步。** 同一函数在训练中见过许多噪声水平，学习给定当前坐标和 t 的干净坐标估计。预测时数值方法反复查询它，逐步把状态从高噪声移到低噪声。训练时的加噪真值分布与模型自己生成的中间状态可能有差异，单步监督没有直接优化整条轨迹的最终质量。这与主干只保留末遍反向图是两件事。

[AF3 · `Model.__call__` L314–344](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/model.py#L314-L344) · [OF3 · `shared.diffusion` L172–188](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/config/model_config.py#L172-L188) · [OF3 · `OpenFold3.forward` L652–723](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/model.py#L652-L723) · [OF3 · `OpenFold3._rollout` L363–438](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/model.py#L363-L438) · [OF3 · `OpenFold3._train_diffusion` L470–513](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/model.py#L470-L513)

### 三类损失各自能改变哪些权重

| 损失 | 梯度能走到哪里 | 为什么 |
|---|---|---|
| 距离图 | 距离图头、末遍主干和可达的输入嵌入 | 先从末遍 z 计算 logits，之后才分离置信度分支的输入 |
| 置信度 | 自己的输入变换、4 层 PairFormer 及启用的预测头 | 输入 X、主干 s 和 z、预测坐标都被 `detach().clone()`。即使对置信度损失执行反向，也不会沿这些输入更新主干和采样器 |
| 监督扩散 | 单步去噪器、通过有效条件相连的末遍主干以及输入嵌入 | 有梯度的调用使用加噪真值。前面短轨迹生成的坐标只帮助确定训练目标 |

迭代训练时，`forward` 返回更新后的 batch 与模型输出。应将两者一起传给损失模块。只训置信度的分支会冻结其他参数并跳过监督扩散。激活检查点能用重算减少末遍存储量，无法恢复已被截断的前两遍梯度。

[OF3 · `OpenFold3.run_trunk` L208–240](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/model.py#L208-L240) · [OF3 · `OpenFold3.forward` L694–731](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/model.py#L694-L731) · [OF3 · `AuxiliaryHeadsAllAtom.forward` L169–206](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/model/heads/head_modules.py#L169-L206) · [OF3 · `OpenFold3AllAtom` L113–139](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/runner.py#L113-L139) · [OF3 · `OpenFold3Loss.loss` L40–88](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/loss/loss_module.py#L40-L88)

### 坐标损失为何还要对齐和重新加权

同一分子整体平移 10 Å 后，内部距离完全相同，直接逐坐标算 MSE 却会很大。OF3 先将真值加权刚体对齐到当前预测，利用奇异值分解求旋转，并排除镜像。对齐后的真值通过 `detach` 当作固定目标。有效原子的坐标误差平方按分子类型加权，除以有效原子数与三个坐标分量。基础配置把核酸附加权设为 5、配体附加权设为 10，连同起始权重 1，实际系数分别为 6 和 11。

按配置还可加入聚合物与配体之间由 token 键掩码指定的距离损失，以及平滑 lDDT 损失。后者用四个 sigmoid 软化误差阈值，便于求导。把各项自己的启用权重计入后，OF3 的扩散损失按下面的方式合并，再对噪声副本取平均。

```text
w(t) = (t² + d²)/(td)² = 1/c_out²
L = w(t) × (坐标 MSE + 键距离损失) + 平滑 lDDT 损失
```

当 t=d=16 时，`w=1/128`。若只考虑一个分量、固定对齐目标，网络原始更新量 v 的误差会被 `c_out` 放大后进入坐标，平方后系数恰好由 `1/c_out²` 抵消。这能说明权重与参数化的联系。掩码、对齐、键距离和其他损失仍会改变实际梯度。公式对应本版实现，源码注明其分母与论文补充材料的写法存在差异。

[OF3 · `weighted_rigid_align` L32–98](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/loss/diffusion.py#L32-L98) · [OF3 · `mse_loss` L131–174](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/loss/diffusion.py#L131-L174) · [OF3 · `bond_loss` L177–232](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/loss/diffusion.py#L177-L232) · [OF3 · `smooth_lddt_loss` L385–434](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/loss/diffusion.py#L385-L434) · [OF3 · `diffusion_loss` L528–613](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/loss/diffusion.py#L528-L613) · [OF3 · `loss_module.diffusion` L502–510](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/config/model_config.py#L502-L510)

在工作台对照函数　[AF3 · `Model.__call__`](../af3-source/?symbol=src/alphafold3/model/model.py:Model.__call__) · [OF3 · OpenFold3._train_diffusion](../source/?symbol=openfold3/projects/of3_all_atom/model.py:OpenFold3._train_diffusion)

## 22　与 Looped Transformer 对照，末遍梯度能教会前几遍什么

把 h 记作主干要回收的 (s,z)，X 是固定输入，ξᵢ 表示本遍选取的 MSA 等随机信息。每遍运行相同的函数 `hᵢ = Fθ(X,hᵢ₋₁,ξᵢ)`。若本批共三遍，最后的计算相当于 `Fθ(X,stopgrad(h₂),ξ₃)`。stopgrad 保留 h₂ 的数值，只把沿 h₂ 回到前面两次调用的导数设为零。

**学到多轮更新需要看两件事。** 首先，同一组参数 θ 负责每一遍更新。第三遍学习如何修改已有状态，下一批的第一遍也会用到更新后的参数。其次，OF3 在基础配置下均匀抽取 0 至 3 次额外回收。四分之一的情况下，唯一一次前向直接接受从零状态开始的监督。其余情况下，同一组参数面对自己已经更新过一至三遍的状态。这种训练覆盖多个深度的输入分布，也降低了保存全部主干激活的内存需求。历史前向的计算成本仍在。

### 手算一个同向例子和一个反向例子

令 h₀=0，`hᵢ=θhᵢ₋₁+1`，损失为 `(h₃−y)²/2`。完整展开得到 `h₃=θ²+θ+1`。只保留末遍时，h₂ 被视作常数。两种方式的前向完全相同。

| θ 和目标 y | 三遍输出 | 末遍梯度 `(h₃−y)h₂` | 完整梯度 `(h₃−y)(2θ+1)` |
|---|---|---:|---:|
| θ=0.5，y=2 | 1、1.5、1.75 | −0.375 | −0.5 |
| θ=−0.75，y=1 | 1、0.25、0.8125 | −0.046875 | +0.09375 |

第一行两种梯度下降都会增大 θ。第二行沿截断梯度下降会增大 θ，沿完整梯度下降却会减小 θ。缺失的那条导数路径有时足以改变方向。共享参数解释了为什么前面的调用也会随训练改变。它不保证前几遍都在为最后一遍做最优准备，也不保证增加推理回收次数后误差必然下降。

### 看任何循环架构都可以先问四个问题

| 比较项 | OF3 回收主干 | Looped Transformer 的常见选择 | AF3 / OF3 标准扩散采样 |
|---|---|---|---|
| 反复使用哪些权重 | 完整主干，包括其中不同的 48 个 PairFormer 块 | 一个或一组 Transformer 块，可能再有循环外的输入输出层 | 完整的 3+24+3 去噪器 |
| 上一遍留下什么 | 单体与成对状态，下一遍再看输入与当轮 MSA | 隐状态，部分架构还注入输入或步号 | 坐标与噪声水平，主干条件固定 |
| 监督放在哪里 | 末遍连接到下游损失，置信度分支有独立截断 | 可只放在终点，也可让若干中间深度输出预测并受监督 | OF3 对独立加噪真值做单步监督，采样轨迹用于生成候选 |
| 损失反传多远 | 全模型训练时主干保留末 1 遍，另有输入嵌入直接路径 | 可以完整展开，也可保留最后 k 遍。只在终点计算损失依然可以完整反传 | OF3 短采样无梯度。AF3 本地推理不训练 |

阅读 Looped Transformer 论文时，可将[早期共享深度的 Universal Transformer](https://arxiv.org/abs/1807.03819) 与[采用截断反传的连续隐空间递归模型](https://arxiv.org/abs/2502.05171)放在一起看。先找循环体和每步状态，再找损失和停止梯度的位置。判断某个变体有无额外 token-refiner、是否按噪声门控，也要看其自身的循环体、参数引用和停止条件。这里的 AF3 与 OF3 证据仅支持上表所列路径。

[AF3 · `Model.__call__` L289–325](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/model.py#L289-L325) · [OF3 · `OpenFold3.run_trunk` L224–325](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/model.py#L224-L325) · [OF3 · `OpenFold3.forward` L652–668](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/model.py#L652-L668) · [OF3 · `shared.diffusion` L172–188](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/config/model_config.py#L172-L188) · [AF3 · `sample` L333–381](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/diffusion_head.py#L333-L381)

### 最后做一次读图检查

1. **只改 S，哪个矩阵最可能完全不变？** 固定同一份主干结果，`contact_probs` 来自主干 z，保持不变。PAE 需要逐候选计算。
2. **把回收从 3 加到 10，哪一步会多出 7 遍？** 每个 seed 多出 7 遍完整主干。保持 S 和 D 不变，轨迹步数不变。若同时记录耗时，需区分主干与采样时间。
3. **pLDDT 高，跨链 PAE 也高，是否矛盾？** 两条链各自的局部几何可以可信，相对方位仍不确定。先检查两块跨链 PAE，再结合链对 ipTM 和不同 seed 间的一致性。有参考结构时，另行计算可验证的界面或局部误差。
4. **在第 200 步得到最高置信度，前 199 步都接受了这份监督吗？** 标准 AF3 本地推理只在完整采样后打分，无法从输出判断中间步是否更好。OF3 训练也没有用置信度损失沿采样轨迹回传。

在工作台对照函数　[AF3 · `Model.__call__`](../af3-source/?symbol=src/alphafold3/model/model.py:Model.__call__) · [OF3 · OpenFold3.run_trunk](../source/?symbol=openfold3/projects/of3_all_atom/model.py:OpenFold3.run_trunk)
