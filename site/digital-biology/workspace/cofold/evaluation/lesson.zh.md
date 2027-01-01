# 跨模型结构评估：从一个 CIF 到可比较的实验记录

这个工作台分析导入的模型结果。它不把模型置信度改名为准确率，也不根据滑块生成预测。可在浏览器或随附的 macOS WebView 中使用；界面和计算后端共用同一份数据。

## 1. 第一次启动与验收

在 workspace 根目录双击 `launch.command`，或执行：

```bash
bash launch.command
```

macOS 启动 `desktop/Tianjing Molecular Systems.app`；其他环境可直接运行 `app/server.py` 并用浏览器打开 `http://127.0.0.1:8765`。独立配置环境的方法是：

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r evaluation/requirements-validated.txt
.venv/bin/python app/server.py --port 8765
```

**先看同分的两套模型。** 双击 `app/paired.html` 就能离线比较公开结果。在完整工作台里点“看一组同分案例”，进入 [FoldBench 蛋白–RNA](/digital-biology/workspace/cofold/?benchmark=protein_rna)。AlphaFold 3 和 Boltz-1 各有 30/46 个界面达到 DockQ ≥ 0.23。共同命中的是 29 个。8EY8 只有前者达标，8EY7 只有后者达标。若只看百分比，这两处差异都会消失。

想比较经典模型和新版模型，可以直接看[第 8 节](#8)。选择 **AlphaFold 3 × Protenix** 时看 FoldBench 论文里的两个版本。选择 **Protenix v1 × v2** 时看 CoFold Arena 的历史交集。先核对页面上的分母，再解读第二个模型多找到了多少个达标界面。

### 结构库的十个实验案例

点击案例后选“定位界面”，再点右侧残基。查看器会标出最近的两个重原子和距离。每行取该受体残基到焦点组分的最短距离，阈值严格小于 5 Å。按第一模型的有占有率非水原子计算，受体只取指定链的 ATOM 记录，未扩展晶体对称。三维坐标取自 RCSB PDB。每次选择新参考都会单独保留预测和评估结果，刷新页面前请先导出。

| 打开实验参考 | 观察范围 | 值得检查的细节 |
|---|---|---|
| [1CKA](https://www.rcsb.org/structure/1CKA) | c-Crk SH3 A 与 C3G 肽 B | B10 无坐标，序列长度不能充当匹配分母。 |
| [3PTB](https://www.rcsb.org/structure/3PTB) | 胰蛋白酶 A 与同链 BEN A1 | 跨链接触为零，口袋里却有 17 个邻近残基。钙 A480 单独处理。 |
| [1CWA](https://www.rcsb.org/structure/1CWA) | 亲环蛋白 A 与环孢素 C | C 链有 11 个残基，包括 ATOM 和 HETATM。闭环看原始 LINK。 |
| [1LMB](https://www.rcsb.org/structure/1LMB) | DNA 1/2 与阻遏蛋白 3/4 | 选择重原子，Cα 模式会丢掉 DNA。 |
| [2PTC](https://www.rcsb.org/structure/2PTC) | 胰蛋白酶 E 与 BPTI I | 核对 E 链 184A、188A、221A 的插入码。 |
| [9LAD](https://www.rcsb.org/structure/9LAD) | VHH B 与 NPTX2 C | 默认 Arena 设置下只有 OpenDDE-v2 达标。 |
| [9PUO](https://www.rcsb.org/structure/9PUO) | Fab A/B 与瘦素 C | 同一设置下只有 OFold-High 达标。全结构另含 D/E/F。 |
| [9PI9](https://www.rcsb.org/structure/9PI9) | Fab A/B 与 TROP2 E/F | 还有第二份 Fab C/D 和糖基。将门槛从 0.23 调到 0.49 看结论变化。 |
| [9GVN](https://www.rcsb.org/structure/9GVN) | Fab C/D 与 IL-5 二聚体 A/B | MSA 模式下 Mol-1 的 DockQ 为 0.7744，ESMFold2 为 0.0194。第二份 Fab E/F 不参与这次界面分析。 |
| [8VTD](https://www.rcsb.org/structure/8VTD) | Fab B/A 与 TIGIT C | 同一模式下 Mol-1 为 0.0591，ESMFold2 为 0.7310。固定 0.49 门槛，与 9GVN 相比，达标的模型换了。 |

“3D”打开实验结构，旁边的公开分数来自按协议裁剪的界面。没有公开预测坐标时，无法从分数推断模型具体在哪个残基出错。要检验原子级别的分歧，请导入相应模型的原始结构。

在本机完整版打开 [1CKA](/digital-biology/workspace/cofold/?case=1CKA) 展开“用已知位移检查指标”，生成三组对照并进入“本地评估”。全体平移 3 Å 后全局拟合会消去平移。仅平移 B 链时，实测全局重原子 RMSD 约 0.965 Å，固定 A 链后 B 链 RMSD 为 3.000 Å。对照与真实样本分开选择。含对照的结果只能归档为方法校验。3PTB 的受体和小分子同链，界面不预设受体链拟合。

先在结构页确认：能旋转和缩放；能切换 cartoon、sticks、spheres 和 SAS surface；能选择链与非蛋白组分；点选原子时显示链、残基、原子名；测距模式选择两个原子后显示 Å。SAS 可视化来自固定版本 3Dmol 的表面实现，不代表溶剂可及面积已经按残基量化，也不是静电势。

## 2. 先用可证伪的几何对照测试后端

```bash
.venv/bin/python evaluation/run_controls.py \
  --output-dir runs/evaluation-controls --dockq
