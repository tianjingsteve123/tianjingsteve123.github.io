# AF3 类模型的训练开放到哪一步？

能用自己的结构更新权重，离复现作者的成绩还有多远？先按下面四个问题选择代码库。读到 Mol-1 和 OpenDDE 时，比较两者在没有 checkpoint 时的行为。再追踪 OFold 的损失函数，判断哪些预测真正参与了梯度计算。

## 1. 核验范围与判断方法

**AF3-like 模型训练开放度核验｜2027-01-01**

不能把“训练和微调公开最全”简单归为 OpenFold3、OFold、Mol-1 三家。OpenFold3、Protenix-v1、Boltz-1 都应进入公开预训练工程的主要候选；OFold 和 Mol-1 也有真实训练与随机初始化路径，但原始预训练配方和数据的公开完整度必须另行判断。Mol-1 的优势之一是明确的自有数据微调文档。

本次比较限于官方公开发布，按固定 GitHub 提交审查文档、训练入口、checkpoint 分支、损失、数据说明、版本与许可。没有安装依赖、运行训练、下载完整大型训练集或重算论文成绩。“有”表示公开实现证据，不表示本地运行成功；“未见”限于所检查的官方版本，不覆盖所有社区分支。

四项分别判断：L1有训练入口；L2有自有数据微调路径；L3支持随机初始化并进入训练；L4能重建作者完整预训练数据、阶段配方和成绩。L3既可能只提供可用训练工程，也可能附带完整初训配置，不能抹掉两者差别。L4还要区分材料是否齐备和是否真正完成复现。

## 2. 十二个模型与版本的训练能力

| 模型/版本 | L1 训练入口 | L2 自有数据微调 | L3 随机初始化训练 | L4 作者原始预训练与成绩 |
|---|---|---|---|---|
| OpenFold3；preview与当前OpenBind-0分别看 | 有 | 可接入要求格式；通用non-PDB工作流仍待完善 | 有初训及分阶段配置 | preview数据发布证据强；当前OpenBind-0不能直接继承；成绩未复现 |
| Protenix-v1 | 有 | 有CIF、MSA、模板等流程 | 有，默认可不加载checkpoint | 作者蒸馏集与完整混合配方公开对应仍有缺口 |
| Protenix-v2 | 共享代码有相关配置 | 未确证v2完整公开工作流；原权重不开放 | v2完整训练链未确证 | 不能按v1开放程度计入 |
| OFold Medium/High | 有 | Runner支持自有结构与预训练加载 | 有，代码明确构造新模型 | 默认EDM训练与论文完整损失/课程存在实质差距 |
| Mol-1 | 有 | 官方小规模流程明确 | 有，可不加载checkpoint | 完整原始预训练/合成数据和流程未闭合 |
| Boltz-1 | 有；当前配置有路径漂移 | 有数据加工与加载预训练路径 | 有 | 结构/置信训练及重要数据公开；精确复现未验证 |
| Boltz-2 | 部分训练组件公开 | 未见完整官方端到端流程 | 未见完整官方预训练启动配方 | 官方仍将训练更新列为coming soon |
| OpenDDE-v1 | 有统一微调runner | 有，受限配置 | 现成runner必须加载checkpoint | 未见完整原始预训练交付 |
| OpenDDE-v2 | 有统一微调runner | 有，受限配置 | runner同上；另有tiny随机模型优化测试源码 | tiny测试不构成完整预训练复现 |
| IntelliFold-v1 | 未见受支持入口 | 未见受支持流程 | 未见完整流程 | 未证实 |
| IntelliFold-v2 | 未见受支持入口 | 未见受支持流程 | 未见完整流程 | 未证实 |
| Chai-1 | 未见受支持入口 | 未见受支持流程 | 未见完整流程 | 未证实 |

## 3. 最影响结论的版本与实现细节

### 3.1 OpenFold3的优势是成套训练工程及preview数据发布

公开初训配置包含weighted PDB、长/短单体、无序PDB和RNA蒸馏及采样权重，另有分阶段微调配置。AWS登记明确提供OpenFold3-preview训练数据，包括约13M MGnify长单体。当前默认checkpoint则是OpenBind-0，训练cutoff和架构已有变化，必须分别对齐。自有数据也要满足其CIF、完整序列、未解析残基、MSA和缓存格式；README仍把通用non-PDB训练流程列为Upcoming。[训练文档][of3train] [初训配置][of3config] [数据登记][of3data] [当前模型说明][of3readme]

### 3.2 Protenix-v1必须纳入，但第四级不能直接画勾

train_demo不加载checkpoint，finetune_demo显式加载v1参数；预处理、MSA、模板及RNA MSA流程均公开。但v1技术报告附录A写明原训练包含约13M单体蒸馏和约14k无序蒸馏，当前默认weightedPDB配置及full下载清单没有形成这两项完整公开数据与混合配方的对应。本次未找到完整交付，不宣称它们在任何地方绝不存在。[训练文档][ptxtrain] [数据下载脚本][ptxdata] [v1报告][ptxpaper]

### 3.3 OFold的缺口比“改个配置开关”更具体

