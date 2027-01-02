# 72个抗癌候选分子：GitHub深度核查

从12个设计面板、选择性评分与超短轨迹，走到可检验的药物研发假说。

核查日期：2027-01-02。原项目：[anton-shuravin/anticancer-molecules-72](https://github.com/anton-shuravin/anticancer-molecules-72)。固定提交：`a1ca05d2c01704c0d43b33bc8e256af513fe364d`。

**研究结论：值得收藏的是可检查的结构设计假说，以及公开负面结果带来的方法价值。当前不能把72个计算分子称为72个有效抗癌药，也不能作为已验证的AI制药成功案例或临床BD资产池。**

阅读依据：特洛伊生物2027年1月2日文章截图《一场横跨12大耐药癌靶点的“分子狩猎”：72个抗癌候选小分子是如何被设计出来的？》。已读取原仓库README、论文TeX、方法页、关键结果文件与检查脚本，独立聚合数据并抽查结构。未取得微信全文，未重跑MD、合成或生物实验。大型OpenMM notebook读取失败，其内部运行分支仅引用社区核查，并与公开结果及测试脚本交叉确认。

## 1. 四个数字，先建立证据尺度

| 事实 | 本次核查结果 | 应当怎样理解 |
| --- | --- | --- |
| 72个分子 / 12个面板 | leads.csv中每组6个 | 计算设计名单，尚无该系列实测药效 |
| 444条局部轨迹 | 单条正式采样128 fs，即0.128 ps | 数量不能替代时间尺度或收敛性 |
| 47 → 28 | 换用整分子留出RMSE参照后，超过参照的数量变化 | 描述统计，不是成功率或显著性检验 |
| 29/72 | 去掉受体形变项后，所有盐浓度下仍有正裕度 | 结果明显依赖能量模型假设 |

项目作者为Anton Shuravin，所核查版本发布于2026年12月31日，附预印本、结构、反应路线、离线查看器及验证脚本。README链接[Zenodo DOI](https://doi.org/10.5281/zenodo.25833927)。本专题固定版本，不用星数、文件规模或漂亮的三维图代替实验验证。

方法核心是反应模板约束的化学空间、结构准备、经验校准的物理评分和局部动力学。本次材料没有给出足以验证“特定生成式AI模型带来突破”的模型对照、训练或消融证据，适合归类为计算药物设计研究。

12指设计面板，不等于12个独立基因或12种耐药突变：KRAS占两个面板；PARP1与WRN研究的是特定肿瘤背景中的依赖和合成致死。

来源：[README](https://github.com/anton-shuravin/anticancer-molecules-72/blob/a1ca05d2c01704c0d43b33bc8e256af513fe364d/README.md)；[论文TeX全文](https://github.com/anton-shuravin/anticancer-molecules-72/blob/a1ca05d2c01704c0d43b33bc8e256af513fe364d/paper/anticancer_small_molecules_72.tex)。

## 2. 设计逻辑：先限定化学可行性，再评价选择性

| 环节 | 公开方法 | 真正需要回答的问题 |
| --- | --- | --- |
| 反应空间 | 第一步Suzuki–Miyaura偶联；第二步在SNAr、Buchwald–Hartwig、酰胺化、还原胺化、醚化中选择 | 模板能连接分子图，是否也有实际底物适用性、可分离产物与收率？ |
| 理化筛选 | PAINS/Brenk警示、合成可及性、分子量、旋转键；四个面板加入CNS理化门槛 | 溶解度、渗透、外排和脑内游离暴露是否实测成立？ |
| 结构准备 | 目标与WT/同源蛋白配对，并加入hERG、CYP3A4反靶点 | 链、突变、口袋、核苷酸状态、质子化和金属配位是否正确？ |
| 评分与校准 | 静电、GB去溶剂化、Lennard–Jones、氢键、表面积、配体应变、受体形变等项 | 能否预测新系列排序与目标/对照差值，而非只拟合既有亲和力？ |
| 局部轨迹 | 48个口袋水分子、局部活动壳层；刚性与柔性水模型 | 是短时几何响应，还是足以支持热力学、动力学判断的独立采样？ |

值得借鉴的是把反靶点、合成约束、应变和几何质量放入筛选。局限在于这些层可能共用结构、参数与评分假设；层数增加不自动等于独立证据增加。

**坐标保存到0.001 Å只是文件分辨率，不是预测达到千分之一埃的实验精度。** 零碰撞、正确价态与合理氢键是必要质量控制，无法证明目标结合、抑制作用或肿瘤杀伤。

来源：[方法页](https://github.com/anton-shuravin/anticancer-molecules-72/blob/a1ca05d2c01704c0d43b33bc8e256af513fe364d/physical/methods.html)；[结构与路线检查](https://github.com/anton-shuravin/anticancer-molecules-72/blob/a1ca05d2c01704c0d43b33bc8e256af513fe364d/tests/verify_structures_and_routes.py)。

## 3. 12个面板：靶点—通路—适应症—BD问题

以下是机制对应的研究人群，**不是这些分子的临床入组或获批适应症**。BD问题为本专题分析；所有面板均缺少该系列的实验药效和人体证据。

| 面板 / 靶点 | 通路与疾病分层 | 产品差异化与BD尽调问题 |
| --- | --- | --- |
| P01 · KRAS G12D；Y96D/R68S/H95D | RAS–RAF–MEK–ERK；分型的胰腺癌、CRC、NSCLC | 原发与继发耐药分别测试；覆盖什么核苷酸状态，是否保留WT窗口？ |
| P02 · TP53 Y220C | p53折叠稳定、转录恢复与凋亡；Y220C跨癌种分层 | 结合后是否恢复p53功能？需构象、转录和匹配基因型细胞证据。 |
| P03 · KRAS G12V/G12R | RAS–MAPK；G12V跨癌种，G12R尤其涉及胰腺癌 | 是否真正覆盖不同突变？先处理G12R的受体构象敏感性。 |
| P04 · EGFR L858R/T790M/C797S | EGFR→MAPK、PI3K–AKT；后线耐药NSCLC | 复合突变、cis/trans关系、旁路耐药、WT窗口和脑内暴露；CNS规则不等于脑转移疗效。 |
| P05 · IDH1 R132H | D-2HG异常生成与表观遗传调控；优先对应IDH突变弥漫性胶质瘤 | 2-HG抑制、游离脑暴露及对既有IDH药物的增益；不可直接外推到所有IDH1突变胆管癌/AML。 |
| P06 · PIK3CA H1047R | PI3Kα–AKT–mTOR；分型乳腺癌、子宫内膜癌等 | 突变选择性与抗肿瘤剂量下的代谢窗口；WT评分较弱不证明避免高血糖。 |
| P07 · PARP1 > PARP2 | DNA损伤修复、PARP trapping、HRD/BRCA背景 | 实测PARP1/2选择性、trapping、正常细胞窗口与HRD依赖；适合考虑最小前瞻验证。 |
| P08 · BRAF V600E / αC-OUT | RAF–MEK–ERK；黑色素瘤、CRC、甲状腺癌及特定胶质瘤 | 单体/二聚体、反馈与反常激活、癌种特异组合需求；当前评分和主结构需先补核。 |
| P09 · ALK G1202R及复合突变 | ALK→MAPK、PI3K–AKT等；后线ALK融合阳性NSCLC | 不同复合耐药突变覆盖、CNS暴露与现有药物比较；构建体必须与患者变异对应。 |
| P10 · BCR–ABL1 / T315I背景 | ABL→STAT5、RAS/MAPK、PI3K；Ph+ CML/ALL | 先厘清正构与变构口袋；当前位点入口指向变构口袋，ATP位点支路待补。 |
| P11 · BTK C481S/L528W | BCR–BTK–PLCγ2/NF-κB；CLL、MCL等 | 不同耐药背景的功能抑制、同源激酶谱与安全窗；当前低裕度不足以支持优先开发。 |
| P12 · WRN helicase | 复制压力与MSI-H/dMMR依赖；CRC、子宫内膜癌等 | 区分WRN抑制与一般细胞毒，做MSI/MSS差异及救援；基因依赖不直接证明化合物有效。 |

WRN的MSI选择性依赖有原始研究支持，但不能转移为本系列分子的有效性证据。IDH药物已有真实临床参照：FDA于2024年批准vorasidenib用于特定IDH突变的2级星形细胞瘤/少突胶质细胞瘤，依据INDIGO（NCT04164901）。这是竞品与证据门槛参照，并非本项目的试验。

来源：[作者面板登记](https://github.com/anton-shuravin/anticancer-molecules-72/blob/a1ca05d2c01704c0d43b33bc8e256af513fe364d/README.md)；[WRN原始研究](https://www.nature.com/articles/s41586-019-1102-x)；[FDA / INDIGO](https://www.fda.gov/drugs/cancer-approvals/fda-approves-vorasidenib-grade-2-astrocytoma-or-oligodendroglioma-susceptible-idh1-or-idh2-mutation)。

## 4. 独立复算：哪些数字成立，解释如何收紧

本次从文件树重新计数：372个PDB、744个SDF、444个轨迹JSON；读取leads.csv确认72行、12组、每组6个。没有逐一重算372个复合物的全部碰撞与氢键。

下面是对作者已公布结果的独立聚合，**不是重新运行评分或外部实验验证**。

| 复核项 | 结果 | 解释 |
| --- | --- | --- |
| 150 mM裕度 > 逐结构留出RMSE 0.7826 kcal/mol | 47/72 | 与README一致；不代表47个已证明选择性 |
| 150 mM裕度 > 整分子留出RMSE 1.1496 kcal/mol | 28/72 | 参照改变后计数减少；也不是宣布其余44个无效 |
| 全部8个盐浓度均超过逐结构RMSE | 45/72 | 共享模型参数的盐扫描不是8次独立验证 |
| 去掉受体形变项，全部盐浓度仍为正 | 29/72 | 固定姿势下结论敏感；不等同重新优化后的预测 |
| 最限制裕度的对照为hERG或CYP3A4 | 36/72 | 一半headline margin是安全反靶点差值，应与突变/WT选择性拆开 |
| 轨迹中Fe–含氢C距离曾 <4.50 Å | 6/72 | 静态通过不保证动态一直通过；距离本身也不证明代谢或毒性 |

上述6个分子为P03_02、P03_05、P03_06、P04_06、P10_03、P12_03。

来源：[leads.csv](https://github.com/anton-shuravin/anticancer-molecules-72/blob/a1ca05d2c01704c0d43b33bc8e256af513fe364d/results/leads.csv)；[留出验证结果](https://github.com/anton-shuravin/anticancer-molecules-72/blob/a1ca05d2c01704c0d43b33bc8e256af513fe364d/results/validation.json)。

## 5. 选择性分数：关键是差值误差如何传递

正裕度表示目标评分比最有利的对照更好；多目标面板还要求最差目标保留窗口。这个目标比只报目标对接分数更有价值，但仍是经验校准的近似评分，不能等同严格的相对结合自由能FEP。

两次亲和力预测相减后的选择性误差，取决于目标与对照误差的协方差。单个亲和力的RMSE既不是每个差值的置信区间，也不是普适安全阈值。跨hERG、CYP3A4与癌靶点的评分可比性尤其需要配对实验校准。

下表是模型内部比较，不能据此排列跨靶点的临床开发优先级。

| 面板 | 最佳分子 | 最佳最差对照裕度 / kcal·mol⁻¹ | 超过0.7826的数量 |
| --- | --- | --- | --- |
| P01 | P01_01 | 1.8106 | 6/6 |
| P02 | P02_01 | 3.0748 | 6/6 |
| P03 | P03_01 | 1.9400 | 5/6 |
| P04 | P04_01 | 3.2056 | 2/6 |
| P05 | P05_01 | 1.6161 | 6/6 |
| P06 | P06_01 | 1.7318 | 5/6 |
| P07 | P07_01 | 2.9966 | 6/6 |
| P08 | P08_01 | 0.6890 | 0/6 |
| P09 | P09_01 | 1.7525 | 4/6 |
| P10 | P10_01 | 0.7880 | 1/6 |
| P11 | P11_01 | 0.4200 | 0/6 |
| P12 | P12_01 | 2.3080 | 6/6 |

来源：[能量差值分解](https://github.com/anton-shuravin/anticancer-molecules-72/blob/a1ca05d2c01704c0d43b33bc8e256af513fe364d/results/contrast.csv)；[全部能量项](https://github.com/anton-shuravin/anticancer-molecules-72/blob/a1ca05d2c01704c0d43b33bc8e256af513fe364d/results/energies.csv)。

## 6. 校准审计：49个结构只覆盖五个家族

家族结构数为KRAS 12、TP53 10、PARP 16、EGFR 8、ALK 3。没有12个面板各自独立的外部测试。ALK仅3个结构，低误差不足以说明泛化稳定；新靶点、新口袋和新骨架仍需额外验证。

从fit.json逐点复算，汇总Pearson r为0.9388；在各家族内分别减去实验与预测均值后，合并r为0.8596。两个数回答不同问题：家族间位置也贡献汇总相关性，不能把0.9388全部解释为同一靶点内的分子排序能力。

整分子留出RMSE为1.1496 kcal/mol，高于逐结构留出的0.7826。同一个分子可能出现于多个结构；整分子留出更接近新化合物泛化问题，但仍不是新靶点外推或前瞻实验。

本次对五组GDP–KRAS配对留出结果独立相减，只有两组符号与仓库录入的实验值一致。四组共享BI-2865 WT参照，两个实验差值较小，**不能把2/5当作整体成功率**；它提示选择性差值应作为独立终点验证。

| 配对 | 实验WT−突变 | 整分子留出WT−突变 | 符号一致 |
| --- | --- | --- | --- |
| MRTX1133 · G12D | −1.100 | +1.769 | 否 |
| BI-2865 · G12C | +0.253 | −1.290 | 否 |
| BI-2865 · G12D | −0.909 | −0.858 | 是 |
| BI-2865 · G12V | −0.786 | −0.165 | 是 |
| BI-2865 · G13D | +0.280 | −2.999 | 否 |

单位kcal/mol；正值有利于突变体。本次复算仓库记录，未重新测量亲和力。仓库另有同分子不同测定条件的记录，这提醒读者先统一实验终点和条件；不能拿两项测定差异当作整个数据库的通用噪声下界。

来源：[逐折拟合数据](https://github.com/anton-shuravin/anticancer-molecules-72/blob/a1ca05d2c01704c0d43b33bc8e256af513fe364d/results/fit.json)；[实验记录](https://github.com/anton-shuravin/anticancer-molecules-72/blob/a1ca05d2c01704c0d43b33bc8e256af513fe364d/inputs/measurements/records.json)；[替代测定](https://github.com/anton-shuravin/anticancer-molecules-72/blob/a1ca05d2c01704c0d43b33bc8e256af513fe364d/inputs/measurements/replicates.csv)；[Issue #7](https://github.com/anton-shuravin/anticancer-molecules-72/issues/7)。

## 7. 444条MD：数量不能替代时间尺度

README规定0.5 fs步长、64 fs预热、128 fs正式观测。抽查P01_01_7RPZ：warmup_steps=128、steps=256、waters=48、33个保存帧，与时长一致。444×128 fs=56.832 ps只是各局部观测时长的算术和，不是一条连续轨迹，更不能合并为同一体系的收敛证据。

0.128 ps可检查初始结构附近的短时响应；不足以凭低RMSD或100%接触保留宣称长期稳定结合、平衡水桥占有率、驻留时间或解离动力学。局部水和活动壳层不等于充分平衡的全蛋白周期溶剂体系。

**OpenMM结果文件只有engine与topology两类键**，记录72个拓扑和8.6.1.dev-b399af4引擎版本，没有逐体系生产步数、能量时间序列或RMSD结果。测试脚本明确清除ATLAS_RUN_MD开关，因此“72个拓扑被检查”与“72个体系完成独立MD验证”必须分开。

Issue #5还称notebook没有保存输出、模拟为可选分支；大型notebook本次读取失败，该部分不能当作本次完整代码审计。公开结果JSON和测试脚本足以确认：归档尚不能证明完成72个独立生产模拟，更不能证明目标/对照选择性。

来源：[抽查轨迹](https://github.com/anton-shuravin/anticancer-molecules-72/blob/a1ca05d2c01704c0d43b33bc8e256af513fe364d/physical/trajectories/rigid/P01_01_7RPZ.json)；[OpenMM结果](https://github.com/anton-shuravin/anticancer-molecules-72/blob/a1ca05d2c01704c0d43b33bc8e256af513fe364d/results/openmm.json)；[notebook检查脚本](https://github.com/anton-shuravin/anticancer-molecules-72/blob/a1ca05d2c01704c0d43b33bc8e256af513fe364d/tests/verify_station_and_notebook.py)；[Issue #5](https://github.com/anton-shuravin/anticancer-molecules-72/issues/5)。

## 8. 两个结构抽查改变了解读

| 对象 | 本次独立检查 | 结论边界 |
| --- | --- | --- |
| P08_01 / BRAF 4XV3 | GLU600仅出现在B链；配体至A链最近重原子约3.08 Å，至B链约8.62 Å | 配体靠近缺少残基600坐标的A链，不能直接声称与V600E侧链相互作用。其余5个姿势未逐一重算。 |
| P10 / ABL | sites.json：5MO4选择AY7（asciminib），3K5V选择STJ（GNF-2）；P10_01质心距5MO4 AY7中心约2.77 Å | 两项入口均指向髓豆蔻酰变构口袋。不能宣称本系列完成ATP+变构双位点覆盖；12个P10姿势未逐一复算。 |
| P03 / KRAS G12R | 使用4QL3的六个压力测试裕度约−2.310至+0.001 kcal/mol | 原正选择性基本消失；需要构象集合和状态一致的实验。 |

这些检查不证明分子必然无效，却改变了可以提出的机制主张。ABL源结构含有两种药物，不代表输出的新分子已经覆盖两种口袋。

来源：[BRAF抽查坐标](https://github.com/anton-shuravin/anticancer-molecules-72/blob/a1ca05d2c01704c0d43b33bc8e256af513fe364d/physical/P08_01_4XV3.pdb)；[ABL抽查坐标](https://github.com/anton-shuravin/anticancer-molecules-72/blob/a1ca05d2c01704c0d43b33bc8e256af513fe364d/physical/P10_01_5MO4.pdb)；[位点定义](https://github.com/anton-shuravin/anticancer-molecules-72/blob/a1ca05d2c01704c0d43b33bc8e256af513fe364d/inputs/sites.json)；[RCSB 5MO4](https://www.rcsb.org/structure/5MO4)；[RCSB 3K5V](https://www.rcsb.org/structure/3K5V)；[Issue #3](https://github.com/anton-shuravin/anticancer-molecules-72/issues/3)；[Issue #4](https://github.com/anton-shuravin/anticancer-molecules-72/issues/4)。

## 9. 两步合成、新颖性与商业权益是不同问题

反应图闭合不等于实验成功。没有收率、纯度、稳定性及保护/脱保护成本，不能称“两步即可制得全部72个分子”；原料本身可能需要定制合成。

归档JSON记录70/111原料有PubChem注册，23/72分子的全部起始原料均注册。README把这进一步解释为供应商目录覆盖，但注册和SourceName数量不是现货证据。本次直接确认CID 131578873的两个来源仅为PATENTSCOPE和SureChEMBL，不能据此判断可采购。

Issue #6按Chemical Vendors字段给出69/111、22/72替代计数；本次未重查111种原料的实时供应，保留为待核。即使有目录，也需规格、纯度、库存和交期。

作者审计记录在指定数据库与阈值下没有匹配。本次读取归档结果，未重新执行全库检索。**无精确命中不等于新机制、创新药、无专利覆盖或自由实施**；结论受指纹、相似度阈值、互变异构、数据库时点和专利表示方式影响。

LicenseRef-AS-HAM-1.0是定制限制性许可，非MIT/Apache式开放授权。文本限制商业使用以及AI训练、评测、RAG等用途。企业评估需要厘清使用权与后续分子的权利安排；公开仓库和防御性披露声明不替代专利/FTO尽调。本专题只发布原创分析及链接，不镜像作者的分子库、坐标或代码。

来源：[新颖性与原料登记](https://github.com/anton-shuravin/anticancer-molecules-72/blob/a1ca05d2c01704c0d43b33bc8e256af513fe364d/results/novelty_audit_72_leads.json)；[许可全文](https://github.com/anton-shuravin/anticancer-molecules-72/blob/a1ca05d2c01704c0d43b33bc8e256af513fe364d/LICENSE)；[Issue #6](https://github.com/anton-shuravin/anticancer-molecules-72/issues/6)。

## 10. 社区审稿：哪些已核实，哪些仍待复核

作者已在README披露MRTX1133符号反转、KRAS构象敏感性、BRAF/BTK低裕度和超短时间窗。公开反例是优点。社区问题也不能未经核查就升级为定论，更不能把评论者的实验建议当成作者完成的工作。

| 问题 | 本次状态 | 下一证据 |
| --- | --- | --- |
| 汇总相关性、整分子留出、五组KRAS差值 | 已从fit.json独立复算 | 新骨架、新靶点与选择性差值的前瞻验证 |
| OpenMM仅拓扑归档 | 已查结果和测试；notebook内部仅引述Issue #5 | 实际运行体系、输出、时长、异常与验收标准 |
| BRAF残基600 / ABL口袋 | 各抽查一个结构，并核对P10位点入口 | 全量检查链、残基、突变与口袋 |
| 原料供应商计数 | 确认登记字段被过度解读，未重查全部供应商 | 日期化供应商目录、规格与库存 |
| 低应变门槛 | Issue #10称扩大自由构象搜索后17个主姿势、23个任意姿势超门槛；本次未重跑 | 公布参考构象、质子化、采样和收敛设置；同分子参考能平移不必然改变配对裕度 |
| CYP3A4轴向水 | Issue #9称静态输出缺少轴向水；本次未逐结构核查 | 检查原始配位与输出，测试准备方式敏感性 |

来源：[Issue #2](https://github.com/anton-shuravin/anticancer-molecules-72/issues/2)；[Issue #9](https://github.com/anton-shuravin/anticancer-molecules-72/issues/9)；[Issue #10](https://github.com/anton-shuravin/anticancer-molecules-72/issues/10)；[独立评论者分析仓库](https://github.com/Zephirx/anticancer-molecules-72-review)。以上是截至核查日的公开讨论，非同行评审结论。

## 11. 下一步：先验证一个可能失败的预测

优先级应由可证伪性、实验可行性和临床差异化决定。P07 PARP1/PARP2可作为方法验证候选：校准子集较大，配对终点明确，同系列存在预测梯度。这不代表该系列更可能成药。

本次核对反应记录：P07_01与P07_03共享三个起始原料中的两个；预测PARP1/PARP2裕度约2.997与1.161 kcal/mol。可在完成合成与质量确认后，预先登记选择性排序，开展同条件PARP1/PARP2生化比较和正交结合测定，保留已知阳性、低预测分子与干扰控制。排序被实验推翻同样有信息量。

之后再衔接靶点功能、PARP trapping、HRD/非HRD细胞对照与救援、溶解度及暴露。一般细胞毒不直接证明目标机制；计算pH分配比不等于肿瘤选择性。

计算复核应先修正结构与体系，再采用标准参数化、周期溶剂、多种子和明确收敛诊断。RMSD、自由能与动力学回答不同问题。RBFE/FEP应在合适同系映射、质子化和采样验证后加入。本专题没有执行这些模拟或实验。

来源：[P07结果](https://github.com/anton-shuravin/anticancer-molecules-72/blob/a1ca05d2c01704c0d43b33bc8e256af513fe364d/results/leads.csv)；[原料对应](https://github.com/anton-shuravin/anticancer-molecules-72/blob/a1ca05d2c01704c0d43b33bc8e256af513fe364d/results/novelty_audit_72_leads.json)；[评论者前瞻实验框架](https://github.com/Zephirx/anticancer-molecules-72-review/blob/main/EXPERIMENT_PLAN.md)。

## 12. 接入AI制药判断、JPM27与开发者生态

| 层面 | 本项目带来的判断 | 下一里程碑 |
| --- | --- | --- |
| 科学与药物资产 | 化学新颖性、结合、机制、细胞药效、体内暴露属于不同证据层级 | 真实合成、正交效力和选择性、可重复SAR、PK/PD |
| 公司与交易 | 仓库是研究者发布的计算材料，未据此核实72项临床项目、注册号或授权交易 | 有具名主体、资产、签约日期及条款后才纳入真实Deals |
| 人群与市场 | 2.5–3百万新发病例等是作者背景估计；本次未取得可重算的逐癌种去重表 | 变异重叠、治疗线、检测率、可及性和竞品共同决定人群，不能直接当销售TAM |
| 研发体系 | 输出组织与可视化利于审查；检查脚本不等于完整生成、筛选流程复现 | 候选总量、筛选损耗、负结果、引擎、参数、随机种子、环境 |
| GPU与DevRel | 潜在需求在构象集合、反靶点筛选、标准MD、多重复与自由能；当前无可引用GPU性能对照 | 在适当授权数据上比较ns/day、每个可复现排序的成本、失败率与不确定度 |
| 商业价值 | 买方需要可执行权益与差异化产品证据；公开化学图与受限许可不自动形成护城河 | 分别尽调许可、专利、数据权、开发权、对比药效和资本需求 |

与AI制药产业专题共同指向的判断是：候选生成和结果组织更容易后，正确的疾病问题、可靠验证、研发决策与可兑现权益仍然稀缺。JPM27可以用同一框架检验买方究竟为哪层证据付款。本项目目前适合放在Workspace的方法与证据研究中。

后续更新条件：版本修订、关键Issue答复、独立实验药效、结构/应变修正和完整MD归档。没有新证据时保留当前状态，不把项目活跃度变化升级为药物研发进展。

关联：[当AI成为基础设施，药企靠什么竞争？](/digital-biology/workspace/ai-pharma-infrastructure-2027/)；[JPM27靶点与BD专题](/digital-biology/deals/analysis/jpm27/?lang=zh)；[2027年初研究合集](/digital-biology/workspace/research-2027/)。