```

这条命令不运行折叠模型。它从附带的 9PI9 提取 A/E 两链，写出三个明确标注的对照，调用真实评估器及官方 DockQ。通过条件不是“程序退出了”，而是几何结果符合已知变换：

| 对照 | 全局 heavy-atom RMSD | `lddt_pair_mean` | 固定 E 链后 A 链 RMSD | DockQ |
|---|---:|---:|---:|---:|
| mmCIF 与自身比较 | 约 0 | 1 | 约 0 | 约 1 |
| 整体旋转平移，预测链改名 P/Q | 0.000408 Å | 1 | 0.000409 Å | 0.99999998 |
| A 链相对 E 平移 3 Å，再整体旋转平移 | 0.926945 Å | 0.978660 | 3.000007 Å | 0.689924 |

小的非零误差来自 PDB 三位小数坐标舍入。**第三行很重要：链放错了 3 Å，全复合物 RMSD 仍不到 1 Å，局部距离总分仍接近 0.98。** 大量链内距离没有改变，因此不能用一个全局数字判断抗体界面是否正确。DockQ 与固定受体后的偏差回答的是另一层问题。

本机实测环境为 NumPy 1.26.4、Gemmi 0.7.5、DockQ 2.1.3；结果见 `evaluation/validation.json`。它验证评估软件，不是任何模型的成绩。

## 3. 导入一次真实预测

从 AlphaFold Server 下载完整结果 ZIP，或取 OpenFold3 输出目录。保留原始下载包，并将结构和 confidence 文件解压到按 `target/model/checkpoint/seed/sample` 分层的实验目录。

在结构库和本地评估页依次完成以下操作。

1. 先选实验案例或导入自定义参考。选择模型，在“模型名、版本与采样信息”内记录 checkpoint、seed、sample_index 和输入说明。不要只填“AF3”，却混用不同版本或采样配置。
2. 导入一个或多个 PDB/mmCIF。后端读取第一个 model，排除水和 occupancy≤0 的原子；alternate location 按原子占有率选择，尚不重建化学一致的整套 alt conformer。
3. 为同一目标切换模型标签，再导入第二批预测。若参考也是模型输出，请勾选“参考也是预测”，此时 RMSD/lDDT 只表示预测一致性。在“本地评估”里取消“使用当前参考”可做无参考检查。
4. 选择 `heavy`、`ca` 或 `all`。全原子评估通常从 heavy atoms 开始；H/D/T 缺失或质子化不一致时，全氢比较未必合适。Cα 仅适用于蛋白主链，不能评估小分子、金属、DNA/RNA 原子或侧链。
5. 设置链映射，例如预测 P/Q 对应参考 A/E：`{"P":"A","Q":"E"}`。原子对应还要求残基编号、插入码、残基名、原子名和元素一致。
6. 抗体–抗原场景可把 E 设为固定拟合链；若抗原是多链组装，输入相应链列表。固定链必须有足够非共线对应原子。
7. 点击评估。先检查状态和覆盖率，再读分数；映射失败和无参考应保留错误/null，不应填 0。
8. 查看全局叠合、受体固定后的叠合、逐链误差和逐残基误差。点击局部误差或接触图定位 3D 区域；避免只看自动聚焦的一个漂亮视角。
9. 导出 JSON 保存本地评估结果和来源。首页的 CSV 导出包含所选基准和模型对的全部配对行。将结果登记到“模型与实验”，可跨会话保留。

## 4. CLI：一个可检查的 manifest

在 workspace 创建 `inputs/eval-manifest.json`。以下路径相对这个 JSON 的目录：

```json
{
  "samples": [
    {
      "sample_id": "target01_modelA_seed101_sample0",
      "model": "modelA",
      "checkpoint": "exact_checkpoint_or_hash",
      "seed": 101,
      "sample_index": 0,
      "prediction": "../runs/target01/model.cif",
      "reference": "../references/target01.cif",
      "selection": "heavy",
      "chain_map": {"P": "A", "Q": "E"},
      "fit_reference_chains": ["E"],
      "dockq_mapping": "PQ:AE",
      "confidence": {"iptm": 0.81},
      "timing": {
        "wall_seconds": 900,
        "gpu_count": 1,
        "includes_preprocessing": false,
        "includes_failed_candidates": true
      }
    }
  ]
}
```

这里 `iptm: 0.81` 是格式示例，必须替换为实际输出；它不会参与几何计算。`dockq_mapping` 是官方 DockQ 的独立映射参数，不会自动继承本评估器的 `chain_map`。

```bash
.venv/bin/python evaluation/eval.py \
  --manifest inputs/eval-manifest.json \
  --output-dir runs/target01/evaluation \
  --dockq-executable .venv/bin/DockQ