公共Runner固定使用denoising_criterion，默认compute_auxiliary_heads=False；该criterion对应EDM坐标损失。即使打开辅助头的前向计算，也不能据此认为distogram/confidence损失、detached 20-step mini-rollout监督已经接入。完整论文配方需要额外接线、调度及验证。训练forward缺省使用配置中的recycles，未提供msa_indices时使用全部准备好的MSA行；README的每轮MSA采样对应predict路径，不能替代训练路径核查。[Runner][ofoldrunner] [criterion][ofoldloss] [model][ofoldmodel]

技术报告Table 5的两阶段为512-token/64噪声样本与768-token/32噪声样本，trunk均U{1…10}；第二阶段有EDR和detached 20-step confidence rollout。ERMA是ERM-aware领域重加权，EMA是参数指数平均。用户提供的这些区别得到支持。[技术报告，PDF第18—19页][ofoldpaper]

### 3.4 Mol-1既能微调，也有随机初始化训练分支

训练器先构造Mol(config)，仅在checkpoint配置非空时加载参数。因此不能称它“只能微调”。但最明确交付的是自有CIF→预处理→protein MSA→微调→预测的流程；这份流程生成unpaired protein MSA，关闭RNA MSA和templates，默认没有验证集。据作者文档，默认微调配置使用 384-token 裁剪，每个结构有 48 个扩散噪声样本，可在一张配备 95 GiB 显存的 GPU 上运行。这里的 95 GiB 指显卡容量，本次未测量峰值显存占用。训练时的噪声实例数和推理时的输出样本数应分别计数。数据说明明确指出辅助档不含结构mmCIF、bioassembly dict和training indices；本次检查也未建立完整合成预训练数据已公开交付的证据。[微调文档][molft] [训练器][moltrain] [数据说明][moldata]

### 3.5 Boltz-1与Boltz-2需要分开

Boltz-1公开结构和confidence训练、PDB/OpenFold蒸馏数据及自有mmCIF处理，但当前三份YAML仍引用boltz.model.model.Boltz1，实际类路径已变为boltz.model.models.boltz1.Boltz1，存在静态可见的模板漂移。Boltz-2已有training_step、结构损失及v2数据模块，不能说完全没有训练代码；README仍明确完整训练更新coming soon，现有训练指南针对Boltz-1，不能因此认为完整结构加affinity训练已经交付。[训练指南][boltztrain] [配置][boltzconfig] [README][boltzreadme]

### 3.6 OpenDDE-v1/v2现在都能走统一的最小微调入口

默认只训练diffusion；all可扩至trunk和distogram，但confidence仍冻结，v2的constraint_embedder也冻结。该runner关闭MSA、templates及RNA MSA，并无条件加载checkpoint。这些限制属于这个微调入口，不能写成模型推理不支持MSA或模板。v2有tiny随机模型优化一步的测试源码，本次未执行，也不等于原模型全尺寸预训练。[微调runner][ddefinetune] [模型注册][dderegistry]

### 3.7 IntelliFold-v1/v2和Chai-1属于已确认开放推理、未找到受支持完整训练流程的对照

IntelliFold有训练数据组件，但当前CLI以v2 JAX推理为中心，v1历史README/树同样没有完整训练交付；旧PyTorch runner仍支持v1/v2推理。Chai-1的发布实现加载TorchScript核心模块，已检查的官方树与文档未提供完整训练/微调runner。这不等于第三方技术上不能开发训练能力。[IntelliFold当前][intellireadme] [IntelliFold v1历史][intelliv1] [Chai-1][chai]

## 4. 许可需要带入比较的具体事实

- Protenix-v2权重的官方声明是proprietary/confidential、非开源许可；这比“v1/v2许可未必相同”更明确。同页末尾笼统Apache声明不能覆盖该例外。[v2声明][ptxlicense]
- OpenDDE代码和v1权重按README为Apache-2.0；v2权重及衍生模型使用独立Community License。[许可说明][ddelicense]
- 当前OFold主仓MIT；官方Medium与High模型卡在本次固定revision均明确将权重以MIT发布。历史镜像必须另看，不能混为当前分发。[代码许可][ofoldlicense] [Medium卡][mediumcard] [High卡][highcard]
- OpenFold3代码/参数的Apache-2.0与preview数据的CC BY 4.0是不同许可对象。Mol-1本次确认代码Apache-2.0，未独立完成全部权重与上游数据许可审计。没有用仓库顶层LICENSE为整套数据供应链背书。

## 5. 按目标选择候选

- 改架构、研究大规模预训练：优先深入OpenFold3和Protenix-v1；Boltz-1是公开材料较全的基线，需先修正当前模板兼容性。
- 自有结构微调：Mol-1、Protenix-v1的流程较明确；OFold也有可配置Runner，但要先确定需要训练的损失与模块。
- 受限diffusion/trunk适配：OpenDDE-v1/v2有直接入口，需接受或自行补足MSA/template/confidence边界。
- 完整重训作者模型并重现成绩：目前不能给上述任何项目无条件L4结论。OpenFold3-preview的数据交付证据尤其强；当前OpenBind-0仍需独立核对版本映射。

