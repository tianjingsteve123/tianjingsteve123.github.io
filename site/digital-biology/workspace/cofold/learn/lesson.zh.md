# AF3 学习与实验路线

从一次可解释的预测开始，沿源码追踪训练和推理，再用逐例实验判断增加一个模型是否值得。课程的三条主线是 **AlphaFold Server、OpenFold3 源码、多模型评估**。中文和英文正文分别提供，页面右上角可以切换。

## 01 · 读懂 AlphaFold Server

先读 [Server 逐段伴读](../server-guide/)，再结合 [AF3 架构逐模块](../architecture/) 追踪一条输入如何变成坐标与置信度。架构图上的模块可以点击；每节连接官方 AF3 与 OpenFold3 的固定版本源码。

本阶段应能解释 protein、DNA/RNA、ligand 和 covalent bond 怎样输入；为什么 token 数不等于原子数；MSA 与 template 提供什么证据；pLDDT、PAE、ipTM 和 ranking score 分别能回答什么。旧 Guide 与新版 FAQ 的差异在原段旁列明。

**完成标准：** 从一个下载结果包说明输入、seed、sample、置信度和坐标文件的对应关系；能指出高置信度仍不能证明结合或药效。

## 02 · 沿 OpenFold3 源码运行训练与推理

[训练与数据实验课](../openfold3-guide/) 从安装、固定 checkpoint、准备数据讲到初训、恢复、微调和预测。[训练推理调用链](../model-walkthrough/) 逐层解释 `forward`、loss、`detach`、`backward` 与 checkpoint 的关系。

| 研究问题 | 进入课程 |
|---|---|
| seed、trunk、recycle、sample 和 diffusion step 怎样计数？ | [循环与 GPU 执行](../runtime/) |
| 最后一轮反传为什么能训练共享更新？与 Looped Transformer 有何不同？ | [架构第 12、20–22 节](../architecture/)与[执行调用链](../model-walkthrough/) |
| BioIR、cuEq 和 Fold-CP 各在什么层工作？ | [运行时与并行](../runtime/) |
| 选择哪个训练基座？哪些公开材料仍缺失？ | [12 个模型/版本的四级训练核验](../training-audit/) |
| 某个函数的输入、返回和控制流在哪里？ | [OF3 源码浏览器](../source/)与[官方 AF3 源码浏览器](../af3-source/) |

源码浏览器索引两库的 5,176 个函数定义，核心路径有 111 条专门解释。自动索引不等于所有函数都经过逐项人工解读。每个函数明确显示是否有机制注释。

**完成标准：** 保存有效配置、代码 SHA、checkpoint、输入和输出；能说明前几轮为何保留数值却截断梯度，区分独立训练噪声样本、推理采样步骤和候选结构数。

## 03 · 用多模型评估回答实际问题

打开[评估工作台](../)，选择共享目标集合上的两个模型；再用[评估教程](../evaluation/)核对原子对应、指标与成本。先看同分案例，再看只被某一个模型命中的案例。库中包含蛋白–肽、蛋白–小分子、环肽、DNA 和多个抗体界面实验结构。

一次可信的比较要固定目标分母、checkpoint、MSA/模板设置、sampling budget、选择策略与失败计数。Oracle union coverage 只说明候选集合的潜在互补性，不能当作真实部署中无需真值的选择器成绩。展示的实验坐标也不等于模型预测坐标。

**完成标准：** 输出逐目标配对 CSV，报告两者都成功、仅 A、仅 B、都失败；在保留分母的前提下说明额外覆盖与额外 GPU 成本。

## 课程交付与验证边界

本轮完成了源码定位、数学与几何控制、配置静态检查、网页交互和链接验证。课程保留可部署步骤与 Slurm 路径；没有在 GPU 集群执行 AF3-like 训练、推理或实测吞吐。完整预训练复现还需要数据、混合配方、软件环境与评测成绩的独立验收。

[AF3 models deep dive 总览](../deep-dive/)保留六部分研究框架。新课程将其中的机制、源码和评估逐项展开。工作台首页的“教程与 Workspace”可以返回本路线。