```

预期文件为 `results.json`、`summary.csv`，启用 DockQ 时还保留它的 JSON、stdout、stderr。部分样本失败仍会写出其余结果，但 CLI 返回非零。对集群流程应在汇总阶段读取失败记录，不能把非零退出改成“全部成功”。

## 5. 原子对应与 missing atoms

默认是严格匹配。对不上时，先解决 chain、残基编号、插入码、化学组分和 atom name，不要第一步就打开 partial。

需要显式重编号时在 manifest 增加：

```json
"residue_map": [
  {"prediction": ["P", "1", ""], "reference": ["A", "101", ""]}
]
```

`--allow-partial` 只在原子集合交集上计算，并显示覆盖率。缺失原子不受惩罚，所以删除困难侧链、无序残基或配体片段可能人为提高得分。这种结果应单独分层，不能与严格全原子结果混排。工作台不自动搜索同源链的排列，也不自动枚举配体对称原子；这种歧义须用有化学约束的映射或专门工具解决。

## 6. 各指标的计算合同

| 输出 | 实际含义 | 不能据此推出什么 |
|---|---|---|
| `rmsd_angstrom` | 全部对应原子经过一次 proper Kabsch 旋转平移后的均方根偏差 | 不是 iRMSD，也不能证明某条链放置正确 |
| `chain_metrics` | 同一链在复合物全局拟合后的 RMSD，以及单独重拟合后的 RMSD | 单链独立拟合会消去对接位移 |
| `anchor_fit` | 仅拟合明确的受体链，把同一变换应用于其他链 | 不是自动识别 receptor/ligand 的 DockQ |
| `residue_metrics` | 全局拟合后的局部 RMSD；关联该残基的距离对分数 | 局部实测误差不是预测 pLDDT |
| `lddt_pair_mean` | 参考跨残基距离<15 Å的无序原子对，误差<0.5/1/2/4 Å比例的平均 | 不是声明等同 OpenStructure lDDT；不检验手性 |
| `contacts` | 任意跨链重原子对<5 Å形成的残基接触 | 距离近不自动等于氢键、盐桥、π堆积或结合能 |
| `interchain_close_contacts` | 跨链重原子对<2 Å的计数 | 不含链内碰撞；无键图豁免，不是 MolProbity clashscore |
| `dockq` | 官方 DockQ 输出，保留其版本、映射与明细 | 默认蛋白界面流程不能直接当作所有配体/核酸的通用评分 |
| `cost.gpu_hours` | 实际/分配 GPU 秒除以3600，按记录的计算范围 | 主机 MaxRSS 不是 GPU 峰值显存；wall time不是利用率 |

一个镜像可保留所有原子间距离，因此距离型 lDDT 可以为 1，而手性已经错误。当前测试专门包含这个反例。小分子、大环和非天然肽必须额外检查分子图、手性、键长/键角、价态、质子化及闭环；网页上的漂亮棒状表示不能代替这些检查。

部分匹配还有一个更直接的盲点：删去整条B链，只对剩下的A链评分，可以同时得到RMSD接近0、lDDT为1。在独立六原子对照中，prediction coverage为100%，reference coverage只有66.7%。所以必须并列检查双向覆盖率、参考链集合与真正被评分的链；不能只看预测端覆盖率。按原子名匹配也不自动解决配体对称性：交换两个等元素标签，即使坐标点集完全相同，RMSD仍可能变化。见本机研究包内的独立复核记录 \`research/GPT63_REVIEW.zh.md\`。

用于选择的参考必须记录`reference_kind`：实验坐标、另一模型预测、设计生成结构或方法对照有不同含义。`require_reference`只表示存在比较文件；设计后再预测得到的低RMSD是自洽度，不是对实验真值的准确率。正式界面选择策略要指定参考类别、双向覆盖率、所需参考链，以及使用的DockQ是否实际成功。

## 7. 抗体、肽与大环分别检查什么

**抗体–抗原。** 重链、轻链、抗原及糖基保留各自身份。使用稳定的 domain/CDR 编号；报告目标界面的 DockQ、固定抗原后的抗体偏差、CDR 接触和覆盖率。Fab 常数域较大，可能稀释局部 paratope 错误；必要时预先定义 Fv/CDR 子集，不能看完真值后挑最有利的子集。

**线性多肽。** 记录端基、修饰、实际肽长及对接覆盖。自由肽构象和结合构象可以不同；独立拟合肽得到低 RMSD，并不能确认它位于正确位点。

**环肽。** 区分头尾酰胺闭环、侧链桥、二硫键及多环拓扑。头尾闭环加 Cys–Cys 二硫键是双环。确认输入文件和模型输出都保留指定的原子端点；只有末端距离近还不能宣布形成正确共价键。

**大环分子。** 保留完整异构 SMILES/SDF/CCD 身份和参考原子映射；不要用“31 元环”等标题代替键图。整体 RMSD 容易受对称原子编号影响；报告 receptor-fixed pose、环构象与化学有效性时分别说明方法。没有运行真实能量计算时不输出 ΔG。

## 8. 怎样判断“哪个模型最好”

先冻结 BenchmarkSpec，再跑模型。至少记录：target 集、实验结构版本、train cutoff、同源性去重、MSA/模板政策、是否用了参考 pocket、seed×samples、recycle/steps、checkpoint、精度、失败处理、选择规则和计算预算。

以 target 为统计单位，不能把一个 target 的 25 个 samples 当作 25 个独立生物样本。分别报告部署可用的 top-1 与看过真值才知道的 best-of-N；两者不能混用。跨模型的 ipTM/pLDDT 没有自动校准；避免把所有模型 confidence 放在同一阈值上排名。

对于 CoFold Arena，读取具体版本和时间窗，确认所评估的 checkpoint。OpenFold3 preview2 的榜单结果不能直接移到本工作区的 OpenBind-0。平均 DockQ、达到某个界面质量阈值的比例、尾部失败率和成本可能给出不同排序。评测窗口跨过某模型训练截止日期时，应检查更严格的 post-cutoff 子集。

平台目前保留外部基准来源与本地结果，**不会把方法校验、教学结构或不完整协议自动汇总成总榜**。排名还需要 target-level 配对、预先声明的选择规则、失败分母及不确定区间。

### 官网前五如何产生

2027-01-01 核对了 [CoFold Arena](https://cofoldarena.ai/) 的默认榜。浏览器直连失败后，重新下载官网资源，用同一域名下的离线回放读取筛选项和名次，再逐条复算。官网更新日为 2026-12-25，最近一批目标发布于 2026-12-16。下表保留这次核验结果，方便以后对照周更。

默认选择抗体–蛋白抗原，包含 Fab 和 VHH，Unseen 窗口为 2025-07-01 至 2026-12-25。打开 MSA、Group lineages 和 Rank lineages，按 Mean DockQ 从高到低排序。每个模型家族只占一个名次。右侧三列是 277 个目标里分别达到三个门槛的数量，同一个目标可以同时计入三列。

| 官网名次 | 模型 | 平均 DockQ | ≥ 0.23 | ≥ 0.49 | ≥ 0.80 |
|---:|---|---:|---:|---:|---:|
| 1 | OFold-High | 0.39642 | 141 | 124 | 66 |
| 2 | OpenDDE-v2 | 0.38692 | 145 | 120 | 61 |
| 3 | [Mol-1](https://github.com/molence/Mol-1) | 0.34883 | 133 | 104 | 41 |
| 4 | [Promera-2](https://github.com/DivergenceLabs/promera2) | 0.32151 | 120 | 94 | 45 |
| 5 | [ESMFold2](https://huggingface.co/biohub/ESMFold2) | 0.25822 | 94 | 80 | 26 |

点击首页前五中的模型进入配对比较。若在原始分数表展开同一家族，OpenDDE 和 OpenDDE-AbAg 也会出现，Promera-2 和 ESMFold2 在逐模型排序中就排到第六和第七。440 个目标的完整窗口还与部分模型的训练日期重叠。解释官方名次时，要保留分组规则和时间窗。

### 如何用第二个模型检查第一个模型的盲点

[Arena 协议](https://cofoldarena.ai/methodology)为 AF3 类模型设置 10 次主干前向、1 个 seed 和 5 个 diffusion samples，每个模型根据自身置信度选 Top-1。共享 MSA 模式提供相同的未配对 MSA，各模型自行处理链间配对。277 个目标来自 276 个 PDB。9YXV 有两个抗体条目，配对键必须含抗体 ID。工作台按输入模式配对。在 22 个现役模型中，有 21 个提供 MSA 模式的成绩，全部 22 个都提供无 MSA 模式的成绩。[ESMFold2-Fast](https://huggingface.co/biohub/ESMFold2-Fast) 只有无 MSA 分数。[ESMFold2.1](https://huggingface.co/biohub/ESMFold2.1) 作为独立版本跟踪，不沿用 2.0 的成绩。

| DockQ 门槛 | 两者达标 | 仅 OFold-High | 仅 OpenDDE-v2 | 均未达标 |
|---|---:|---:|---:|---:|
| ≥ 0.23 | 105 | 36 | 40 | 96 |
| ≥ 0.49 | 84 | 40 | 36 | 117 |
| ≥ 0.80 | 32 | 34 | 29 | 182 |

每行是同一批目标和共享 MSA。以中间一行为例，A 命中 124 个，B 命中 120 个。加入 B 后，有 36 个原本失败的目标多了一份达标的候选。至少一份达标的比例是 160/277，即 57.8%。**这只给出了知道答案时的覆盖上限。** 若最终只能交付一份结构，选择器也会犯错。需要与等 GPU 小时的单模型多采样组比较。把选样规则冻结在独立验证集上，在留出集报告 Top-1、失败率与成本。不同模型的原始置信度不可直接跨模型取最大值。

再选 **Mol-1 × ESMFold2**，保持 MSA 和 DockQ ≥ 0.49。两者各自命中 104 和 80 个目标，其中 58 个重合。仅 Mol-1 命中 46 个，仅 ESMFold2 命中 22 个，两者都没命中 151 个。合起来至少一个达标的有 104 + 22 = 126 个。即使只看平均分排在第五，ESMFold2 也在 Mol-1 漏掉的 173 个目标中补上了 22 个。打开 9GVN 和 8VTD，可以分别查看这两种分歧对应的实验界面。

### Protenix v1 和 v2 能直接比较吗

先选 **Protenix v1 × v2**，再核对两个版本的训练截止日期。[Protenix](https://github.com/bytedance/Protenix) 在 Arena 有两份 v1 记录。[v2](https://github.com/bytedance/Protenix/blob/85767b811c40ed46e73a9b39519cf6bfca8701ba/docs/PX2.pdf) 在这次快照中已标为 `retired`，官网未说明原因。v2 有分数的最后一个目标发布日为 2026-11-04，此后 13 个目标缺测。三者只能在 **264/277 个共同目标**上做历史比较。其余 13 个保留空值，不计为 0。下表使用 MSA，门槛固定为 DockQ ≥ 0.49。

| Arena 版本 | 训练截止 | 277 个目标中有分数的数量 | 共同 264 个目标的平均 DockQ | 共同 264 个目标中的达标数 |
|---|---|---:|---:|---:|
| Protenix-v1 | 2021-09-30 | 277 | 0.22110 | 56 |
| Protenix-v1-20250630 | 2025-06-30 | 277 | 0.23052 | 60 |
| Protenix-v2 · 历史 | 2021-09-30 | 264 | 0.32199 | 93 |

比较训练截止相同的 v1 和 v2，两者都达标 45 个，仅 v1 达标 11 个，仅 v2 达标 48 个，均未达标 160 个。换成 2025 年截止的 v1，四项依次为 48、12、45、159。即使 v2 总命中更多，改用 v2 仍会丢掉一部分 v1 做对的目标。训练截止相同也无法排除架构、训练数据处理和选样方式的差异。

**第三个模型还能补多少？** 把 Mol-1 和 ESMFold2 也限制在这 264 个目标上，两者各命中 100、77 个，合并后覆盖 121 个。再加入 v2，覆盖增至 134 个，独有贡献为 13 个。若直接用 134 减去前面 277 个目标算出的 126，就会把目标集变化误算成模型贡献。

### 经典 AlphaFold 3 与论文版 Protenix

选择 **AlphaFold 3 × Protenix**。本工作台把 `AF3-TF` 作为 [Google DeepMind AlphaFold 3](https://github.com/google-deepmind/alphafold3) 的别名，[官方推理代码](https://github.com/google-deepmind/alphafold3/blob/d620e0a7b89320a23c5a80937e549748982efde3/run_alphafold.py#L381-L403)使用 JAX 和 Haiku。当前 Arena 缺少官方 AF3 的同口径记录，因此在 FoldBench v1 比较。论文[补充表 2](https://static-content.springer.com/esm/art%3A10.1038%2Fs41467-025-67127-3/MediaObjects/41467_2025_67127_MOESM1_ESM.pdf)列出 [AF3 提交 948827f](https://github.com/google-deepmind/alphafold3/tree/948827f41128675d170dcddb0606bc9b62f2d62f) 和 [Protenix 提交 ca0170c](https://github.com/bytedance/Protenix/tree/ca0170c256cc1e39ac2b4f330401a6419f0e97f3)。保留原表的 Protenix 名称，不将这组分数归入 Arena 的 v1 或 v2。

FoldBench 采用 5 seeds × 5 samples，论文记为 10 recycles，按各模型自身分数选 Top-1。以下两行的门槛都是 DockQ ≥ 0.23。

| 任务 | 共同界面 | 两者达标 | 仅 AF3 | 仅 Protenix | 均未达标 |
|---|---:|---:|---:|---:|---:|
| 抗体–抗原 | 160 | 44 | 34 | 13 | 69 |
| 蛋白–肽 | 35 | 27 | 2 | 3 | 3 |

抗体–抗原中，AF3 命中 78 个，Protenix 命中 57 个，后者仍能补上 13 个。换到蛋白–肽，两者为 29 和 30 个，差距只有一个界面。用一个任务的名次为另一个任务选模型，容易错过这种变化。35 个界面也不足以证明稳定优势。

[FoldBench 论文](https://doi.org/10.1038/s41467-025-67127-3)的[源数据](https://static-content.springer.com/esm/art%3A10.1038%2Fs41467-025-67127-3/MediaObjects/41467_2025_67127_MOESM4_ESM.xlsx)使用 Supplementary Table 3。先对齐组装体和两条原生链，再取五个模型均可评分的交集。蛋白–蛋白、抗体–抗原、蛋白–配体、蛋白–肽、蛋白–DNA 和蛋白–RNA 的共同界面分别有 237、160、441、35、274 和 46 个。六类共 1,193 个界面，部分属于同一组装体。排除缺测可能高估表现。论文按各模型可评分行给出的百分数保留在“数据来源、缺测与比较方法”中。

FoldBench 的配体任务同时要求 LRMSD < 2 Å 和 lDDT-PLI > 0.8，其他界面用 DockQ ≥ 0.23。页面沿用论文 v1 结果，未把[官方仓库](https://github.com/BEAM-Labs/FoldBench)后来的 v1.1 评分规则混进原表。两套基准的样本预算、目标和评分流程都不同，请在各自面板内比较。

### 复核与产品参考

在 workspace 根目录执行以下命令。第一条可离线检查文件哈希、全部内置结构的界面距离、分组计数与模型汇总。若已从论文下载工作簿，第二条会从原表重新计算配对数据并校验原始百分数。第三条在更新本地 JSON 后重新生成离线比较页。

```bash
.venv/bin/python evaluation/check_library.py
.venv/bin/python evaluation/verify_foldbench.py data.xlsx --output foldbench-check.json
python3 scripts/build_comparison.py
```

2027-01-01 核对了 [Schrödinger Life Science Suite 2026-4](https://www.schrodinger.com/life-science/download/release-notes/) 与 [CCG MOE 2026.10](https://www.chemcomp.com/en/index.htm#latestrelease) 的产品信息。借鉴 [Maestro](https://www.schrodinger.com/platform/products/maestro/) 的选择联动和 [MOE](https://www.chemcomp.com/en/Products.htm#Structure-Based_Design) 的接触分析，工作台把残基列表、原子高亮与测距放在同一视图。这里的距离属于几何观察，化学键级、氢键类型、亲和力和结合能需要另行验证。

## 9. 实验资产与周更

本地评估页可直接将结果登记到“模型与实验”。完整协议的实验会获得比较组 ID；内容相同的重复导入是幂等操作，新内容保留为新记录。SQLite 保存在 `runs/registry.sqlite3`；JSON 导出用于备份与迁移。

```bash
.venv/bin/python workflow/registry.py import \
  --input runs/evaluation-controls/registry-import.json
