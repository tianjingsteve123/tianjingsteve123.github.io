# AlphaFold Server 逐段伴读

为什么同一个作业会给出五份结构？为什么局部一片蓝，链间定位仍可能不可靠？为什么上传一份 MSA 后，另一类 MSA 也会变化？这三个问题分别对应采样、评价和输入证据。读这份伴读时，可以先沿着自己的问题往下查，再回看 Guide 的原始顺序。

**第一次使用 Server**，从 G201 看输入，从 G223 看提交，从 G290 看结果归档。**研究模型机制**，从 G065 看主干与扩散，从 G081 看 token，从 G102 看 seed 怎样进入循环。**判断结果可信度**，从 G305 看字段，重点读 G316、G344、G353 和 G367。

## 先确认你正在读哪个版本

2027-01-01 重新读取 [Guide](https://alphafoldserver.com/guides) 与 [FAQ](https://alphafoldserver.com/faq) 的公开页面和对应正文。两份资源的文件标识日期分别为 [2025-02-05](https://www.gstatic.com/alphafoldserver/app/app/components/learning/content/20250205-59521836-60cb-4b16-9b31-1d8a993487cc.md) 和 [2026-08-19](https://www.gstatic.com/alphafoldserver/app/app/components/faq/content/20260819-44486c4b-066f-4dc2-a1bd-3a674df83d89.md)。Guide 还保留了若干 2024 年的历史表述。当天读取到的新版 FAQ 更适合核对服务功能。实际权限与使用限制仍以当前账户和正式条款为准。

每个 G 编号对应固定版 Guide 正文的一行。G093 对应第 93 行，空行也计入行号。图、视频和说明分别编号。文末列出证据类型。段内的计算、反例与读图顺序用于讲解，未在 Server 提交任务，未登录实测按钮、重跑模型或重演原视频。

| 关心的问题 | 旧 Guide 的描述 | 新版官方说明与实际影响 |
|---|---|---|
| G192 每日额度 | 每天 20 个作业 | FAQ 第 54 行列出每天 30 个。另有每文件 100 个草稿、历史 500 个草稿的限制。|
| G103、G190、G205 额外配体 | 从服务菜单选择 | FAQ 第 65–83、195 行允许填有效 CCD 配体代码。支持的字典有版本，离子和修饰仍有清单。|
| G193 自定义输入 | MSA 和模板暂不可改 | FAQ 第 86–103、292–318 行支持自定义 A3M 和蛋白模板。上传任何一类 MSA 都可能让另一类缺失。|
| G274 保持 seed 后能否复现 | 结果相同或高度相近 | FAQ 第 175、320–328 行补充编译和检索差异。复查时要保存实际检索文件。|
| G316 PAE 键名 | `pae` | FAQ 第 143 行写 `full_pae`。先检查实际文件，核实矩阵与 token 顺序后再作图。|

## 三件最容易混为一谈的事

### 检索、回收与采样到底复用了什么？

沿[官方 AF3 本地实现](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/model.py#L285-L342)读一次前向。输入先得到 target 特征，single 与 pair 的初始回收状态为零。每轮从随机数流分出子键，把上一轮表示和输入一同送进主干。最后一轮表示供多个扩散样本共用。置信度头再逐候选读取原子位置和主干表示。改变 seed 会影响有随机性的环节，不能简单等价于换一个最终噪声张量。

| 层级 | 一次作业里发生什么 | 哪些量不要相乘 |
|---|---|---|
| 同源检索 | 构造候选比对和模板材料 | 主干每轮可以重新抽取比对行，不必每轮重搜数据库 |
| 主干 pass | 在已有输入和上一轮 single、pair 上更新表示 | [本地默认 10 次额外回收](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/model.py#L232-L240)合计 11 次 pass，五个样本不把它变成 55 次 |
| 扩散 sample | 在相同主干条件下从独立噪声出发 | [本地配置每份 200 步、共五份](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/diffusion_head.py#L116-L128)，共 1,000 个样本步。批量执行时不代表 1,000 次串行调用 |
| 排序与归档 | 候选按分数得到排名，另保留作业与种子身份 | 排名、生成顺序和随机种子分别记录，不能用 rank 0 反推出 seed 0 |

上述 11 与 200 说明给定版本的本地代码，未由托管服务日志独立确认。若比较 5 个 seed 各 5 份与 1 个 seed 共 25 份，两者都产生 25 个候选。沿用同一版本默认回收深度，前者逻辑上需要 55 次主干 pass，后者需要 11 次。在相同步数下两者都是 5,000 个样本步。候选数相同，计算量和可探索的条件却不同。

### 上传 MSA 为什么可能减少证据？

按 [FAQ](https://alphafoldserver.com/faq) 第 86–103、270–288 行，自动生成的蛋白 unpaired 比对合并并去重 UniRef90、MGnify 和 Small BFD 的结果。paired 比对来自 UniProt，用跨链配对提供联合进化线索。两个单链各有很多同源序列，不代表它们有同样多的有效配对。首条记录要匹配查询序列。自动配对依赖可识别的序列头，手动行配对则需要保留跨文件的对应和去重关系。

假设 A、B 是两条蛋白链。给 A 上传 unpaired A3M，服务会停止 A 的自动 MSA 搜索。A 的 paired 部分可能变空，B 也可能失去可配的伙伴。仅上传 paired 时，A 的 unpaired 则会留空。因此，解释与默认结果的差别前，先检查下载包中的两类 A3M、查询行、序列数量和实际配对。FAQ 建议自定义时优先确保 unpaired 存在。模板与 MSA 同时变化时，不能把差异全部归给模板。

蛋白模板默认检索截止为 2021-09-30，可按链改日期、关闭或上传自定义模板。FAQ 第 283–318 行说明每条蛋白链最多四个模板，每个模板为单链 mmCIF。网页映射文件按 `name` 指定文件，再用两个等长数组 `queryIndices` 和 `templateIndices` 建立从零开始的对应。假设模板前 3 个残基缺坐标，完整序列第 4 个残基的索引仍是 3，不能因它是第一个可见残基而改成 0。下载模板没有命中时，模板文件可以缺席。

Server 与本地实现即使使用相同权重，也可能拿到不同 MSA。[FAQ](https://alphafoldserver.com/faq) 第 320–328 行说明，分片 Jackhmmer 检索的搜索空间校正与整库检索存在差异，某些情况下域级显著性过滤约宽松 100 倍。这个倍数描述过滤条件，不能换算为 MSA 深度或准确率提高 100 倍。可查[官方讨论的具体差异](https://github.com/google-deepmind/alphafold3/issues/492)。

### 一张 PAE 图怎样避免读反？

教学示例中，A 链有两个 token，B 链有一个。下表第一维表示用谁的局部框架对齐，第二维表示观察谁。数字为假设的预计误差，单位 Å。

| 对齐框架 ↓ / 被评分位置 → | A₁ | A₂ | B₁ |
|---|---:|---:|---:|
| A₁ | 0.6 | 1.2 | 4.0 |
| A₂ | 1.5 | 0.7 | 6.0 |
| B₁ | 11.0 | 10.0 | 0.9 |

固定 A₁ 观察 B₁ 读 4.0，固定 B₁ 观察 A₁ 则读 11.0。若按 FAQ 第 264 行的**网页坐标轴**，前者应在横轴 A₁、纵轴 B₁ 处查找。若按 JSON 的**数组下标**，则读 `pae[0][2]`。使用默认把第一维画在纵轴上的绘图库时，若要复现这套网页方向，需要相应转置或调整坐标标签。先用一个不对称位置核对方向，再看整块。

## 按 Guide 原始顺序逐段读

每条末尾的“原段”链接指向官网相应章节，编号用于在固定版正文中精确定位。“FAQ”后的数字指向新版 FAQ 正文对应行。

## G002 · 从一个预测文件倒推需要的证据

想知道一条链折得好不好，和想知道它是否放在另一条链的正确位置，所需证据不同。先写下要判断的对象，读到置信度时就知道应寻找哪一行、哪一张图。 [原段 G002](https://alphafoldserver.com/guides)

### G004 · 一次任务描述哪一个分子系统

AlphaFold 3（AF3）接收的是指定组成的体系。加入核酸、离子或小分子后，模型有机会同时调整各成分的位置。它接受某个配体，只说明能处理这种输入，不能据此认定样本里确有该配体。网页服务还另有非商业用途限制。 [原段 G004](https://alphafoldserver.com/guides) · [FAQ 第 199–202 行](https://alphafoldserver.com/faq)

### G006 · 为什么先学 AF2 的置信度

在 AF2 中，即使两个结构域各自折得很好，连接它们的柔性区域仍可让二者的相对朝向不确定。AF3 把同一问题扩展到了链间和跨分子类型。第一次接触这几个量，可以先读 [EMBL-EBI 基础课](https://www.ebi.ac.uk/training/online/courses/alphafold/)。 [原段 G006](https://alphafoldserver.com/guides)

### G008 · 读完后应当能交付什么

用一页记录连接问题、输入、预测和验证条件。至少保留任务名、体系组成、候选编号以及支持或削弱结论的指标。这样读者能复查“为什么选它”，而不必依赖一张截图。 [原段 G008](https://alphafoldserver.com/guides)

### G010 · 先问哪一类结论可以检验

“两条链可能怎样排列”有坐标可查。“溶液中多大比例结合”还需要浓度、环境与平衡数据。把后一问改为可观察的相对放置问题，才能区分预测做到了什么、还欠哪些实验。 [原段 G010](https://alphafoldserver.com/guides)

### G011 · 给 AF2 与 AF3 安排不同的比较任务

研究一个已知蛋白折叠时，AF2 的历史结果可以充当基准。若问题本身需要 DNA 或小分子，删除它们后再比较全局分数，已改变原问题。先比较两者都能表达的对象，再说明额外输入带来的影响。 [原段 G011](https://alphafoldserver.com/guides)

### G012 · 一次托管任务的证据链

从输入预览、实际随机种子，到结果包和使用条款，每一项都影响结果能否复查或复用。一个保存的草稿只能证明请求已填写。只有正式提交且完成，才可能取得对应的坐标与置信度。 [原段 G012](https://alphafoldserver.com/guides) · [FAQ 第 163–175 行](https://alphafoldserver.com/faq)

### G013 · 把结果写成可反驳的判断

试着把“模型很好”改成“链内位置较稳定，两个结构域的相对排列仍有分歧”。前半句可以查看局部置信度，后半句可以查看跨域误差和不同候选。若没有实验参照，措辞应保留“模型估计”。 [原段 G013](https://alphafoldserver.com/guides)

## G016 · 第一章　从蛋白折叠到多组分结构

以下先看模型能描述哪些对象，再追踪这些对象如何进入网络。弄清 token 与原子的对应关系后，才能正确解释每一项输出的维度。 [原段 G016](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G018 · 任务边界

比较 AF2 和 AF3 时，先固定一个能回答的结构问题。若输入、评估对象和候选预算同时改变，就无法单独解释架构改进的贡献。 [原段 G018](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G020 · 为什么要区分架构、数据和产品

AF3 是预测方法，AlphaFold Server 是托管入口，AlphaFold Database 则提供预计算条目。下载一个已有条目不会按用户添加的组分重新预测。需要自定义体系时，应回到能描述该体系的入口。 [原段 G020](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ 第 218–222 行](https://alphafoldserver.com/faq)

### G022 · 沿着数据流读架构

把信息分成用户明确给定的化学组成、数据库检索到的证据、网络内部表示和最终坐标。比如一份同源序列比对能改变预测，却不会作为额外蛋白链出现在坐标文件里。 [原段 G022](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G024 · 同一套模型怎样容纳多种化学成分

链类型、原子身份和键关系描述“有哪些东西、怎样连接”，学习到的关系表示再描述“它们如何相互制约”。蛋白磷酸化与旁边放一个游离磷酸根会给出不同的连接关系，即使局部原子构成相似也不能互换。 [原段 G024](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

## G026 · 分子组成是问题的一部分

一个结构问题至少包含组分、拷贝数和化学状态。下面几段分别检验遗漏组分、增加组分和改变评价标准会造成什么后果。 [原段 G026](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G028 · 单独的一条链能解释多少功能

以光合复合物为例，蛋白骨架能提示色素可能放在哪里，但色素本身的排列、金属与周围基团的几何关系仍待确定。糖基化还会改变局部空间占用。观察蛋白折叠只能回答这些问题的一部分。 [原段 G028](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G030 · “完整复合物”中的完整指什么

若要讨论一个跨链口袋，必须把构成口袋的两条链都列入体系。遗漏其中一条，会让原本被占据的空间显得空旷。即使组分列全，单一结构仍无法给出细胞环境中的比例和变化速率。 [原段 G030](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G032 · AF2 的成功为什么可供借鉴

蛋白折叠与多组分定位都需要满足许多成对几何约束。例如 A 与 B、B 与 C 的位置关系会限制 A 与 C 的相对位置。这种关系推理可以复用，但小分子缺少蛋白序列那样的进化比对，还需要原子与化学信息。 [原段 G032](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G034 · 专用模型和通用模型要怎样比

[Metal3D](https://doi.org/10.1038/s41467-023-37870-6)侧重金属位置，[RoseTTAFold All-Atom](https://doi.org/10.1126/science.adl2528)覆盖更广。若一方已知实验受体，另一方要连受体一起预测，分数还混入了输入差异。先核对任务与留出集，再看[化学有效性检查](https://doi.org/10.1039/D3SC04185A)。 [原段 G034](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G036 · “覆盖 PDB 分子类型”该怎么读

Google DeepMind 与 Isomorphic Labs 的工作把多类分子纳入统一框架。这里的“类型”与每个条目的每个原子有区别。晶体结构中若有桥接水，不能要求 Server 重现这颗水。能否输入某种修饰还取决于服务支持范围。 [原段 G036](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ 第 193–195 行](https://alphafoldserver.com/faq)

### G038 · 单分子也可以成为独立问题

单链蛋白或单链 RNA 可以单独预测。双链 DNA 则需要给出两条链，哪怕口头上把它叫作“一段 DNA”。缺少结合伙伴时，结果回答的是所给条件下的构象问题，不能直接代替复合物内状态。 [原段 G038](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G040 · “领先”要附带评测时间和对手

Guide 总结的是 [AF3 发表时的比较](https://doi.org/10.1038/s41586-024-07487-w)。RNA 的自动方法与有人为干预的方法属于不同参赛条件。今天选择模型还要核对数据截止、同源泄漏、采样预算和失败分母，单个历史榜次不能跨任务沿用。 [原段 G040](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G043 · 读图 1，先看纵轴计量什么

在官网图中先找任务和纵轴，再看颜色对应的方法。若某栏给出达到阈值的比例，另一栏给出连续分数的均值，两个柱子的高度不能直接相减。只在同一任务、同一指标内作比较。 [原段 G043](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G045 · 配体姿势与化学有效性各查一遍

PoseBusters v1 相关结论需要连同当时评测协议一起读。位置误差小的配体仍可能有错误手性，能恢复共价修饰也不能替有机配体的几何检验作担保。查看[原论文](https://doi.org/10.1038/s41586-024-07487-w)中每个分项的成功定义。 [原段 G045](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G049 · 读 7R6R 叠合动画的参照系

先辨别哪一层是实验结构，再确认展示时固定了哪个部分。相机转动只改变观察角度，不能把一组叠合画面理解成分子在溶液里的实际运动。可对照 [PDB 7R6R](https://www.rcsb.org/structure/7R6R)。 [原段 G049](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G051 · 7R6R 中哪部分吻合最有说服力

Guide 用蓝色蛋白、粉色 DNA 和灰色实验结构说明整体吻合。若固定蛋白后双螺旋轴向和相位也吻合，才更支持相对定位。把蛋白和 DNA 分别独立拟合会消除要测的跨链误差。 [原段 G051](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G053 · 读 7PNM 时把界面分开

[PDB 7PNM](https://www.rcsb.org/structure/7PNM) 的图示按对象分段展示。先辨清抗体、糖与蛋白，再检查每个对象对应的实验参照。镜头切换只是讲解安排，不能由播放顺序推断结合先后。 [原段 G053](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G055 · 7PNM 的多个局部结论不能合并

图注以 OC43 蛋白为例。抗体与主体叠合得好，糖的局部方向仍可能有较大误差。比较时按界面分别说明可见证据。单个示例不支持跨病毒外推，也无法证明疗效。 [原段 G055](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G057 · 读 7BBV 时留意小组分

在 [PDB 7BBV](https://www.rcsb.org/structure/7BBV) 的叠合示例里，大部分可见面积来自蛋白。把视野缩到离子和糖附近再判断相对位置，否则全局轮廓的吻合会掩盖少数原子的偏差。 [原段 G057](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G059 · 从酶结构到功能还缺哪一步

图注用真菌酶、离子和糖说明多组分预测。静态坐标能提出几何上可检验的解释，却没有给出反应速率、细胞条件或农艺表现。遇到从结构延伸到应用的叙述，应把后者保留为待验证假设。 [原段 G059](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

## G061 · 主干先推断关系，扩散再生成坐标

用同一条输入追踪三类量。每个 token 的表示描述自身，每对 token 的表示保存关系，最终原子数组给出三维位置。三者维度不同，生成前两者并不意味着已经得到一套坐标。 [原段 G061](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G063 · 两代模型共享的直觉

同源序列中某些位置会一起变化，这可能反映折叠约束，也可能由共同祖先造成。网络结合多个线索学习解释这些相关性。单个高相关位点对还不能证明两处原子直接接触。 [原段 G063](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G065 · 从 MSA 到成对表示

多序列比对（MSA）以行表示相关序列、列表示查询位置。设有 T 个 token，单体表示有 T 行，成对表示有 T × T 个位置且各带许多通道。它们传递给后续模块。这个内部张量与同样是方阵的 PAE 输出有不同含义。 [原段 G065](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G067 · 跨分子共享参数能带来什么

同一个三维邻近问题会出现在蛋白、核酸和小分子周围。共享模块允许训练数据从多类结构贡献约束，但少见官能团依然可能缺数据。证明“更省训练数据”需要对比同预算学习曲线，不能只看最终分数。 [原段 G067](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G069 · 图 2 应沿哪条路径阅读

从输入顺箭头读到主干，找回到主干的回路，再看通往扩散与置信度模块的分支。回路重复使用表示，分支可以消费同一份结果。图中框的个数并不等于前向调用次数。 [原段 G069](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G071 · 图 2 的颜色区分数据类型

图例把输入、内部激活和输出分别标成黄、蓝、绿。球体指坐标。关系张量即使画成方块，也没有可以直接读出的空间方向。要回答“相距多少 Å”，应查坐标，或明确所读的是预测距离分布。 [原段 G071](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G073 · 弱化 MSA 依赖之后，哪些证据仍有用

AF3 先让较轻的 MSA 模块更新成对信息，再由 Pairformer 处理 single 和 pair 表示。跨链共进化弱时，模型可以更多利用其他线索。蛋白链自身仍可能从深比对获益。关掉 MSA 会同时改变多种特征，不能据一次结果断言它无用。 [原段 G073](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G075 · 直接生成原子坐标改变了什么

AF2 也会输出原子坐标，但中间通过残基刚体框架和扭转角构建。AF3 直接处理原子位置，较容易容纳不遵循氨基酸骨架的小分子。灵活性也带来额外检查义务，尤其是局部键几何和手性。 [原段 G075](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G077 · 为什么同一个输入可以产生多份结构

扩散去噪学习的是给定条件下可能出现的结构。不同随机起点可以产生不同布局。训练数据偏向 PDB 中可解析的状态，因此五份预测中某一构象出现四次，仍不能推出它在溶液中的占比为 80%。 [原段 G077](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G078 · 训练时加噪，推理时逐步去噪

教学简式可写成 xσ = x₀ + σε，ε 为随机噪声，σ 控制扰动尺度。训练样本有干净坐标可对照，模型学习从不同 σ 的输入估计它们。推理时从噪声出发反复更新。一次训练监督不要求把完整采样轨迹都展开反传。 [原段 G078](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G079 · 序列是条件，坐标提供监督

模型还接收原子身份、连接关系、主干表示和噪声水平。序列说明“给定什么”，干净坐标说明训练时“朝哪里修正”。把两者都叫标签，容易误以为只凭序列就能定义坐标误差，或认为预测时还必须先有真实结构。 [原段 G079](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G081 · 为什么不把所有原子都做成 token

若表示长度翻倍，成对位置数变成四倍。假设每个蛋白残基平均有八个需建模的原子，全部改为原子级 token 会让成对位置数约增至 64 倍。混合粒度把主要计算留在较短的序列上，原子信息仍进入局部模块。 [原段 G081](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G083 · 标准氨基酸按残基占位

一条 76 残基、无修饰的蛋白链有 76 个标准 token。长侧链和短侧链各占一个，但原子数量不同。因此 PAE 可有 76 行，逐原子 pLDDT 则通常远多于 76 项。 [原段 G083](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ 第 41–48 行](https://alphafoldserver.com/faq)

### G085 · 标准核苷酸按碱基位置计数

一段 12 碱基对的标准双链 DNA 含有两条各 12 个核苷酸的链，共 24 个 token。所谓“一对”描述互补关系，不会合并两个序列位置。修饰后再按相应规则重算。 [原段 G085](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ 第 41–48 行](https://alphafoldserver.com/faq)

### G087 · 一个配体可以占据多行

若输入表示中有 20 个参与建模的配体原子，PAE 就为该配体保留 20 个 token 位置。对比两个模型时应先核对原子集合和顺序，不能把所有配体默认压成一格。 [原段 G087](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ 第 41–48 行](https://alphafoldserver.com/faq)

### G089 · 离子数量与电荷分开计

单原子二价离子占一个 token，两个此类离子占两个。价态描述化学身份，不会把计数翻倍。孤立离子难以独自定义三维方向，某些需要局部参考框架的分数可能缺失。 [原段 G089](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ 第 41–48 行](https://alphafoldserver.com/faq)

### G091 · 修饰替换整个位点，糖链另计

普通修饰若使一个标准位点改用 k 个原子 token，净增加 k−1。糖基化是 FAQ 明列的例外，原来的连接残基保留一个 token，额外加糖链各原子。只算新增基团会低估一般修饰的长度。 [原段 G091](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ 第 47–48 行](https://alphafoldserver.com/faq)

### G093 · 把 120 个 token 真正拆成矩阵

100 个标准残基与 20 个配体原子合成 120 个 token。PAE 的 14,400 个位置可拆成蛋白内部 10,000、配体内部 400、两个跨组分块各 2,000。两块方向相反，分别回答固定谁、观察谁，不能无条件取其中一块代替另一块。 [原段 G093](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G095 · 论文和公开代码各能证明什么

[论文与补充材料](https://doi.org/10.1038/s41586-024-07487-w)解释训练方案，[公开推理代码](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/model.py#L288-L340)可核对回收次数与输出顺序。公开推理循环本身不能证明托管服务实时配置，也无法代替训练反向图。 [原段 G095](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

## G098 · 输入要记身份，输出要记层级

一份可靠记录至少保留体系与化学身份、MSA 和模板来源、实际 seed、所有候选与各自的指标。只存排名第一的坐标，事后很难解释一次差异来自输入、随机性还是排序。 [原段 G098](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G100 · SMILES、CCD 与序列分别承载什么

序列描述聚合物顺序，SMILES 描述分子图，CCD 代码引用[化学组分字典](https://www.wwpdb.org/data/ccd)中的指定条目。[本地 AF3](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/docs/input.md)的配体表达范围与 Server 表单不同。看到论文支持 SMILES 时，仍要核对所用入口。 [原段 G100](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ 第 65–83 行](https://alphafoldserver.com/faq)

### G101 · MSA 和模板提供两种不同的先验

蛋白和 RNA 可以使用序列比对。蛋白模板还提供某个已知结构及其与查询序列的对应。改变模板可能偏向另一种构象，但同源信号也会影响预测。若想解释差异，先保持 seed 和 MSA 不变，单独核对模板条件。 [原段 G101](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ 第 86–103 行](https://alphafoldserver.com/faq)

### G102 · seed 如何改变推理轨迹

seed 初始化伪随机数流。[公开 AF3 的主干](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/model.py#L288-L325)每轮分出子键，[MSA 模块](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/evoformer.py#L217-L222)打乱并截取已有行。换 seed 可能同时改变主干所见证据和扩散噪声。比对很浅时，被选中的行集合也可能完全相同。 [原段 G102](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ 第 157–161 行](https://alphafoldserver.com/faq)

### G103 · 旧版发布预告如何更新

Guide 把 2024 年底的发布写成计划。现在[官方代码仓库](https://github.com/google-deepmind/alphafold3)提供推理实现，参数另行申请。FAQ 也扩展了有效 CCD 配体的输入范围。托管网页、推理代码和权重仍是三个不同的获取与使用入口。 [原段 G103](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ 第 193–195、214–216 行](https://alphafoldserver.com/faq)

### G104 · 一份主干表示为何能生成五个候选

公开实现的主干结束后，[采样器](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/network/diffusion_head.py#L359-L380)给不同样本分配随机初值和子键。五个样本共享结构条件，保留各自的原子位置和置信度。下载五个 mmCIF 不能推出主干独立跑了五组 seed。 [原段 G104](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ 第 117–123 行](https://alphafoldserver.com/faq)

### G105 · 先判断指标属于哪个对象

一个标量可描述整个复合物，一张矩阵可能按链或 token 编号，一个向量可能按原子编号。若两个文件各有 120 项，仍需根据字段语义确认能否逐项相减。长度相等并不足以建立对应。 [原段 G105](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ 第 125–147 行](https://alphafoldserver.com/faq)

### G106 · 局部有多可信

pLDDT 预测原子相对周围聚合物的局部几何可靠性。若两个结构域内部都很可靠，两个域之间的朝向仍可能变化。问题涉及域间位置时，下一步要查 PAE 的跨域块。 [原段 G106](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ 第 109 行](https://alphafoldserver.com/faq)

### G107 · 相对位置有多可信

PAE 估计把一个位置的局部坐标系对齐后，另一个位置还会偏离多少。若一条柔性连接让远端域小幅摆动，远端的预计误差可达数 Å，即使该域本身折叠很稳定。 [原段 G107](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ 第 110 行](https://alphafoldserver.com/faq)

### G108 · 整体轮廓有多可信

pTM 汇总模型对整体折叠的判断。长链上的大量高置信位置可能使整体分数较好，而小组分的放置仍不确定。若关注短链，应把整体系分数和该链相关的误差块并列查看。 [原段 G108](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ 第 111 行](https://alphafoldserver.com/faq)

### G109 · 跨链定位有多可信

ipTM 对跨链关系汇总。一个由三条链组成的复合物有三个无序链对，各对可靠性可能很不一样。整体 ipTM 无法告诉你究竟是哪一对贡献了好分数，更无法换算为结合常数。 [原段 G109](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ 第 111 行](https://alphafoldserver.com/faq)

### G110 · 把整体判断收窄到目标链对

比较链 A 自身折叠，查看 `chain_ptm`。要判断 A 与 C 的相对位置，查 `chain_pair_iptm` 对应的非对角元。链对矩阵的对角元有别的定义，不能把对角元最大值当作最佳界面。 [原段 G110](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ 第 136–139 行](https://alphafoldserver.com/faq)

## G112 · 独立验证要先核对公平性

把每项研究拆成评测对象、参照、采样预算与成功标准。专用工具可能获得额外先验，评估者也可能用真值选择候选。两种情况都会改变“模型更好”的含义。 [原段 G112](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G114 · 如何阅读早期预印本

这一段的时间截面是 2024 年 7 月。当时 AF3 发布不久，外部研究数量有限。今天可以用 [FoldBench](https://doi.org/10.1038/s41467-025-67127-3) 等后续评估补充，但应分别标注各自的数据集、模型版本和发表阶段，避免把不同年份的实验拼成同一轮竞赛。 [原段 G114](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G115 · 金属位置吻合后仍要检查配位

[Dürr 和 Rothlisberger 的早期研究](https://doi.org/10.1101/2024.05.28.596236)讨论金属与蛋白的结构预测。中心位置误差小，周围配位原子仍可能选错。评价时另查配位数、距离与元素身份。结构分数不能直接判定氧化态或金属占有率。 [原段 G115](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G116 · 当一种方法有 1,000 个候选，另一种只有 5 个

[Wu 等人的早期研究](https://doi.org/10.1101/2024.05.21.595215)比较特定 TCR 复合物。Guide 列出的 AF2.3 预算为 25 或 200 个，TCRmodel2 为 1,000 个，AF3 为 1 个 seed 下 5 个。候选多会增加遇到好解的机会，但排序能否识别它是第二个问题。比较时分别报告固定预算的首选和事后最佳。 [原段 G116](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G117 · 正确位置也可能来自错误归因

[Masters 等人的反事实研究](https://doi.org/10.1101/2024.06.03.597219)指出，在局部化学依据发生变化后，模型仍可能沿用常见配体位置。这提示整体折叠先验可与局部证据冲突。某张结构像历史条目，不能单独证明模型已经掌握相互作用能。 [原段 G117](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G118 · 结构信息能否帮助自由能估计

[Lu 等人的 SKEMPI 分析](https://doi.org/10.1101/2024.05.25.595871)检验了结构相关信息对另一项预测的帮助。辅助特征有用，与 AF3 直接输出结合自由能，是两种不同的主张。若研究对象是 ΔΔG，就要单列实验标签、单位、测试拆分和误差。 [原段 G118](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

## G120 · 哪些失误会被漂亮的结构图掩盖

以下分辨四类问题。模型选错构象，给低约束区域补出规则结构，弄反立体化学，或让两条链占据同一空间。每一类都需要独立证据，无法靠一个排名分数全部排除。 [原段 G120](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G122 · 分子类型更多，可信度校准也更复杂

训练集中常见的蛋白片段与罕见修饰得到的统计支持不同。假设两类对象都给出 85 分，应分别检查各自验证集上这个分数段的真实误差。少见体系不宜直接套用蛋白主链的经验。 [原段 G122](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ 第 183–185 行](https://alphafoldserver.com/faq)

### G124 · 为什么多次预测不能拼成动力学轨迹

每份候选是一套静态坐标。样本 0 和样本 1 之间没有定义物理时间间隔，扩散步的顺序也没有动力学含义。换 seed 或 MSA 可能增加结构多样性，但无法据候选频率推断平衡布居、自由能差或转变速率。 [原段 G124](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G126 · 同一构象同时出现在有配体和无配体预测中

Guide 援引论文中的 E3 泛素连接酶例子。若已知实验状态随配体有开闭区别，而模型两次都给闭态，关键错误在于没有响应条件改变。只看其中一次与闭态参考的整体吻合会漏掉这个失败。该个例不能概括所有 E3。 [原段 G126](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G128 · 增加种子数能帮助哪些问题

孤儿蛋白缺少近缘序列，多跑几次不会创造新的同源证据。某些抗体基准却观察到扩展到很多 seed 时，首选结果仍有改善。区分搜索是否覆盖、排序是否识别、单位成本是否值得。论文中的 1,000 个 seed 是研究规模，不能作为普遍处方。 [原段 G128](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ 第 185 行](https://alphafoldserver.com/faq)

### G130 · 低置信度的规则螺旋仍值得怀疑

AF3 有时给无序区画出外观规整的螺旋。若该段 pLDDT 远低于 50，且多个候选间朝向或二级结构变化大，就应把它标作不确定。低分也可能来自信息不足，不能仅凭颜色就给出实验性无序注释。 [原段 G130](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ 第 181–189 行](https://alphafoldserver.com/faq)

### G132 · 4.4% 这个数字的分母是什么

Guide 的 4.4% 指当时 PoseBusters 评估中的手性违规率。镜像结构可以保留许多两两距离，却改变立体中心的取向，因此原子距离对得上仍要查立体化学。不要把该比例当成任意新配体的个体风险。 [原段 G132](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ 第 191 行](https://alphafoldserver.com/faq)

### G134 · 大体系里的碰撞如何解读

旧 Guide 对超大复合物描述为少见，新 FAQ 特别指出严重重叠集中见于核酸超过 100 个核苷酸、总残基数超过 2,000 的某些蛋白–核酸体系。一个讲总体频率，一个讲病例分布，分母和计数单位也不同。应核对每条链是否各占独立空间。 [原段 G134](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ 第 187 行](https://alphafoldserver.com/faq)

## G136 · 在 AF2 和 AF3 之间选择

先排除输入表达不了、授权范围不符或缺少可用资源的方案。剩余方案再比较相同任务下的可靠性和成本。这个顺序可以避免为了迁就某个模型而悄悄改掉研究问题。 [原段 G136](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G138 · 从总体表现回到具体任务

若研究对象只包含蛋白，已有 AF2 对照可帮助解释模型切换带来的变化。加入核酸或配体后，AF3 能原生表示更多成分。Guide 的总体优势表述不能保证每一条序列上都更准。 [原段 G138](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ 第 177–185 行](https://alphafoldserver.com/faq)

### G140 · 四份授权文件各管什么

[AF2 仓库](https://github.com/google-deepmind/alphafold)的 Apache 2.0 适用于其代码，参数与数据另查相应条款。[AF3 仓库](https://github.com/google-deepmind/alphafold3)另列代码及参数条件。使用 Server 还要核对[服务条款](https://alphafoldserver.com/terms)和[输出条款](https://alphafoldserver.com/output-terms)，不能用其中一份覆盖全部对象。 [原段 G140](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ 第 197–202 行](https://alphafoldserver.com/faq)

### G142 · 输出在后续工作中能否复用

FAQ 指出 Server 输出限非商业用途，并对接入 docking、screening 工具及训练生物分子结构预测技术设有限制。把坐标格式从 CIF 转为 PDB 不会改变来源。进入下游前，按实际用途和获取途径核对最新书面条款。 [原段 G142](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3) · [FAQ 第 197–202 行](https://alphafoldserver.com/faq)

### G144 · 为什么本地历史流程仍有价值

一个规模较大的蛋白研究可能依赖既有数据库、作业队列、失败重试和标准输出格式。本地流程允许记录这些环节的版本与成本。换用托管服务后，并发和配额由服务管理，不能把浏览器响应时间直接当成 GPU 用时。 [原段 G144](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G146 · 增加非聚合物会改变假设

若实验样本明确含有稳定结构的离子，遗漏它会改变输入环境。加入后置信度变化，只能说明模型对这个条件敏感。不要从许多任意添加的组分中挑最高分，再反过来宣称样本必然含有该组分。 [原段 G146](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

### G148 · 对维护承诺应保存哪些信息

Guide 中持续支持 AF2 是发布方当时的表态。复现旧研究时仍要锁定代码提交、参数版本、数据库日期和运行配置。即使同名项目继续维护，默认值和依赖版本也可能发生变化。 [原段 G148](https://alphafoldserver.com/guides#section-1:-introducing-alphafold-3)

## G150 · 第二章　让网页请求准确表达你的问题

用一个 76 残基的公开单链例子贯穿下面的操作。先确认一条链、一个拷贝和默认检索设置，再看哪里可以改变条件。文中数字用于解释表单和结果归档，没有在外部服务提交任务。 [原段 G150](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G152 · 先区分三个决定

能否把某个体系填进表单、是否可以上传这份数据、结果能否按预期使用，需要分别判断。输入校验通过只解决第一项。 [原段 G152](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G154 · 服务负责哪些环节

浏览器收集实体、修饰和统计条件，服务端组织检索、推理和排序。使用者仍要确认体系的生物学身份，并检查所获证据。一个显示为完成的任务只能说明处理流程走到了输出阶段。 [原段 G154](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G156 · 从预览到下载怎样核对

预览里核对组分，历史记录里核对作业状态，下载包中核对实际输入与每个结果的编号。三个位置检查的是不同事实。只看最后一张三维图无法确认当时是否用了指定模板。 [原段 G156](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G158 · 网页入口省掉了哪些成本

[AlphaFold Server](https://alphafoldserver.com/)承担计算环境、权重和数据库维护。浏览器能看到结果，并不代表本机安装了模型。记录性能时应区分用户等待时长与设备执行时间。 [原段 G158](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G159 · 何时需要查服务限制

即使一个化学实体能被 AF3 架构表示，网页的字典、表单规则或数据使用约定仍可能限制请求。把“当前入口不接受”如实记为输入限制，避免将其统计成模型预测失败。 [原段 G159](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 193–202 行](https://alphafoldserver.com/faq)

### G160 · 高级功能解决的是可复查性

把任务描述保存在 JSON 中，可以逐字段比较两个请求是否只差 seed。若两者使用自动检索，仍要核对实际返回的 A3M 与模板。相同的表单文本未必锁定了所有输入证据。 [原段 G160](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 163–175、270–288 行](https://alphafoldserver.com/faq)

## G162 · 从实体清单读懂一个复合物

“实体”描述组分的身份与序列，“拷贝”描述这种组分出现几次。一个双拷贝蛋白实体可以产生两条物理链，链编号和实体编号由此分开。 [原段 G162](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G164 · 联合建模如何改变问题

把蛋白和核酸写入同一个作业，两者相对位置就成为模型要回答的问题。分开做两个单体预测只能比较各自折叠，两个独立坐标系的空间原点没有共同物理意义。 [原段 G164](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G166 · 图 3 先数实体，再看类型

在输入界面的图例里按列核对类型、内容、数量。类别选对了但拷贝数错了，模型依旧会为另一个体系生成结构。预览中的 token 总数是发现重复粘贴的一个线索。 [原段 G166](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G168 · 图 3 的蛋白、DNA 和两类离子

图注中的钙和钠有独立化学身份。核对时把 DNA 的两条链与每种离子的拷贝分别列出。即使电荷合计相同，将两颗一价离子换作一颗二价离子也改变了化学体系和原子数。 [原段 G168](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G170 · 登录与免费计算的边界

网页通过 Google 账户管理作业和配额。免费使用仍涉及把请求发送给外部服务。教学可选公开例子，包含未公开序列的请求则要先核对所在机构的授权和当前隐私条件。 [原段 G170](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 218–222 行](https://alphafoldserver.com/faq)

### G171 · 按项目用途判断资格

Guide 列出个人、高校、科研机构和其他非商业场景。判断时还要看委托关系和后续用途。使用学校账号并不能替商业委托研究自动取得授权。以[当前服务条款](https://alphafoldserver.com/terms)为准。 [原段 G171](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 197–202 行](https://alphafoldserver.com/faq)

### G172 · 把可用组分看作几种输入方式

先分聚合物、独立化学实体和附着在聚合物上的修饰。三者分别要求序列、化学身份或附着位点。把附着修饰当游离分子填入会丢失连接关系。 [原段 G172](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 2–37 行](https://alphafoldserver.com/faq)

### G173 · 蛋白输入要明确构建体范围

链序列定义模型实际接收的残基。公开条目的全长前体和实验结构中的成熟片段可能长度不同。比较前先保存两者的编号对应，避免把构建体差异算成结构误差。 [原段 G173](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 58 行](https://alphafoldserver.com/faq)

### G174 · DNA 的一条记录对应一条链

如果研究对象是一段双螺旋，通常要有两条方向正确的 DNA 实体。仅在名字里写“双链”不会补出互补链，只有预览列出的实体才参与请求。 [原段 G174](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 59 行](https://alphafoldserver.com/faq)

### G175 · RNA 与 DNA 的差别不止一个字母

RNA 的核糖与 DNA 的脱氧核糖有不同的原子组成。一个只含 A、C、G 的短片段无法单靠字母判定分子类型。即使输入校验通过，仍要检查类型。 [原段 G175](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 60 行](https://alphafoldserver.com/faq)

### G176 · 配体要核对到字典项

常用菜单包含 ATP 等化合物。新版 FAQ 还允许直接填写受支持字典中的有效配体 CCD 代码。应核对字典记录的化学结构和立体身份，不能根据俗名相近就把不同组分当成同一个。 [原段 G176](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 34、65–83、195 行](https://alphafoldserver.com/faq)

### G177 · 离子字段定义了哪些信息

例如 `MG` 与 `ZN` 在字典中是不同组分，Cl⁻ 是氯离子。份数通过 count 表示，化学身份由服务支持的条目决定。不能靠改变 count 表达不同氧化态。 [原段 G177](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 10、195 行](https://alphafoldserver.com/faq)

### G178 · 翻译后修饰必须落到具体残基

“这条蛋白有磷酸化”仍缺位置和对应链。若实验序列缺失起始片段，文献中的绝对编号可能不同于输入序列位置。先建立对应，再核查该位点是否属于可修饰残基。 [原段 G178](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 11–23 行](https://alphafoldserver.com/faq)

### G179 · 糖基化既有位点也有分支

FAQ 用树形表达糖链，当前上限为八个糖残基，每个节点最多两个下游连接。MAN 和 BMA 区分不同异构体。服务会按统计常见位置推断某些糖苷键，无法指定所有键端点。需要精确连接时须单独核验。 [原段 G179](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 228–252 行](https://alphafoldserver.com/faq)

### G180 · 核酸化学修饰要与单链身份绑定

同一位置的甲基化与未修饰碱基具有不同的原子环境。双链体系中，修饰应归到具体链和该链的输入位置。互补关系只规定碱基配对，不能推断两边都同样修饰。 [原段 G180](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 24–33 行](https://alphafoldserver.com/faq)

### G181 · “尝试所有相互作用”并不保证每对都接触

将 A、B、C 放入一个作业后，网络可以同时表达 A–B、A–C 和 B–C 的空间关系。A 与 C 也可能只通过 B 间接定位。讨论直接接触时还要查坐标、界面误差和外部证据。 [原段 G181](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 37 行](https://alphafoldserver.com/faq)

### G182 · 为什么服务按总 token 设上限

FAQ 上限为每个作业 5,000 tokens。仅一张完整 token 对矩阵就有 2,500 万格，若每格一个 float32，约为 100 MB，尚未计算通道、临时张量或批次。这个估算解释增长趋势，不能用来推断服务显存。 [原段 G182](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 39–48 行](https://alphafoldserver.com/faq)

### G183 · 拷贝数要乘进聚合物预算

76 个标准残基的蛋白有两份，另有一条 20 核苷酸的未修饰 RNA，则基本预算为 2 × 76 + 20 = 172。重复实体即使能共享某些检索结果，在结构中仍占据不同的位置。 [原段 G183](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 43–44 行](https://alphafoldserver.com/faq)

### G184 · 非聚合物与修饰如何加总

沿用 172 的例子，加一个按 12 个原子计的配体和一个单原子离子，共 185。若仅一条蛋白的一个位点另改作 9 个原子 token，则总数为 185−1+9=193。糖基化另按增加的糖原子计，最终以服务预览为准。 [原段 G184](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 45–48 行](https://alphafoldserver.com/faq)

### G185 · 最短链和最长作业是两个约束

每条蛋白、DNA 或 RNA 至少需要四个残基或核苷酸。总长度足够，也不能让一条三残基链满足这个条件。四残基链虽然能通过长度检查，短链的 pTM 仍需谨慎解释。 [原段 G185](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 50、266–268 行](https://alphafoldserver.com/faq)

## G187 · 有三类限制不能混淆

配额是服务容量问题，输入类型是接口能力问题，使用条款决定允许的用途。即使队列空闲，也无法借此推断某个分子类型已支持，或某种后续用途已经获准。 [原段 G187](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G189 · 分享结果时还需要保留什么

按 FAQ，输出可在[输出条款](https://alphafoldserver.com/output-terms)许可范围内分享、发表或改编，并应注明后续适用的限制和修改。若只展示裁剪后的图，说明所选候选、删除的链与处理方式。公开可见并不会取消用途限制。 [原段 G189](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 197–202 行](https://alphafoldserver.com/faq)

### G190 · 哪一条旧限制已经改变

旧版 Guide 把配体也限于菜单。新版 FAQ 允许输入其所用 2024-10-28 版 CCD 中的有效配体代码。离子和修饰仍受支持列表约束。服务未预测水和氢，不能把未见水的位置解释成没有水参与。 [原段 G190](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 65–83、193–195 行](https://alphafoldserver.com/faq)

### G191 · 有没有膜平面这个输入

Server 没有显式膜平面。Guide 提到的脂质尝试属于经验报告，不能等同于有双层、取向、离子梯度及溶剂环境的物理模型。仅凭坐标的上下方向，无法判断哪侧在细胞内。 [原段 G191](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 195 行](https://alphafoldserver.com/faq)

### G192 · 每天究竟能运行多少个任务

旧 Guide 写每天 20 次，新 FAQ 写每天 30 次。一次作业产生多个候选，配额计量单位依旧是作业。若当天剩余额度不足，可先保存草稿。刷新时点以当前账户显示为准，旧文中的时区不宜写死。 [原段 G192](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 52–54 行](https://alphafoldserver.com/faq)

### G193 · 能否自定义 MSA 与模板

新版支持按蛋白链提供 A3M 和模板。任一种自定义 MSA 都会停止该链的自动检索，遗漏的另一类比对可能为空，甚至影响别的链配对。自定义模板则要同时给单链 mmCIF 和对应关系。调整这些条件后要保留原来的默认对照。 [原段 G193](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 86–103、292–318 行](https://alphafoldserver.com/faq)

### G194 · 托管服务继承了什么误差

网页代管软件环境和计算资源，但不能消除模型自身的几何错误。高置信候选仍可能有配体手性偏差，复杂体系还要检查链重叠。遇到这些情况时，先标出不可靠部分，再讨论其余结果。 [原段 G194](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 183–191 行](https://alphafoldserver.com/faq)

### G195 · 变化中的服务如何留档

保留请求日期、可见版本、FAQ 快照标识和下载包。假设一年前的脚本依赖配体菜单白名单，今天仍按旧规则过滤就会误删有效请求。年度复核应优先检查接口和条款变化。 [原段 G195](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G196 · 从发布预告走到公开推理实现

[官方 AF3 仓库](https://github.com/google-deepmind/alphafold3)已提供本地推理源码，受训参数另行申请。查看到源代码并不意味着取得权重，也不意味着获得从数据到预训练的全部流程。研究训练时需要独立核对训练实现的来源。 [原段 G196](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 214–216 行](https://alphafoldserver.com/faq)

## G198 · 从编辑区到历史记录

下面沿一个作业的生命周期阅读。每次操作先问它改变的是实体、草稿还是已提交任务。编辑一条链、复制整份请求和重命名已完成记录，产生的结果完全不同。 [原段 G198](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G200 · 如何利用官方演示视频

[演示视频](https://www.youtube.com/watch?v=9ufplEgtq8w)适合定位输入、预览、历史和结果几个界面。视频拍摄后菜单可能改名。将功能对应到当前页面时，以实际预览中的实体和请求字段确认，不靠旧截图中的像素位置。 [原段 G200](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G201 · 先核对最小输入

以公开的 76 残基泛素教学例子为例，先检查类型为 protein、长度 76、拷贝 1，未额外指定配体。若预览已显示两条链，先排查重复粘贴，避免把输入问题带到输出评价。 [原段 G201](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G202 · 蛋白 FASTA 中的标题和字母

FASTA 中 `>` 开头的一行描述记录，后续才是序列。Guide 要求 20 种标准氨基酸代码，B、J、O、U、X、Z 等不可直接沿用。遇到未知位置先追溯原始记录。任何替换都改变了假设，须注明。 [原段 G202](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 58、149–155 行](https://alphafoldserver.com/faq)

### G203 · DNA 为什么要统一写成 5′ 到 3′

位置编号跟着输入方向走。教学例子 5′-AAGC-3′ 的逐位互补若按同一方向输出，还要反转次序，得到 5′-GCTT-3′。输入字母只用 A、C、G、T。把互补链的方向写反会改变序列本身。 [原段 G203](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 59 行](https://alphafoldserver.com/faq)

### G204 · RNA 的 U 如何影响类型判断

RNA 使用 A、C、G、U，也沿 5′ 到 3′ 输入。文献中的编码 DNA 和转录产物可能具有不同的边界与加工状态。仅把字母 T 全部替成 U，不能证明所得序列就是所需成熟 RNA。 [原段 G204](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 60 行](https://alphafoldserver.com/faq)

### G205 · 列表之外的配体如何检查

新版表单有 CCD Code 输入，代码为 1–5 位字母或数字，不区分大小写。FAQ 例子用 `STI`，每种配体最多 50 份且仍受总 token 限制。较早的 Server JSON 示例又有 `CCD_ATP` 一类写法，不能凭一条旧示例机械添加前缀。 [原段 G205](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 61–70、75–83 行](https://alphafoldserver.com/faq)

### G206 · 何时可以用 count

两份序列和修饰都相同的蛋白可以用一个实体写 `count=2`。若两份化学状态不同，应逐份检查它们的身份。把相同条目粘贴两次再设为双拷贝，实际会要求四份。 [原段 G206](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G207 · 多记录 FASTA 自动识别后的复核

粘贴后比较三个数，原始记录数、网页实体数以及展开拷贝后的链数。多条记录自动拆分能减少录入工作，但只含 A、C、G 的短串可能有多种合理解释。应逐条核对类型和方向。 [原段 G207](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G208 · 两个三点菜单的作用域

输入行右侧的菜单作用于当前实体，历史列表中的菜单作用于整个作业。若想修改一条链，先确认当前行的类型和序列，再展开菜单。不同实体可见的选项也会变化。 [原段 G208](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G209 · 删除一个实体会连带改变什么

删除双拷贝实体可能使两条链同时消失。若后续分析按 A、B、C 的排列提取 PAE，删除前一条链还可能改变后续索引。保存原请求并为修改后的版本重新核对链映射。 [原段 G209](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G210 · 蛋白修饰为何会锁住序列

修饰与序列位置绑定。前面增删一个残基会让后续位置整体偏移。Guide 描述保存 PTM 后锁定序列，因而应先校正构建体，再选择位点和允许的修饰并保存。若每个拷贝修饰不同，还要核对实体拆分。 [原段 G210](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 11–23、228–252 行](https://alphafoldserver.com/faq)

### G211 · 核酸修饰位置怎样复查

每条核酸链保留一份自己的位置表。一个碱基位点需要同时能追溯到输入序号、原始碱基和目标化学身份。修饰字段与模板映射的索引约定可能不同，不能先统一减一再填所有字段。 [原段 G211](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 24–33 行](https://alphafoldserver.com/faq)

### G212 · 为什么双链核酸要保留独立实体

两条互补链可以有不同的化学修饰，甚至存在不完全互补或悬垂端。分开描述身份与方向才能表达这些差别。两份同一序列只在特定情况下才与一对反向互补链相同。 [原段 G212](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G213 · 反向互补按钮做了哪两件事

DNA 的 Reverse complement 既替换互补碱基，又逆转顺序，生成一条独立实体。用前面的 AAGC 例子核对结果应为 GCTT。若实验双链有突出端，自动生成的整段互补序列仍需与实验构建体核对。 [原段 G213](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 59 行](https://alphafoldserver.com/faq)

### G215 · 图 4 的核对重点

回到输入界面，确认生成的第二条 DNA 作为新行出现，原来的第一条没有被覆盖。再分别检查方向、长度与拷贝数。两行显示正确只能证明输入被描述清楚，尚未评价双螺旋结构。 [原段 G215](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G217 · 输入顺序与输出链序可能不同

拖动实体可让预览更易阅读。Guide 提醒 Server 可能把配体与离子排在后面。解析结果时按实际输出的链 ID、分子身份和原子映射匹配，不能把“输入第 3 行”永久视作“输出链 C”，也不必把一种导出顺序推广到全部 mmCIF。 [原段 G217](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G219 · Clear 清空的是当前编辑内容

清空前先确认是否有尚未保存的序列、位点或配置。若要从另一份任务开始，保留旧草稿有助于以后比较。清空编辑区本身不能作为删除服务历史记录的证明。 [原段 G219](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G221 · 草稿、运行中和已完成怎样区分

草稿保存的是输入，运行中说明已经提交，已完成才有结果。History 的筛选器可按状态找到目标。建议名称中包含对象与版本，但仍以下载包里实际生效的配置为准。 [原段 G221](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 163–167 行](https://alphafoldserver.com/faq)

### G223 · 提交前的最后一次核对

在 Continue and preview job 中确认拷贝、修饰、任务名和剩余额度。若标题写了 seed 101，还要关闭自动选择并真正填入 101。点 Confirm and submit job 才会消耗作业额度。随后保存任务标识，避免把同名任务混在一起。 [原段 G223](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 157–161 行](https://alphafoldserver.com/faq)

### G226 · 图 5 为什么值得单独看

把 History 视为状态表。逐行核对作业名、时间和状态图标，比猜测列表先后更可靠。若启用了筛选，某行不见了可能只是当前过滤条件不包含它。 [原段 G226](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G228 · 从一行运行中和多行完成能推断什么

图注中的首行仍在运行，其余已完成。这个瞬间可以证明作业处于不同阶段，却无法计算服务并发上限或平均吞吐。计算排队时间还需要每次提交、开始与结束的时间戳。 [原段 G228](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G230 · 怎样读几分钟的耗时估计

旧 Guide 给出 1,000 tokens 约 3–6 分钟、3,600 tokens 约 6–8 分钟的例子。用户等待时间包含排队、检索、模型执行与整理结果。两组区间不足以反推网络的复杂度，也不能当成今天的服务承诺。 [原段 G230](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G232 · History 菜单的四种操作

先用任务标识确认选中哪一行。删除和重命名改变记录管理，查看和下载读取结果，克隆则生成可再次编辑的输入。要重跑时应保存新旧作业的关联，避免把操作次数当成独立实验次数。 [原段 G232](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G233 · 删除记录前保存哪些证据

在允许留存的范围内，先确认原始包、请求和实际 seed 已归档。删除历史中的某一行会失去方便的回查入口。服务端完整的数据保留政策需另查隐私条款，不能从界面消失推断全部副本已清除。 [原段 G233](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G234 · 重命名会不会改变结果

名称便于人检索，但不应代替任务 ID。若把已完成任务改名为“seed202”，已生成坐标及其随机种子不会随标题改变。用请求文件核实实际值。 [原段 G234](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G235 · 何时看网页，何时下载

网页适合先判断主体是否完整和置信度分布。若需要解释排名靠后的候选、逐原子数值或具体链对，应下载 ZIP。第一名的截图不足以重建其余候选。 [原段 G235](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 117–127 行](https://alphafoldserver.com/faq)

### G236 · 克隆保留哪些信息

Clone and reuse 复制请求以便编辑。FAQ 提醒克隆时 seed 默认回到自动选择。若问题是复查旧结果，检查原 seed 是否已重新指定。若问题是看随机变异，保存每次实际 seed 并注明其他输入是否一致。 [原段 G236](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 157–175 行](https://alphafoldserver.com/faq)

### G238 · 失败后先区分错误原因

Guide 引用过低于 0.1% 的历史失败比例，不能据此预测某一批输入的失败率。保存错误、任务 ID 和时间。临时系统故障可按服务提示处理，明确的序列限制须遵守服务政策。汇总结果时把失败保留在分母内。 [原段 G238](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G239 · 结果页默认让你看到什么

进入详情后先确定当前展示的是哪一名候选，再把三维图、矩阵、摘要和输入逐项对应。若页面只展示第一名，就不能从这一张图判断结果是否稳定。 [原段 G239](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 117–123 行](https://alphafoldserver.com/faq)

### G240 · 骨架着色回答局部可靠性

在 Mol* 中先观察低置信区域落在柔性尾部还是研究界面，再换成按链着色辨认参与者。切换着色只是改变解释方式，不会重新计算结构。骨架图也可能掩盖侧链的不确定性。 [原段 G240](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 258–260 行](https://alphafoldserver.com/faq)

### G241 · PAE 图怎样联动三维结构

FAQ 说明横轴代表对齐参考，选中后显示橙色，纵轴为被评分区域，显示绿色，重叠部分为洋红色。黑线分隔链或实体。拖选跨链块核对实际选中的结构，单击可清除选择。矩阵颜色是预计误差，不是物理距离。 [原段 G241](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 262–264 行](https://alphafoldserver.com/faq)

### G242 · 总体 pTM 先解决哪个问题

先看整个结构的折叠与排列是否得到足够支持。若 pTM 偏低，再检查长无序尾是否主导分数。直接否定所有结构域会丢掉局部可能仍可靠的部分。 [原段 G242](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 111 行](https://alphafoldserver.com/faq)

### G243 · ipTM 缺失时如何记录

只有一条链时，没有跨链对可供汇总。用“无适用界面”记录这种情况，填成零会把单链误记为失败的复合物。多链体系还需核查有效参考框架及具体链对。 [原段 G243](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 111、136–139 行](https://alphafoldserver.com/faq)

### G244 · 显示的 seed 是复查时的关键字段

自动分配也会产生实际种子值。把它与任务 ID、请求版本及候选排名一起保存。两份候选都叫 rank 0 时，seed 和任务信息能帮助区分两次独立提交。 [原段 G244](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 157–161 行](https://alphafoldserver.com/faq)

### G245 · 下载与克隆分别保留什么

下载保存这次任务已经生成的结构与分数，克隆生成下一次任务的起点。先保存原始输出再克隆，才能在复算时检查候选是否重排，而不仅是肉眼判断是否相似。 [原段 G245](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 169–175 行](https://alphafoldserver.com/faq)

### G246 · 报告问题时提供哪些信息

从结果页反馈时，FAQ 说明服务会附带对应 job ID。说明复现路径、异常字段和预期行为，可以减少来回沟通。额外附上截图前先检查是否暴露不宜分享的输入。 [原段 G246](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 208–212 行](https://alphafoldserver.com/faq)

### G248 · 图 6 怎样对应同一候选

结果页同时出现分子视图与分数时，先核对对象再看颜色。若刚从另一个作业切换回来，可以用链数和实体身份确认没有读错结果。复查精确数值仍以同编号下载文件为准。 [原段 G248](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G250 · 示例截图能说明什么

样例展示了几类证据在页面上的位置。把截图中的高分抄作新任务的验收阈值没有统计依据。新任务的评估标准应由对象、长度和独立验证数据决定。 [原段 G250](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G252 · 完整结果包比一组坐标多了什么

除坐标、摘要和详细置信度外，FAQ 还说明可下载实际 MSA 与模板材料。没有模板命中时可能没有对应 CIF。应区分“检索过但没有命中”“关闭模板”和“文件缺失”，不能把三者统一归为无模板。 [原段 G252](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 270–288 行](https://alphafoldserver.com/faq)

## G255 · 高级选项如何服务于复查

把手工填写过的输入转成可比较的记录，再考虑自定义 MSA、模板或 seed。任何一次更改都要能追溯到某一项具体条件，否则结果变化很难解释。 [原段 G255](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G257 · 默认设置为何适合作为第一份记录

自动流程减少了填写比对与模板映射的机会成本。首次使用时先保存默认设置实际产生的证据，才能知道自定义版本改了什么。这里的默认值指该次服务配置，不意味着对每个体系都最优。 [原段 G257](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G258 · 哪部分可以自动化

JSON 有利于离线整理输入、核对字段和生成草稿。网页仍控制提交、配额与使用条件。能批量上传草稿，不能据此推断存在公开的无配额作业 API。 [原段 G258](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 163–167 行](https://alphafoldserver.com/faq)

### G259 · Server 的 JSON 与本地 AF3 有什么区别

[Server 格式说明](https://github.com/google-deepmind/alphafold/blob/c77e5d2a8961d1a353632c462914ff0a32a950f6/server/README.md)要求最外层是作业列表，单任务也一样。`dialect` 为 `alphafoldserver`，`modelSeeds` 使用字符串。Guide 早期举过筛选例子，但实际用途须遵从现行服务与输出限制。 [原段 G259](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 163–167、197–202 行](https://alphafoldserver.com/faq)

### G260 · 三个数量限制如何分别核算

每个 JSON 文件最多导入 100 份草稿，历史最多保存 500 份草稿，FAQ 的运行额度为每天 30 个作业。若已有 450 份草稿，存储还剩 50 个位置，不能因为文件上限是 100 就认为一定能放下。 [原段 G260](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 52–54、163–167 行](https://alphafoldserver.com/faq)

### G261 · 从旧请求文件读懂实体结构

解压后寻找名称以 `_job_request.json` 结尾的文件。先检查顶层列表，再读各作业的 `name`、`modelSeeds` 和 `sequences`。按文件里的实际字段保留原始版本。标准 JSON 不允许注释，备注应放在独立说明里。 [原段 G261](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 163–167 行](https://alphafoldserver.com/faq)

### G262 · 导入之后如何判断是否真的运行

上传后先在 Saved draft 中核对数量与内容。导入成功表明请求被接收，真正运行仍需提交并消耗额度。若归档表中只有草稿状态，就不应填入任何推理耗时或预测结果。 [原段 G262](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 163–167 行](https://alphafoldserver.com/faq)

### G265 · 多跑几次的收益到底来自哪里

候选集合变大会提高找到好解的机会，排序器却未必把它放在第一。Guide 举过约 20 个 seed 的经验和扩到 1,000 个 seed 的研究观察。按五份样本计算，前者已有 100 个候选。两者都不能充当普遍最低预算，尤其不能把同一靶点的候选视作独立验证样本。 [原段 G265](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 117–123、183–185 行](https://alphafoldserver.com/faq)

### G267 · 五个 seed 和五个 sample 的区别

Guide 的交互流程按一个作业一个 seed 描述。五次独立 seed 各出五份，共 25 份。若本地配置改为一次 seed 出 25 份，候选数虽相同，主干只形成一组条件。Server JSON 用列表表达 seed，也不等于网页保证一次执行任意多组。 [原段 G267](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 117–123、157–165 行](https://alphafoldserver.com/faq)

### G270 · 图 7 如何确认随机性设置

在确认页找自动选择开关与数值栏。若要复核某次历史作业，应检查数值栏中的实际值，而非把名字中的数字当成控制信号。保存后再与结果包里的数值核对。 [原段 G270](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3)

### G272 · 自动模式适合探索，手动模式便于比较

自动选择让克隆任务有机会走不同随机路径。手动模式按 FAQ 可填 0 到 4,294,967,295 的整数，零也是合法值。程序解析时不要用真假判断把 0 当作“没有填写”。 [原段 G272](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 157–161 行](https://alphafoldserver.com/faq)

### G274 · 相同 seed 为什么仍可能得到不同结果

优先保存原始 ZIP、请求、实际 A3M、模板和映射。FAQ 明示编译优化会影响跨时间复现，还解释了 Server 分片检索与本地整库检索的差异。遇到结果不同，先对照实际输入，再比较排序、坐标和数值容差。共享请求前要确认序列与附加内容可分享。 [原段 G274](https://alphafoldserver.com/guides#section-2:-alphafold-server:-your-gateway-to-alphafold-3) · [FAQ 第 169–175、270–288、320–328 行](https://alphafoldserver.com/faq)

## G276 · 第三章　同一份预测里，坐标和置信度怎样互相核查

结果包的逻辑顺序是先按作业和候选编号配对，再识别原子、token、链和整体系四个层级，最后选择适合问题的指标。顺序颠倒时，最危险的错误往往是把另一份结构的高分贴到当前图上。 [原段 G276](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server)

### G278 · 从观察到可验证的结论

若所有候选都显示一个紧凑主体和位置多变的小结构域，先把观察记下来。随后用局部 pLDDT、跨域 PAE 和候选间差异分别核实。它们互相支持时，仍应注明结论来自预测。 [原段 G278](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server)

### G280 · 先确定想解释哪个对象

评价一条链的折叠可以从链内指标开始。若目标是两条链的相对放置，就要读跨链误差和链对分数。将所有指标放进一个人为加权平均值，反而会抹掉两类问题的区别。 [原段 G280](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server)

### G282 · 置信度需要两种参照

一类参照来自模型自己的不确定性估计，一类来自外部实验结构。没有实验参照时，可以描述模型对哪里有把握、候选间是否一致，不能写成已验证的结构准确率。 [原段 G282](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server)

### G284 · 相同的指标名可能改变粒度

AF2 的残基局部分数在 AF3 中细化到原子，复杂体系还新增了链对层级。若直接合并两种文件，较大侧链会贡献更多原子。即使统计做对了，研究用途的结果仍不构成经过验证的临床依据。 [原段 G284](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 105–115 行](https://alphafoldserver.com/faq)

## G286 · 打开 ZIP 后先做目录

把每个候选整理成三列，坐标、摘要、详细数组。将作业请求和使用条款放到作业层级。这样即使文件名前缀随版本变化，也能查出某份结构是否缺少配套信息。 [原段 G286](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server)

### G288 · 五个候选共享了什么

同一 seed 下五条扩散路径共享输入条件，又有各自的采样噪声。五份候选是研究一个体系的五次生成结果。估计跨体系成功率时，应以独立靶点或预先规定的界面作为分母。 [原段 G288](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 117–119 行](https://alphafoldserver.com/faq)

### G289 · 排名第一为什么可能不符合局部目标

网页按整体系 ranking_score 显示首选。若 A–B 很稳，B–C 却不稳，整体第一未必有最高 B–C 链对分数。应先规定关注哪个界面，并同时保留官方首选与按目标界面挑选的结果。 [原段 G289](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 119–123 行](https://alphafoldserver.com/faq)

### G290 · 按角色清点文件

Guide 描述五份坐标、五份摘要、五份详细数据，加一份请求与一份条款，合计 17 份核心文件。新版 ZIP 还可能有检索证据。不要用“恰好 17 个文件”做唯一完整性检查。 [原段 G290](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 125–147、270–288 行](https://alphafoldserver.com/faq)

### G291 · 坐标文件的编号究竟是什么

`fold_<job>_model_<N>.cif` 的 N 在 Guide 中表示 0 到 4 的排名，0 是首选。它不能还原原始去噪顺序。打开结构时先核对链 ID、组分和原子计数，尤其当两份候选来自不同作业时。 [原段 G291](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server)

### G292 · 摘要文件能定位哪类问题

`fold_<job>_summary_confidences_<N>.json` 保存样本摘要。按相同 N 与 CIF 关联，再把五份摘要排成表。若总体指标相近但某个链对差异明显，继续查该链对的详细 PAE，不能从标量反推出问题位置。 [原段 G292](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 127–139 行](https://alphafoldserver.com/faq)

### G293 · 详细文件如何配对

`fold_<job>_full_data_<N>.json` 保存原子向量和 token 矩阵。不同候选的矩阵形状可能完全相同，维度检查无法抓住跨候选错配。文件名、任务 ID 和排名必须共同一致。 [原段 G293](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 141–147 行](https://alphafoldserver.com/faq)

### G294 · 请求文件解释了哪些变量

`fold_<job>_job_request.json` 可追溯原始组分、拷贝和实际 seed。它描述的是提交的请求。自动检索实际选中了哪些同源序列与模板，还要看相应 A3M、模板 CIF 和索引映射。 [原段 G294](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 163–175、270–288 行](https://alphafoldserver.com/faq)

### G295 · 条款为什么也属于研究记录

`terms_of_use.md` 帮助还原取得结果时对应的使用条件。若只留下处理过的坐标，将来接手数据的人可能无法确认来源。分享时说明修改和适用条款，并核对最新要求。 [原段 G295](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 197–202 行](https://alphafoldserver.com/faq)

### G296 · JSON 可以直接读，但要验证类型

文本里的 `false` 是布尔值，`"false"` 则是字符串。缺失字段、空值和数值零也代表不同状态。解析时先列实际键名和类型，遇到未知模式应警示，尤其不能把缺失置信度自动补成零。 [原段 G296](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server)

### G299 · 图 8 看的是摘要还是全量数组

观察字段名称和数组尺寸。若文件包含整体系标量与按链排列的小矩阵，通常是摘要。若出现大量逐原子值和完整 token 方阵，才有定位到具体位置的材料。仅凭文件大小容易误判短链例子。 [原段 G299](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server)

### G301 · 从样例 JSON 反查尺度

选一个标量、一个向量和一个矩阵，分别标注它们的索引。假设有三条链，链向量长 3，链对矩阵为 3 × 3。仅看到一个 3 × 3 数组，仍须靠键名判断它是 PAE 最小值还是链对 ipTM。 [原段 G301](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server)

### G303 · 看似相近的数值不能直接比较

pTM 为 0.8 和 PAE 为 0.8 Å 分属两种尺度，前者越大越好，后者越小越有把握。把两者按数字大小排序或换成统一百分比会丢失量纲和含义。 [原段 G303](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server)

### G304 · 给摘要表设置三种索引

设 C 为输出链数。整体系字段每个候选一项，链级字段有 C 项，链对字段有 C² 项。若链对含方向信息，应先保留完整矩阵，不能只读上三角或先做平均。 [原段 G304](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 127–139 行](https://alphafoldserver.com/faq)

### G305 · ptm 如何汇总全局信息

[公开推理实现](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/confidences.py#L579-L632)按有效位置汇总经过 TM 函数加权的误差分布，再在参考位置间取较高的对齐结果。pTM 位于 0–1。0.8 不能读作 80% 的原子预测正确。 [原段 G305](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 131 行](https://alphafoldserver.com/faq)

### G306 · iptm 用了不同的掩码

公开代码仅保留属于不同链的有效 token 对来计算界面分数。掩码改变了纳入汇总的位置集合，因此可以出现很高的 pTM 与较低的 ipTM。若没有有效跨链对，应保留未定义状态。 [原段 G306](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 132 行](https://alphafoldserver.com/faq)

### G307 · fraction_disordered 从哪里来

[公开实现](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/confidences.py#L99-L138)根据蛋白残基窗口化的相对溶剂可及性估计无序比例，默认判据为大于 0.581。它是从候选几何得到的近似量，不能解释成“实验中有这个比例的残基在摆动”。 [原段 G307](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 133 行](https://alphafoldserver.com/faq)

### G308 · has_clash 到底查了什么

[固定版本](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/confidences.py#L140-L191)检查聚合物原子的 1.1 Å 邻域，忽略同链同残基及相邻残基。某链超过 100 个原子或超过一半原子被判重叠即可触发。这个布尔量查极端问题，不能保证配体与口袋没有局部碰撞。 [原段 G308](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 134 行](https://alphafoldserver.com/faq)

### G309 · ranking_score 可以超过 1

两个置信分数加权后，还会加上无序比例项并施加严重碰撞惩罚，公式取值范围为 −100 至 1.5。加分项有助于减少对无序区域中虚假规则结构的偏好。它适合同一输入下排序，数值不能当成功概率或物理能量。 [原段 G309](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 135 行](https://alphafoldserver.com/faq)

### G310 · 把公式算一次

多链有效时，得分为 `0.8 × ipTM + 0.2 × pTM + 0.5 × fraction_disordered − 100 × has_clash`。假设前三项的输入依次为 0.75、0.85、0.10，无碰撞时是 0.82，触发惩罚后是 −99.18。若 ipTM 未定义，[公开实现](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/confidences.py#L194-L206)改用 pTM 作为基础项。 [原段 G310](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 135 行](https://alphafoldserver.com/faq)

### G311 · chain_pair_pae_min 是单点极值

对链 i、j 的 PAE 子矩阵求最低值，得到 C × C 的链对表。即使一个 100 × 20 的块只有一格为 2 Å、其余全为 20 Å，最低值仍是 2 Å。除最小值外，检查低误差区域是否连续、覆盖了多少目标位置。 [原段 G311](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 136 行](https://alphafoldserver.com/faq)

### G312 · chain_pair_iptm 对角线与非对角线

若三条链依次为 A、B、C，对角元 [0,0] 描述 A 自身 pTM，非对角元 [0,2] 对应 A 和 C。查看跨链问题时排除对角线，并先确认数组采用的链顺序。不能把一个很高的自评分当成界面证据。 [原段 G312](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 137 行](https://alphafoldserver.com/faq)

### G313 · chain_ptm 适合发现哪条链拖累了整体

若 A 链分数高、B 链分数低，可以先检查 B 是否很短或包含大片无序区域。链级 pTM 只评价指定链的内部结构，即使两条链各自很稳，也无法据此判定相对放置可靠。 [原段 G313](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 138 行](https://alphafoldserver.com/faq)

### G314 · chain_iptm 汇总了哪一组界面

它描述某条链相对其余链的位置置信度。[公开实现](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/confidences.py#L563-L576)屏蔽对角线，分别求有效行列均值再合并。若 A–B 强、A–C 弱，一个平均值会掩盖差异，已知关注对象时应查具体链对。 [原段 G314](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 139 行](https://alphafoldserver.com/faq)

### G315 · 详细数组里有两套索引

设 A 为输出原子数，T 为 token 数。原子向量使用 A 个位置，PAE 和接触矩阵使用 T × T 个位置。只有把相同层级的索引映射到同一条链，才能从二维图跳到正确的三维区域。 [原段 G315](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 141–147 行](https://alphafoldserver.com/faq)

### G316 · pae 与 full_pae 的版本差异

Guide 和[本地文档](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/docs/output.md#L200-L205)写 `pae`，新版 FAQ 写 `full_pae`。检查文件实际键名与 T × T 尺寸，二者并存时查明是否一致。数组 [i,j] 表示以 i 的局部框架对齐后对 j 的预计位置误差，单位 Å。 [原段 G316](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 143 行](https://alphafoldserver.com/faq)

### G317 · atom_plddts 为什么不能直接贴到序列上

一个残基通常含多个输出原子。若要显示每残基单值，需按链、残基编号和插入码分组，再明确采用 Cα、平均值或其他汇总。不得把第 30 个原子直接当作第 30 个残基。 [原段 G317](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 144 行](https://alphafoldserver.com/faq)

### G318 · contact_probs 与接触计数的口径

模型按每个 token 的指定代表原子是否进入约 8 Å 的接触范围估计概率。若从坐标计算任意两重原子的最小距离是否小于 5 Å，原子选择、阈值和统计对象都变了。两种结果不同，并不自动意味着程序算错。 [原段 G318](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 145 行](https://alphafoldserver.com/faq)

### G319 · token_chain_ids 如何定位跨链块

按该向量分别找出属于 A 与 B 的 token 索引，再取 PAE 中这些行与列的全部组合。若 A 有 100 个 token，B 有 20 个，目标块应是 100 × 20。只取同位置配对会漏掉多数关系。 [原段 G319](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 146 行](https://alphafoldserver.com/faq)

### G320 · atom_chain_ids 只能确认链归属

这一向量能把逐原子 pLDDT 分到各条链。要定位具体原子，仍需同候选 CIF 的原子顺序、名称和残基标识。若查看器过滤掉离子或非标准组分，必须保留到原数组的索引映射。 [原段 G320](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 147 行](https://alphafoldserver.com/faq)

### G322 · 怎样用查看器交叉检查映射

在支持对应格式的 [ChimeraX](https://www.rbvi.ucsf.edu/chimerax/) 或 PAE 查看器中载入同一作业同一排名的坐标与数组。先选一个已知链内小块，确认高亮位置，再看跨链块。第三方网页可能接收上传内容，使用前核查数据授权。 [原段 G322](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 258–264 行](https://alphafoldserver.com/faq)

## G324 · 结构质量需要按问题分层判断

先做身份和几何完整性检查，再看关心区域的置信度，最后比较多个候选。若有独立实验结构，才增加基于真值的几何误差。各层证据保留原有单位，便于看出哪一步改变结论。 [原段 G324](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server)

### G326 · 遇到指标和外观冲突怎么办

规则的螺旋可能处在低置信区，漂亮的整体叠合也可能伴随一个小组分错位。遇到冲突时保存对应的链、位置、候选和证据来源，先解释差异，再决定能否支持局部判断。 [原段 G326](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server)

### G328 · Guide 中“按 token 计算”有哪些例外

PAE、接触概率以 token 为索引，pLDDT 以原子为索引，pTM 与 ipTM 还有链级或整体汇总。以 20 个原子的配体为例，它可能占 20 个 PAE 位置，却只占一条链。程序应逐字段确定维度。 [原段 G328](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 125–147 行](https://alphafoldserver.com/faq)

### G330 · 预测某个界面时先看什么

先锁定实际关心的两条链，再并列读链对 ipTM、两个方向的 PAE 块和三维相对位置。整体 pTM 可补充说明主体是否稳定。若界面跨多条链，须分别列出相关链对，避免被无关界面主导。 [原段 G330](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server)

### G332 · 含与不含离子的两份结果如何比较

离子既会影响网络条件，也会改变进入统计的 token 集合。对照时先映射共同聚合物位置，再比较对应块。若直接相减两张不同大小的 PAE 图，就把输入组成变化和模型不确定性变化混在了一起。 [原段 G332](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server)

### G334 · 把研究结果写到哪里为止

AF3 结果带有不确定性，服务也不保证每个任务都成功或正确。可以记录“在当前输入下模型支持某种几何排列”，但这些结果未获临床验证或批准，不能单独作为诊断、治疗或专业决策依据。 [原段 G334](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 197–202 行](https://alphafoldserver.com/faq)

## G336 · pLDDT 要从原子周围的距离理解

想象把一个完整结构域刚体旋转。域内原子间距离可以保持不变，跨域位置却明显变化。局部距离可靠性和跨域定位分别需要 pLDDT 与 PAE 这样的不同证据。 [原段 G336](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server)

### G338 · 逐原子分数预测的量

pLDDT 估计某个原子与其聚合物邻域的距离关系有多可靠。真正的 lDDT 需要参考结构和明确对应。若没有实验参照，只能报告预测置信度，不能把它作为实测准确率填进评估表。 [原段 G338](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 109 行](https://alphafoldserver.com/faq)

### G339 · 90 与 50 怎么使用

在 0–100 的量表上，超过 90 通常提示局部较可信，低于 50 应谨慎解释。把 49 和 51 当成性质完全不同的两种状态会放大阈值效应。还要看低分是否连续、是否覆盖关心的区域以及对象所属类别。 [原段 G339](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 109、185 行](https://alphafoldserver.com/faq)

### G340 · 为什么预测文件的 B 因子颜色相反

AF3 导出的 mmCIF 把原子置信度放入 `_atom_site.B_iso_or_equiv`。预测文件中高值通常表示更有把握，实验结构中的同名字段则有不同物理意义。混合显示两类结构前，先给颜色标尺加上数据来源。 [原段 G340](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server)

### G341 · 颜色相同也要检查显示模式

Server 和 AlphaFold Database 使用相近的置信度配色。若查看器切到按链着色或联动选择，高亮颜色就另有含义。清除选择、核对图例后，再依据颜色描述置信度。 [原段 G341](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 109、262–264 行](https://alphafoldserver.com/faq)

### G342 · 配体和核酸的局部分数怎样读

同一色标让不同分子类型可以在一个视野中观察，然而参与估计的邻居集合和统计校准不同。配体与蛋白都显示高分时，仍需分别核对局部化学、相对定位和已知条件。 [原段 G342](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 109、185 行](https://alphafoldserver.com/faq)

### G343 · 一个残基里也可以出现置信度梯度

假设某个残基的主链原子为 94，侧链末端为 56。只画 Cα 会让整个残基看起来都很稳定，直接平均又会掩盖具体哪一端不确定。如果结论依赖侧链方向，保留逐原子分布。 [原段 G343](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 109 行](https://alphafoldserver.com/faq)

### G344 · 修订后的 lDDT 选取哪些邻居

配体原子的估计只考虑它和聚合物的距离，不覆盖配体内部其他原子。因此高分不能排除错误手性或键几何。核酸使用约 30 Å 的邻域，常见蛋白尺度为 15 Å。重算另一种 lDDT 时必须另写邻居和加权定义。 [原段 G344](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 109 行](https://alphafoldserver.com/faq)

## G347 · 读 PAE 先固定参照方向

每次取一个位置做局部参考，再问另一位置还会偏差多少。把它想成反复更换对齐坐标系，而不是一张固定的原子间距表。这样很容易理解两个方向为什么可能不一样。 [原段 G347](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server)

### G349 · 两个位置相距很远，PAE 还能很低吗

可以。假设一个刚性结构域两端相距 40 Å，模型仍可能对这一相对位置很有把握，给出 2 Å 的预计误差。40 Å 描述位置分隔，2 Å 描述预测偏差，不能用后者判断是否直接接触。 [原段 G349](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 110 行](https://alphafoldserver.com/faq)

### G350 · 数值越大为什么越不确定

PAE 的单位是 Å。一个位置从 3 Å 增至 12 Å，表示模型预计在相同参考方式下偏差增大。它没有给出真实运动幅度，也不意味着结合概率下降四倍。不同绘图软件若截断色阶，记得查看原数组。 [原段 G350](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 110 行](https://alphafoldserver.com/faq)

### G351 · 图上一条边界不等于一个残基

PAE 的行列按 token 展开。一个修饰位点可占多个位置，一整条小分子链也可能只占几格。用 `token_chain_ids` 找边界，然后与输入实体和坐标对应，不能照着序列字符数直接切图。 [原段 G351](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 143–147 行](https://alphafoldserver.com/faq)

### G352 · 局部参考系需要足够的几何信息

蛋白和核酸通常用骨架原子定义局部框架，其他组分可借助参考构象中的近邻原子。孤立离子或共线原子无法稳定定义三维方向。[公开代码](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/src/alphafold3/model/confidences.py#L612-L632)会处理无有效配对的情形。不能把缺失或无效值解释成精确对齐。 [原段 G352](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 110 行](https://alphafoldserver.com/faq)

### G353 · 低 PAE 能否证明直接相互作用

低跨链 PAE 支持相对位置比较确定。若两条链都固定在同一个支架上，即使彼此不接触，位置也可能相当明确。结合代表原子接触概率和实际坐标再判断。高 PAE 表示当前证据不足，同样不能证明不存在相互作用。 [原段 G353](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 110、145 行](https://alphafoldserver.com/faq)

## G356 · pTM 与 ipTM 为什么共用一套思路

两者都把对齐误差分布转成随误差增大而降低的 TM 类分数。改变有效位置对的范围，就得到整体、链内或链间的不同统计量。不能将一张平均 PAE 矩阵直接做简单线性换算，恢复原来的所有分数。 [原段 G356](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server)

### G358 · 两个分数放在一起能排查什么

假设 pTM 为 0.84，ipTM 为 0.43。第一步应看是否有一个大而稳定的主体，以及其他链是否位置多变。反过来，两个分数都低时也要检查长度和无序区域，避免只凭整体分数判定整个复合物失败。 [原段 G358](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 111 行](https://alphafoldserver.com/faq)

### G359 · 整体 pTM 与链 pTM 可以相反

把每条链独立对齐后，折叠都可能非常稳定。若两条链相对朝向不定，整个体系仍难以用一次对齐解释。报告时把各链分数同整体 pTM 并排放置，不能用链分数算术平均替代整体系计算。 [原段 G359](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 131、138 行](https://alphafoldserver.com/faq)

### G360 · ipTM、chain_iptm 与 chain_pair_iptm 怎样选

关心整个装配，先看 ipTM。关心某个组分在其余链中的位置，看 `chain_iptm`。明确只关心 A–C 时直接读链对分数。三个层级可能得出不同排序，应在看结果前说明哪一级对应主要问题。 [原段 G360](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 132、137–139 行](https://alphafoldserver.com/faq)

### G361 · 0.8 的经验线能回答什么

FAQ 把 ipTM 高于 0.8 作为有把握的信号，低于 0.6 提示风险，介于两者之间需进一步查看。短链、无序区和分子类别会影响解释。0.81 不是经独立校准的 81% 结合概率。 [原段 G361](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 111、185 行](https://alphafoldserver.com/faq)

### G362 · 为什么很短的链可能只有 0.03

TM 类分数的长度尺度在很短的链上会非常严格。Guide 用少于 20 tokens 提醒，FAQ 的专项示例讨论少于 16 个残基的肽，两种说法都在提示短链效应。不要把 0.05 当成必然阈值，应同时读局部 pLDDT 和相关跨链 PAE。 [原段 G362](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 111、266–268 行](https://alphafoldserver.com/faq)

### G363 · 长无序区为什么会拖低全局判断

当许多位置没有稳定构象，可用同一对齐方式解释的比例会下降。即使 pTM 低于 0.5、ipTM 低于 0.6，仍可能有局部结构域与伙伴相对位置明确。先指出不确定区域，再检查相关有序区域的跨链块，避免事后只展示好看的片段。 [原段 G363](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 111、189 行](https://alphafoldserver.com/faq)

### G365 · 图 9 先看哪两个矩形

先用三维图和 PAE 对角块定位 Swi5 较可靠的结构域，再看它与 DNA 对应的两个方向的非对角块。图注中的圈与框是讲解标记，不能与网页实时选择的橙、绿、洋红色混为一谈。 [原段 G365](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server) · [FAQ 第 262–264 行](https://alphafoldserver.com/faq)

### G367 · Swi5 的 0.27 和 0.42 如何写进结论

图注给出的 pTM 为 0.27、ipTM 为 0.42。长无序区使整体判断不稳，但局部 DNA 结合域置信度较高，且与 DNA 的跨块 PAE 较低。严谨表述应限定到这段相对放置，不能外推整条 Swi5 都被可靠建模，或已测得结合强度。 [原段 G367](https://alphafoldserver.com/guides#section-3:-interpreting-results-from-alphafold-server)

## G369 · 第四章　把结果变成可追溯的研究判断

完成一次任务后，用同一份记录回答三个问题。计算的体系是什么，模型对哪个部分有把握，还有哪些主张必须等待外部数据。结论范围应与这三项证据相匹配。 [原段 G369](https://alphafoldserver.com/guides)

### G371 · 更宽的输入范围带来了什么

研究者可以把原来分开的蛋白、核酸和小分子放进同一个三维假设，直接查看相互位置是否与已有观察相容。但能描述更多组分，也增加了遗漏配体、弄错拷贝和连接关系的机会。体系定义仍需人来核实。 [原段 G371](https://alphafoldserver.com/guides)

### G373 · 把课程要点落实到记录中

建议用三行收束。第一行写体系组成及其依据，第二行写模型、输入证据和采样条件，第三行注明候选、相关区域、置信度与剩余疑点。若只留下“排名第一”，别人就无法复查判断。 [原段 G373](https://alphafoldserver.com/guides)

### G375 · 组分清单应包含哪些细节

一个可复查的例子应说明每种链的类型、长度、份数，配体 CCD 身份、离子以及修饰所属位点。若模型省略了水或膜环境，明确写出适用边界。这些信息决定了哪些下游问题仍可回答。 [原段 G375](https://alphafoldserver.com/guides)

### G376 · 怎样判断一种架构是否更适合当前问题

在同一批有参照的目标上固定输入条件、候选预算和选择规则，分别统计各类界面、几何有效性与失败数量。如果换模型后只有总均值提高，还要检查目标类别和分母，不能据此宣布每个子任务都改进。 [原段 G376](https://alphafoldserver.com/guides)

### G377 · 如何交付一次完整的结果解释

归档原始请求、所有候选、配套 JSON、检索材料和条款。报告中明确写“模型依据哪些信号做出什么判断”，再列独立实验证据。缺少外部参照时，保留“待验证”这一状态，避免把自评分改写成命中率。 [原段 G377](https://alphafoldserver.com/guides)

### G379 · 如何读面向未来的功能预告

服务更新有自己的时间表。文章中的计划只能作为跟踪线索，不能据此编写当前操作步骤。核对时优先看现行 FAQ、实际输入字段和新下载包，并给结论加上适用日期。 [原段 G379](https://alphafoldserver.com/guides)

### G381 · 怎样决定旧笔记是否需要修订

本次核验已经出现三处可操作变化，作业配额、自定义 MSA 与模板、CCD 配体入口。未来更新应先定位发生变化的条目，再判断旧结果的解释是否受影响。服务增加功能，并不追溯改变当初的输入条件。 [原段 G381](https://alphafoldserver.com/guides) · [FAQ 第 52–54、65–103 行](https://alphafoldserver.com/faq)

### G383 · 独立判断依赖哪些最小证据

一张图只能展示所选构象。若另有输入、候选和误差矩阵，别人就能检查同一位置在各候选中是否稳定。信息齐全仍不能替代独立参照，却能使结论接受复核。 [原段 G383](https://alphafoldserver.com/guides)

### G385 · 把最后一句写成具体、有限的判断

以图 9 为例，可以写“模型支持 Swi5 某一有序域相对 DNA 的放置，全长其余区域仍不确定”。同时给出候选编号、局部与整体指标及来源日期。比起笼统宣称模型准确，这种写法明确告诉读者下一步要验证哪里。 [原段 G385](https://alphafoldserver.com/guides)

## 证据索引与复查范围

| 想核对什么 | 优先查哪份材料 | 能回答到哪里 |
|---|---|---|
| 课程顺序、示意图与示例 | [Guide 固定版正文](https://www.gstatic.com/alphafoldserver/app/app/components/learning/content/20250205-59521836-60cb-4b16-9b31-1d8a993487cc.md) | G002 至 G385 覆盖概览与四章，包括正文、清单、图注、标题与媒体提示 |
| 当前网页功能、配额与例外 | [FAQ 固定版正文](https://www.gstatic.com/alphafoldserver/app/app/components/faq/content/20260819-44486c4b-066f-4dc2-a1bd-3a674df83d89.md)及[现行 FAQ](https://alphafoldserver.com/faq) | 每处 FAQ 行号按固定版计，服务更新后另行复核 |
| 网页请求能表达的字段 | [Server JSON 文档](https://github.com/google-deepmind/alphafold/blob/c77e5d2a8961d1a353632c462914ff0a32a950f6/server/README.md) | 导入草稿与请求字段，不能据此推断存在公开作业提交 API |
| 架构与原论文实验 | [Abramson 等，Nature 2024](https://doi.org/10.1038/s41586-024-07487-w)及各段研究链接 | 只适用于报告中的评测集、候选预算与选择规则 |
| 本地计算、默认值与文件 | [公开 AF3 源码快照](https://github.com/google-deepmind/alphafold3/tree/d620e0a7b89320a23c5a80937e549748982efde3) | 可核实默认参数和指标定义，不能证明某次托管作业的内部配置 |
| 使用、分享与后续处理 | [服务条款](https://alphafoldserver.com/terms)与[输出条款](https://alphafoldserver.com/output-terms) | 使用时再读正式条款并保存对应版本 |

配套的 `server-coverage.json` 按行号记录来源、原文行摘要值和中文段落摘要值。原文共 247 个非空行，除去一行排版指令和两个内嵌图标引用，余下 244 条分别对应 202 条正文、清单或图注，12 条媒体提示，25 条小标题以及概览和四章的 5 个章标题。校验脚本检查的是来源版本和映射完整性。示例算术与读图分析供学习使用，未进行 GPU 复跑、临床验证或独立实验。