## 6. 固定版本记录

| 仓库 | 本次核验提交 |
|---|---|
| aqlaboratory/openfold-3 | 914f5877c2bbd93f4edfb35d9dfab51319f2611d |
| bytedance/Protenix | 85767b811c40ed46e73a9b39519cf6bfca8701ba |
| valhalla-technology/OFold | b0dec8457f9fe354817ac2a6efc5405640cd7bb6 |
| molence/Mol-1 | 442a4df50f0b299c52dc89d0fd30491cae39f0a8 |
| jwohlwend/boltz | b1ebfc46ecf57f5414e0d1a6f9027bbb122c53bc |
| aurekaresearch/OpenDDE | 41f404af54df1a810c22d256cc9f314dbbf9a149 |
| IntelliGen-AI/IntelliFold | 9c131b2aa5874e78196deb0e559cd1b934c6bb3e |
| chaidiscovery/chai-lab | 27e6055bed9e2abeb455674108aaec453a42d84e |

[of3train]: https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/docs/source/training.md
[of3config]: https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/examples/training_yamls/initial_training.yml
[of3data]: https://registry.opendata.aws/openfold3/
[of3readme]: https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/README.md
[ptxtrain]: https://github.com/bytedance/Protenix/blob/85767b811c40ed46e73a9b39519cf6bfca8701ba/docs/training_inference_instructions.md
[ptxdata]: https://github.com/bytedance/Protenix/blob/85767b811c40ed46e73a9b39519cf6bfca8701ba/scripts/database/download_protenix_data.sh
[ptxpaper]: https://github.com/bytedance/Protenix/blob/85767b811c40ed46e73a9b39519cf6bfca8701ba/docs/PTX_V1_Technical_Report_202602042356.pdf
[ofoldrunner]: https://github.com/valhalla-technology/OFold/blob/b0dec8457f9fe354817ac2a6efc5405640cd7bb6/ofold/runners/runner.py#L192
[ofoldloss]: https://github.com/valhalla-technology/OFold/blob/b0dec8457f9fe354817ac2a6efc5405640cd7bb6/ofold/model/training.py
[ofoldmodel]: https://github.com/valhalla-technology/OFold/blob/b0dec8457f9fe354817ac2a6efc5405640cd7bb6/ofold/model/model.py
[ofoldpaper]: https://github.com/valhalla-technology/OFold/blob/b0dec8457f9fe354817ac2a6efc5405640cd7bb6/report/OFold-Technical-Report.pdf
[molft]: https://github.com/molence/Mol-1/blob/442a4df50f0b299c52dc89d0fd30491cae39f0a8/docs/finetune.md
[moltrain]: https://github.com/molence/Mol-1/blob/442a4df50f0b299c52dc89d0fd30491cae39f0a8/mol/runner/train.py
[moldata]: https://github.com/molence/Mol-1/blob/442a4df50f0b299c52dc89d0fd30491cae39f0a8/docs/data_sources.md
[boltztrain]: https://github.com/jwohlwend/boltz/blob/b1ebfc46ecf57f5414e0d1a6f9027bbb122c53bc/docs/training.md
[boltzconfig]: https://github.com/jwohlwend/boltz/blob/b1ebfc46ecf57f5414e0d1a6f9027bbb122c53bc/scripts/train/configs/structure.yaml#L78
[boltzreadme]: https://github.com/jwohlwend/boltz/blob/b1ebfc46ecf57f5414e0d1a6f9027bbb122c53bc/README.md
[ddefinetune]: https://github.com/aurekaresearch/OpenDDE/blob/41f404af54df1a810c22d256cc9f314dbbf9a149/runner/finetune.py
[dderegistry]: https://github.com/aurekaresearch/OpenDDE/blob/41f404af54df1a810c22d256cc9f314dbbf9a149/opendde/config/model_registry.py
[ddelicense]: https://github.com/aurekaresearch/OpenDDE/blob/41f404af54df1a810c22d256cc9f314dbbf9a149/README.md
[intellireadme]: https://github.com/IntelliGen-AI/IntelliFold/blob/9c131b2aa5874e78196deb0e559cd1b934c6bb3e/README.md
[intelliv1]: https://github.com/IntelliGen-AI/IntelliFold/blob/98ce79cb336b8f13504b89440f8f564b404cfeef/README.md
[chai]: https://github.com/chaidiscovery/chai-lab/blob/27e6055bed9e2abeb455674108aaec453a42d84e/README.md
[ptxlicense]: https://github.com/bytedance/Protenix/blob/85767b811c40ed46e73a9b39519cf6bfca8701ba/README.md#L26
[ofoldlicense]: https://github.com/valhalla-technology/OFold/blob/b0dec8457f9fe354817ac2a6efc5405640cd7bb6/license.md
[mediumcard]: https://huggingface.co/valhalla-technology/ofold-medium/blob/acb7933ad183ba6bf834d9fba4e4a2d793b06390/README.md
[highcard]: https://huggingface.co/valhalla-technology/ofold-high/blob/b88d88a7b571958d939681bf6584ee93cffc6b75/README.md