.venv/bin/python workflow/registry.py export \
  --output runs/registry-backup.json
```

每周一上海时间 10:00，工作台核对官网默认榜前五，同时持续跟踪 AlphaFold 3、Protenix-v1 的两份记录、Protenix-v2、Mol-1 和 ESMFold2。换榜时保留旧快照，记录新进、离榜、名次和版本变化。若窗口或目标数量变化，复算新旧两期共同目标后再解释涨跌。若官网无法核验，保留上一次成功快照及日期。

在 workspace 根目录可离线复核本次快照。

```bash
python3 scripts/track_arena.py
```

脚本只读取本地文件。更新时先保存官网默认筛选和名次到 `research/arena-default.json`，再从同一版官网数据更新 `catalog/external-benchmarks.json` 与 `app/data/arena.json`。确认来源哈希一致后执行以下步骤。

```bash
python3 scripts/track_arena.py --save
python3 scripts/track_arena.py
.venv/bin/python evaluation/check_library.py
python3 scripts/build_comparison.py
```

`--save` 检查筛选条件、家族名次、样本量、均值和三档成功率，按官网日期把记录写入 `catalog/arena-history/`，并同步首页数据。已有日期的快照若发生实质变化，脚本会停止，需核对官网修订记录。更新模型时另存仓库、许可、论文、checkpoint 和配置。实际运行基线要经过独立测试才更换。

## 10. 当前可验证的边界

这是一个本机研究工作台：真实 WebGL、PDB/mmCIF、几何计算、DockQ、候选比较、Slurm 计划和本地记录已经有运行证据。没有实际 GPU 模型预测，也没有真实集群吞吐测量。尚未实现商业套件的整套量子化学、自由能、分子准备、企业权限/审计、远程多租户作业服务或经过验证的 `.mae`/`.ph4` 互操作。

提供的 React 教学实验室只演示合成几何、seed/sample 编号和循环机制。它的 PAE 风格矩阵、表面着色、预设接触标签和动画不进入本评估后端或模型排名。
