# OpenFold3 实验课｜从一次权重更新到可复查的结构预测

同一条泛素序列跑出五个结构，能证明训练成功吗？要回答这个问题，先把三件事分开验收。推理要检查坐标和置信度，训练要检查参数更新和可恢复的检查点，复现论文还要对齐数据版本、采样预算、排名规则与评测分母。下面用同一份源代码串起这三条证据链。

本课核对了 [OpenFold3 官方文档](https://openfold-3.readthedocs.io/en/latest/index.html) 的 18 个页面。抓取时，18 份 Markdown 原文都与 [固定提交 914f587](https://github.com/aqlaboratory/openfold-3/tree/914f5877c2bbd93f4edfb35d9dfab51319f2611d) 一致。`latest` 会更新，以下代码说明只适用于该提交。命令用于在有相应硬件的环境中复核，本课没有把源代码核查当作 GPU 实验结果。

## 1. 先定版本，再定第一次实验

[安装指南](https://openfold-3.readthedocs.io/en/latest/Installation.html) 和 [Pixi 环境说明](https://openfold-3.readthedocs.io/en/latest/modern-conda-environments-with-pixi.html) 建议保持环境与硬件匹配。以下从已安装 Git、Pixi，且能使用 NVIDIA GPU 的 Linux 主机开始。推荐保留 `pixi.lock`、驱动和设备型号。官方早期规划基线为 CUDA 12.1 及 32 GB 显存，实际占用还取决于 token 数、MSA 深度、扩散并行度和内核。单卡能做推理，不代表同一输入能做反向传播。

```bash
git clone https://github.com/aqlaboratory/openfold-3.git
cd openfold-3
git checkout --detach 914f5877c2bbd93f4edfb35d9dfab51319f2611d
export OPENFOLD_CACHE="$PWD/.of3-cache"
mkdir -p "$OPENFOLD_CACHE"
nvidia-smi
pixi run -e openfold3-cuda12 python -c 'import torch; print(torch.__version__, torch.version.cuda, torch.cuda.is_available())'
pixi run -e openfold3-cuda12 run_openfold train --help
pixi run -e openfold3-cuda12 run_openfold predict --help
```

Pixi 的 feature 描述一组依赖，environment 是这些组的组合。CUDA 13 选 `openfold3-cuda13`，AMD 选对应的 ROCm 环境，Apple Silicon 的 MPS 与 CPU 走 `openfold3-base`。pip 安装应在独立环境中固定包版本，Docker 应记录镜像摘要和挂载目录。不同环境共用数据时，先检查工作节点对输入的读权限与输出目录的写权限。JIT 报缺 `nvcc` 时查 `CUDA_HOME`，链接器报 `-lcurand` 时查编译期 `LIBRARY_PATH`，运行时缺共享库再查 `LD_LIBRARY_PATH`。

### 1.1 权重名称是一条实验条件

推理前先配置权重。交互式 [安装脚本 L114–128](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/setup_openfold.py#L114-L128) 会从用户默认目录开始询问，直接按回车可能与刚才导出的 `OPENFOLD_CACHE` 不一致。下列命令把两个路径都写成同一个绝对路径，然后 [读取配置](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/setup_openfold.py#L331-L371)，避免下载和推理用到不同的目录。

```bash
pixi run -e openfold3-cuda12 python - <<'PY'
import json, os
from pathlib import Path
cache = str(Path(os.environ["OPENFOLD_CACHE"]).resolve())
config = {"openfold_cache": cache, "param_directory": cache,
          "selected_parameters": "default", "run_integration_tests": False}
Path("of3-setup.json").write_text(json.dumps(config, indent=2))
PY
pixi run -e openfold3-cuda12 setup_openfold --config of3-setup.json
cat "$OPENFOLD_CACHE/ckpt_root"
test -s "$OPENFOLD_CACHE/of3-ob-2025-06-30-174k.pt"
```

`OPENFOLD_CACHE` 下的 `ckpt_root` 指向参数所在目录，`runner.yml` 还会影响之后的预测。换终端时在仓库根目录重新导出相同的环境变量。单独验证从头训练时不必先取预训练权重。

| 系列 | 注册名及文件 | 该提交的版本约束 |
|---|---|---|
| OF3p / p1 | `openfold3-p1`，`of3_ft3_v1.pt` | `<0.4`，旧版 |
| OF3p2 | `openfold3-p2-145k` 或 `openfold3-p2-155k`，对应 `of3-p2-145k.pt` 或 `of3-p2-155k.pt` | `>=0.4,<0.4.4dev0`，旧版 |
| OpenBind-0 | `openbind-2025-06-30-174k`，`of3-ob-2025-06-30-174k.pt` | `>=0.5.0`，此提交的默认值 |

[参数说明](https://openfold-3.readthedocs.io/en/latest/parameters_reference.html) 中的图表和流程图存在版本差异。[注册表 L39–58](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/entry_points/parameters.py#L39-L58) 给 p2 的适用范围比概览图更窄，还把 p1、p2 列为 legacy。要重现 p2，应保存兼容的旧环境和文件校验值。`--inference-ckpt-name` 和 `--inference-ckpt-path` 二选一。直接传文件路径只解决文件定位，仍要验证架构和张量是否匹配。[检查点校验 L524–649](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/entry_points/validator.py#L524-L649)

## 2. 按官方训练页，从一批数据走到可以恢复的实验

[Training 第 1–2 节](https://openfold-3.readthedocs.io/en/latest/training.html) 给了两条路径。初次练习用官方子集，包含 8 个训练结构、4 个验证结构及相关特征。全量路径从 S3 同步预处理 PDB。单独下载 PDB 还缺少完整混合训练所需的蒸馏数据。

```bash
pixi run -e openfold3-cuda12 setup-pdb-subset
test -s datasets/train_pdb_subset.yaml
pixi run -e openfold3-cuda12 pytest -v -rs openfold3/tests/test_training_full.py -k smoke
```

[集成测试](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/tests/test_training_full.py#L15-L106) 会生成临时配置，调用真正的 CLI，把训练和验证 worker 设为 0，把 `epoch_len` 和 `max_epochs` 都设为 1。验收条件是子进程成功且生成 `*.ckpt`。看清 `PASSED` 与 `SKIPPED`，缺 GPU、命令或子集时测试可能跳过。临时目录里的检查点不适合长期保留。生成子集也可能先下载完整索引，应提前查看磁盘空间与网络条件。

要练习持续训练，用脚本生成的 [完整子集配置](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/scripts/datasets/pdb_subset_helpers.py#L493-L618) 做一次有明确终点的实验。以下命令在仓库根目录执行。第一次使用全新目录，避免 `last` 带入旧实验。

```bash
pixi run -e openfold3-cuda12 python - <<'PY'
from pathlib import Path
import yaml
from openfold3.entry_points.validator import TrainingExperimentConfig
cfg = yaml.safe_load(Path("datasets/train_pdb_subset.yaml").read_text())
out = Path("runs/subset-a")
if out.exists():
    raise SystemExit("Choose a new output directory")
cfg["experiment_settings"].update(output_dir=str(out), restart_checkpoint_path=None)
cfg["data_module_args"].update(epoch_len=4, num_workers=0, num_workers_validation=0)
cfg["pl_trainer_args"].update(max_epochs=2, log_every_n_steps=1,
                              check_val_every_n_epoch=1)
cfg["checkpoint_config"].update(every_n_epochs=1, save_last=True, save_top_k=-1)
TrainingExperimentConfig.model_validate(cfg)
Path("subset-a.yml").write_text(yaml.safe_dump(cfg, sort_keys=False))
PY
pixi run -e openfold3-cuda12 run_openfold train --runner-yaml subset-a.yml --seed 42 --data-seed 137
ls -lh runs/subset-a/checkpoints/
```

这里每卡 batch 为 1，单卡且不累积梯度，预期每个 epoch 有 4 次优化器更新，两个 epoch 合计 8 次。`epoch_len` 是抽样长度，和缓存里有几个不同结构是两件事。验证每个 epoch 一次，Lightning 还可能在开头做 sanity check。验收时确认两个完整 epoch 的步数递增、损失有限、验证有效样本数大于 0，且能从最后一个检查点继续运行。只看到第一批的日志还不足以确认参数已变化，学习率在 warmup 起点可能为零。

### 2.1 读懂 runner 文件

[Training 第 3 节](https://openfold-3.readthedocs.io/en/latest/training.html) 展示的是单 GPU 配置，[initial_training.yml](../source/?file=examples/training_yamls/initial_training.yml) 则是分布式多数据集模板。[train 入口](../source/?symbol=openfold3/run_openfold.py:train) 读取指定 YAML，再把 CLI 的 `--seed`、`--data-seed` 和精度选项写入对应字段，交给 `TrainingExperimentConfig` 校验，再启动 runner。[入口 L76–126](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/run_openfold.py#L76-L126) 同时接受两种 runner 参数拼法。

| 设置分组 | 具体要决定什么 | 容易误判的地方 |
|---|---|---|
| `experiment_settings` | 输出目录、训练种子、恢复方式 | 新实验用空目录，续跑沿用原目录 |
| `data_module_args` | 每卡 batch、epoch 抽样长度、数据种子、加载进程 | 数据种子省略时跟随训练种子。固定数据种子也要检查分布式分片 |
| `dataset_configs.train` 与 `validation` | 采样类型、裁剪、MSA、模板、损失权重 | 训练与验证需要不同的采样策略 |
| `dataset_paths` | 各数据集别名对应的物理文件 | 别名要逐项匹配，文件还要能在所有节点访问 |
| `model_update` | `presets: [train]` 加 `custom` 覆盖 | 一个设置可能位于 `settings.memory.train`，另一个在 `architecture.shared` |
| `pl_trainer_args` | 每节点设备、节点数、最大轮数、精度、验证频率 | `max_epochs: -1` 需要另设退出条件，首次实验宜有限 |
| `logging_config` 与 `checkpoint_config` | 日志去向、存盘频率、保留策略 | 无 W&B 时设 `wandb_config: null`，清除模板占位符 |

### 2.2 从单卡换到 256 卡，训练步数如何换算

在分片均匀、整除且没有丢弃批次时，单次更新消耗的样本数约等于每卡 batch × 每节点卡数 × 节点数 × 梯度累积步数。单卡示例的 `epoch_len=500` 对应约 500 步。初训模板是 `128000 ÷ (1 × 8 × 32 × 1) = 500` 步。把这份模板直接改成单卡会把两次存盘之间的间隔拉长到约 128000 步。减卡时应按期望更新步数重新算 epoch 长度，再核实全局步数。

[Training 第 4–5 节](https://openfold-3.readthedocs.io/en/latest/training.html) 的多节点命令需要配套的进程启动器。`cluster_environment: auto` 通过 `srun` 启动时由 Slurm 管理各 rank，直接在 sbatch 里执行 CLI 则由程序启动本地进程。显式交给 Slurm 时让 `--ntasks-per-node` 与 `devices` 一致，核对 world size，防止二次拉起。W&B 可选，开启时填写项目和实体，定期记录实际 lr、梯度范数、训练步、验证耗时和有效结构计数。

### 2.3 保存、恢复、换阶段与导出是四件事

| 目的 | 配置 | 实际恢复的内容 |
|---|---|---|
| 从头训练 | `restart_checkpoint_path: null` | 随机初始化模型和全新的优化器 |
| 断点续训 | `restart_checkpoint_path: last` 或完整检查点路径，默认关闭手动加载 | 由 Lightning 恢复模型、优化器、学习率调度与训练循环等已保存状态 |
| 新阶段微调 | 明确给出已存在的兼容文件，开启手动加载 | 装入模型与 EMA，按配置决定是否沿用步数，重新构造优化器 |
| 发布推理参数 | 从可信的完整训练检查点提取 EMA | 推理参数无法替代保存了优化器状态的训练检查点 |

[Training 第 6–7 节](https://openfold-3.readthedocs.io/en/latest/training.html) 的简例只给出了路径。若希望新阶段从 EMA 开始并重置优化器和时间计数，在已有训练 YAML 中替换这一段，并把路径改成已有文件。

```yaml
experiment_settings:
  mode: train
  output_dir: ./runs/subset-b
  restart_checkpoint_path: ./runs/subset-a/checkpoints/last.ckpt
  ckpt_load_settings:
    manual_checkpoint_loading: true
    init_from_ema_weights: true
    restore_lr_scheduler: false
    restore_time_step: false
    strict_loading: true
```

[实验 runner L566–627](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/entry_points/experiment_runner.py#L566-L627) 会将手动加载时的 Lightning `ckpt_path` 设为 `None`。`restore_lr_scheduler` 读取 `global_step` 来重建学习率位置，`restore_time_step` 需要 `loops.fit_loop`，并在可用时恢复数据模块。纯推理参数缺少这些键。[加载函数 L42–78](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/utils/checkpoint_loading_utils.py#L42-L78) 区分纯参数、DeepSpeed 和 Lightning 文件，只加载来源可信的文件。手动模式直接读取给定路径，不能指望字符串 `last` 自动找到文件。

[保存规则 L58–89](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/entry_points/validator.py#L58-L89) 禁止按训练步数或墙钟时间在 epoch 中途保存。使用 `every_n_epochs: 1`、`save_last: true`，并通过 `epoch_len` 控制恢复粒度。`save_top_k: -1` 保留所有副本，长期作业要核算磁盘。开启 `preemption_safe_resume` 还需要 W&B 与固定 run ID。已存在的运行会优先走完整恢复路径，详见 [校验 L469–521](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/entry_points/validator.py#L469-L521)。

```bash
pixi run -e openfold3-cuda12 python scripts/dev/convert_ckpt_to_ema_only.py runs/subset-a/checkpoints/last.ckpt runs/subset-a/inference.ckpt
pixi run -e openfold3-cuda12 run_openfold predict --inference-ckpt-path runs/subset-a/inference.ckpt --query-json examples/example_inference_inputs/query_ubiquitin.json --use-msa-server false --use-templates false --output-dir runs/subset-a/prediction
```

[导出脚本](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/scripts/dev/convert_ckpt_to_ema_only.py) 提取 `ema.params`，产生临时文件，再写带版本信息的目标文件。保留训练原件。这里的预测只验证接口和格式，八步训练的模型没有可主张的生物学精度。

## 3. 数据文件如何变成一次训练样本

[数据管线](https://openfold-3.readthedocs.io/en/latest/data_pipeline_reference.html) 从 PDB 快照、CCD 和序列比对出发。[缓存说明](https://openfold-3.readthedocs.io/en/latest/understanding_dataset_caches.html) 则用结构、链、界面、参考分子四种索引解释 DataLoader 取什么。先按下面顺序检查一个结构，再扩展到整个数据集。

```text
mmCIF + CCD ──→ 带掩码的结构 NPZ、参考分子 SDF、FASTA、metadata.json
FASTA ────────→ 每条唯一序列的 MSA ──→ 代表序列映射 + 比对 NPZ
元数据 + 代表序列映射 ──→ 训练缓存 ──→ 对训练集做同源过滤的验证缓存
模板 mmCIF ──→ 分链 NPZ + 分子类型索引
模板命中 + 日期 + 分链 NPZ ──→ 各自补入模板 ID 的训练和验证缓存
最终缓存 + 数组 + 参考分子 ──→ 采样 → 裁剪 → 特征张量 → 模型
```

### 3.1 下载预处理数据，或从 mmCIF 重建

官方全量入口是 `s3://openfold3-data/pdb_training_set/`。先检查体量，再决定是否同步。这里没有验证该桶的当前对象列表或镜像完整性。

```bash
aws s3 sync s3://openfold3-data/pdb_training_set/ ./datasets/pdb_training_set/ --no-sign-request --dryrun
```

若从头重建，先保证文件名主干唯一，锁定发布日期与 CCD 快照。使用 [CCD 转换器](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/scripts/data_preprocessing/preprocess_ccd_biotite.py) 和 [结构预处理](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/scripts/data_preprocessing/preprocess_pdb_of3.py)。读取 `pdbx_seq_one_letter_code_can`、`_entity_poly_seq` 与实验中实际解析出的原子。假设完整链有 100 个残基，19、20 号缺失，21 号仍应对应完整序列第 21 位。若把可见残基连续重编号，后续 MSA、模板和监督都可能错两位。未解析的原子要在损失掩码中排除。

用文档里的 `4ws7` 做一次人工审计。蛋白与配体的作者链 ID 都是 A，标签链 ID 却分别是 A、B。缓存内部又用数字键 1、2。若按作者链字母合并，将把两个实体误并为一个。`metadata.json` 还保存成功、跳过或失败状态，实验方法、分辨率、发布日期、token 数以及两链重原子最短距离小于 5 Å 的界面。这个距离只用来建界面索引，不能直接充当 DockQ 成功阈值。

### 3.2 参考分子不等同于目标构象

标准单分子用 CCD 代码索引，糖链等多残基参考分子可用结构 ID 与实体号联合索引。预处理缓存了生成构象时成功的策略，训练时仍可动态生成。依次尝试 RDKit ETKDG、随机初值、CCD 理想坐标和 CCD 模型坐标。核查 SDF 的 `atom_annot_atom_name` 与目标数组原子名称是否吻合，再查 `atom_annot_used_atom_mask`。回退坐标中缺失的原子不应被当作有效几何观测。保留规范 SMILES 用于聚类，保留参考分子图用于确定原子身份。

### 3.3 代表序列、聚类与分母

[收集 FASTA](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/scripts/data_preprocessing/collect_preprocessed_fastas.py) 后，对每条唯一序列计算一次比对。[建代表序列映射](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/scripts/utils/generate_representatives_from_msa_directory.py) 后再 [预解析比对](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/scripts/data_preprocessing/preparse_alignments_of3.py)。文档例子 `1a3n` 的蛋白链 1 指向 `7pch_A`。读取 `7pch_A.npz` 才能取到比对，简单地按目标结构 ID 拼接文件名会找错文件。配体链 2 指向 HEM，MSA 指针为空是合理的。

| 阶段 | 生成规则 | 应保存的审计信息 |
|---|---|---|
| [训练缓存](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/scripts/data_preprocessing/create_pdb-weighted_training_dataset_cache.py) | 按日期与分辨率等过滤，文档示例上限 9 Å。常规蛋白按 40% 序列同一性聚类，少于 10 残基的肽和核酸按完全一致聚类，配体用规范 SMILES | 每条链的 cluster ID、簇大小、MSA 代表，以及由排序后的链簇 ID 组成的界面簇 |
| [验证缓存](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/scripts/data_preprocessing/create_pdb_validation_dataset_cache.py) | 需要先读训练缓存。分辨率上限收紧到 4.5 Å，并检查 token 数和同源性 | 分开记录 `low_homology`、`metric_eligible`、`use_metrics`，配体另有实验拟合质量 `ranking_model_fit` |
| [模板数组](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/scripts/data_preprocessing/preprocess_template_structures_of3.py) | 按条目和标签链写 NPZ | 同目录的 `chain_id_to_moltype.npz` 必须一起保留，否则预缓存可能漏掉整条记录 |
| [模板匹配缓存](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/scripts/data_preprocessing/preprocess_template_alignments_new_of3.py) | 分训练与验证两次处理，按代表 ID 查找 `colabfold_template.m8`，记录命中、排序、发布日期与残基映射 | 用含模板 ID 的新版 JSON 作为最终索引。示例 `min_release_date_diff: 60` 表示模板至少早 60 天公开 |

验证集的低同源判定示例包括蛋白同一性低于 40%、配体 Tanimoto 低于 0.85。符合筛选条件也可能因均衡抽样而未计入指标。若验证里有 80 个界面，50 个 `metric_eligible`，30 个 `use_metrics`，则按该标志汇总时应先从 30 个开始，另报其中失败或无有效值的数量。公开分母能防止把模型失败悄悄变成评测集缩小。

### 3.4 确认 YAML 中的实际目录

以下以预处理 PDB 根目录为基准，对照 [路径构造代码 L493–518](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/scripts/datasets/pdb_subset_helpers.py#L493-L518) 和 [初训示例 L177–260](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/examples/training_yamls/initial_training.yml#L177-L260)。自行生成缓存时文件名可能不同，应检查文件内部 ID 和配套数组。

| YAML 字段 | PDB 数据目录或文件 |
|---|---|
| `alignment_array_directory` | `alignment_arrays/`，按代表序列索引 |
| `dataset_cache_file` | `dataset_caches/training_cache_with_templates.json` 或 `validation_cache_with_templates.json` |
| `target_structures_directory` | `preprocessed_pdb_data/standard/structure_files/`，格式 `npz` |
| `reference_molecule_directory` | `preprocessed_pdb_data/standard/reference_mols/` |
| `template_cache_directory` | `templates/train_template_cache/` 或 `templates/val_template_cache/` |
| `template_structure_array_directory` | `templates/template_structure_arrays/`，格式 `npz` |

每次更改快照、代表序列、模板日期或聚类策略后，重建受影响的下游索引。全部代表序列都找不到模板比对时，优先检查 ID 命名空间和路径。只有少数缺失时，应记录缺失率与可能偏向的分子类型。

## 4. 一次训练前向里到底有多少次计算

### 4.1 不同训练阶段在优化什么

| 仓库示例 | token 预算 | 每个结构的训练噪声视图 | 重点 |
|---|---|---|---|
| [初训](../source/?file=examples/training_yamls/initial_training.yml) | 384 | 48 | 多来源混合，PDB 连续、空间、界面空间裁剪权重分别 0.2、0.4、0.4 |
| [FT1](../source/?file=examples/training_yamls/finetune_1.yml) | 640 | 32 | 键损失权重 4，smooth lDDT 权重 0，切换微调选模方案 |
| [FT2](../source/?file=examples/training_yamls/finetune_2.yml) | 768 | 32 | 保持上述损失设置，扩大上下文，无序 PDB 权重从 FT1 的 0.01 调到 0.02 |
| [FT3](../source/?file=examples/training_yamls/finetune_3.yml) | 768 | 跳过训练去噪分支 | 仅训练置信度，只用加权 PDB，启用 PAE，限制 EMA 更新范围。属于 p1 风格阶段 |

启动 [FT3 模板 L1–25](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/examples/training_yamls/finetune_3.yml#L1-L25) 前要修正两个占位设置。预置的抢占恢复为真，W&B ID 却为空。若不使用该服务，请关闭 `preemption_safe_resume`，把 `wandb_config` 设为 null。手动加载时再把 `last` 换成实际检查点路径。保留 `restore_time_step: true` 则需要含完整训练状态的文件。

初训模板中，PDB、长单体蒸馏、短单体蒸馏、无序 PDB、RNA 的相对权重分别为 0.5、0.495、0.005、0.02、0.05，合计 1.07。[数据模块 L359–383](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/data/framework/data_module.py#L359-L383) 会归一化，故加权 PDB 约占 46.73%。若只保留这一项，即使仍填 0.5，实际占比也会变成 100%。移除数据集时还要同步删除对它的路径引用。

单体蒸馏样本不需要界面裁剪，连续和空间裁剪权重为 0.25 与 0.75。部分蒸馏与无序数据将置信度损失置零，某个头没有来自这一批的监督是预期行为。验证模板关闭 token 裁剪与数据阶段的主 MSA 子采样，取排名前四个模板。训练可随机选四个，因此验证有时比训练占更多显存。FT1 与 FT2 的 `swiglu_seq_chunk_size=1024`、扩散损失 `chunk_size=2` 是分块处理，训练噪声视图数另由 `architecture.shared.diffusion.no_samples=32` 指定。

### 4.2 从原子和 token 到可回收状态

[模型维度与模块层数](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/config/model_config.py#L172-L425) 给出的单表征 `s` 宽度是 384，成对表征 `z` 宽度是 128。设 N 为 token 数，A 为原子数，M 为 MSA 行数。一个常规氨基酸通常贡献一个 token，配体可按原子分词，所以 N 并不等于蛋白序列长度。单个 BF16 的 `[N,N,128]` 数组在 N=384 时约 36 MiB，N=768 时约 144 MiB。这个数还没有包括注意力中间结果、梯度和优化器。

```text
原子参考信息、序列与链关系 → input_embedder → s_input、s_init、z_init
                                              ↓
回收状态从零开始 → 归一化和投影 → 与初始表示相加
                        ↓
模板堆栈 2 块 → MSA 模块 4 块 → Pairformer 48 块 → s、z
                        ↑                         │
                        └── 未到最后一轮时回收 ───┘
末轮 s、z ──→ 无梯度坐标采样 → 置信度头、真值对称链置换
          └→ 对齐后的真值加噪 → 有梯度去噪预测 → 损失
```

[run_trunk L208–325](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/model.py#L208-L325) 在循环外算一次输入表示。初始状态是零，pair mask 是 token mask 的外积。每轮会重新嵌入 MSA 并计算模板更新，再经过同一组 Pairformer 块。48 是一轮内部的块数，不代表有 48 次回收。在这个实现中，扩散模块的原子编码器 3 块、token Transformer 24 块和原子解码器 3 块是去噪器内部深度，不能从这些层数推断存在别的模型特有的 token-refiner 循环。

### 4.3 为什么只保留最后一轮的梯度还能学到多轮更新

[forward L650–726](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/model.py#L650-L726) 训练时用同步随机数抽额外回收次数 R。[分布式配置 L546–548](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/entry_points/experiment_runner.py#L546-L548) 会以实验 seed 覆盖 shared.sync_seed，让不同 rank 的回收深度保持一致。默认上限为 3，均匀抽 0、1、2、3，实际调用次数 K=R+1，平均 2.5 次。设 `h=(s,z)`，输入为 x，轮内随机性为 ξ。每轮调用同一组参数 θ。以 K=3 为例，前两轮保留输出数值，最后一轮把该数值视为常量输入。

```text
前向        h0 ──Fθ──→ h1 ──Fθ──→ h2 ──Fθ──→ h3 ──→ 损失
反向        前两轮不保存梯度图       截断    ↑──────────┘
                                              θ 收到梯度
下一批      同一个更新后的 θ 出现在第 1、第 2、第 3……次调用
```

当 K=1，模型学习从空状态给出可用表示。当 K=3，模型学习处理两轮前向留下的中间结果。随机深度让同一组参数接触不同质量的输入状态。各轮共享参数，所以末轮得到的更新在下一批也会作用于第一轮。循环外的初始嵌入仍可通过末轮的直接连接得到梯度。只训练置信度时，连末轮主干的梯度也会关闭。

一个算例能看出截断的代价。设 `h₀=1`，`hₖ=θhₖ₋₁`，`θ=2`，跑两轮，损失 `L=(h₂−3)²/2`。前向得到 2 和 4。截断时导数为 `(4−3)×2=2`。完整反传中 `h₂=θ²`，导数为 `(4−3)×2θ=4`。两者前向完全相同，梯度却相差一倍。一般情况下连方向也可能不同。截断减少激活存储，代价是看不到更早的选择如何改变后续状态。它没有保证多跑一定更好，也没有保证收敛到固定点。

Looped Transformer 同样可重复使用共享参数，但名称没有规定梯度策略。完整 BPTT 会累积每次共享调用对终点损失的贡献，最后 k 步截断只保留一个窗口，逐轮监督还会给各个中间状态增加局部损失。OpenFold3 的末轮策略对应窗口长度 1。对照实验应同时固定输入、随机性、训练算力与推理深度，报告不同 K 下的准确率、显存和延迟，不能只比较参数量。

### 4.4 坐标采样、去噪学习与置信度

[采样 L363–435](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/model.py#L363-L435) 在训练时做 1 个样本、20 步的小规模无梯度 rollout。离开这段无梯度区域后调用辅助头。给定真值时，利用预测坐标确定等价链如何重排，再对齐真值和掩码。若两条完全相同的链交换编号，直接按字母对坐标计算误差会把等价构象错罚成错误答案。

[训练去噪 L470–513](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/model.py#L470-L513) 对同一个真值复制多份，居中、随机刚体变换，再给每份独立抽噪声。`t = 16 × exp(−1.2 + 1.5n)`，其中 n 服从标准正态。n=0 时约为 4.82 Å。对每份加入标准差为 t 的独立坐标噪声，一次并行预测产生 `[B,S,A,3]`。S=48 是训练噪声视图数。16 是噪声尺度参数，不能当作其他架构的门控证据。

初训示例分别设 `use_confidence_emb_prob=0.8` 和 `use_conditioning_prob=0.8`，前者控制置信度分支是否使用成对表征 z，关闭时模型仍接收单表征 s，后者控制训练去噪是否使用条件信息。[头部计算 L166–205](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/model/heads/head_modules.py#L166-L205) 先基于 z 计算 distogram，再将送往置信度分支的主干表征与坐标从梯度图分离。置信度损失可以训练置信度头，却不会沿这条路径直接更新主干。验证与推理默认改为完整采样，5 个样本、200 步，并且不执行训练去噪分支。

### 4.5 backward 之后发生了什么

[优化配置 L142–188](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/config/model_config.py#L142-L188) 和 [runner 的手动优化 L388–478](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/runner.py#L388-L478) 要一起读。默认每个微批先清零，局部反传后按照样本裁剪梯度，阈值 10。多卡时先暂停 DDP 自动同步，达到累积边界后再同步并平均，执行优化器、学习率调度和累积器清零。先平均再裁剪会改变结果。手动路径的累积次数在 `settings.manual_optimization.accumulate_grad_batches`，默认 1。

[Adam 与调度器 L861–899](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/runner.py#L861-L899) 使用峰值学习率 0.0018，β 为 0.9 和 0.95，ε 为 10⁻⁸，从 0 开始预热 1000 步，衰减起点与间隔参数均为 50000，因子 0.95。[EMA 更新 L770–779](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/runner.py#L770-L779) 只在实际优化后执行，默认衰减 0.999。[验证开始 L595–608](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/runner.py#L595-L608) 会在 EMA 可用时切换到平滑权重，比较训练和验证曲线时要注明权重来源。

## 5. 推理实验｜同样六个结构，换一种预算分配

[推理指南](https://openfold-3.readthedocs.io/en/latest/inference.html) 和 [输入格式](https://openfold-3.readthedocs.io/en/latest/input_format_reference.html) 把一个生物组装体放在 `queries` 的一个键下。一份 JSON 可以容纳多条查询。用仓库里的泛素样例先消除网络和数据库版本的影响，再加入预计算比对。下面显式固定两个模型 seed 和每个 seed 三个扩散样本。

```bash
cat > two-seeds.yml <<'YAML'
experiment_settings:
  seeds: [42, 137]
  use_msa_server: false
  use_templates: false
data_module_args:
  data_seed: 42
model_update:
  presets: [predict]
  custom:
    architecture:
      shared:
        num_recycles: 3
        diffusion:
          no_full_rollout_samples: 3
          no_full_rollout_steps: 200
YAML
pixi run -e openfold3-cuda12 run_openfold predict \
  --query-json examples/example_inference_inputs/query_ubiquitin.json \
  --runner-yaml two-seeds.yml --output-dir runs/ubq-2x3
```

[配置合并 L260–314](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/run_openfold.py#L260-L314) 先读缓存的 `runner.yml`，再合入显式 runner，最后应用命令行并校验。[配置参考](https://openfold-3.readthedocs.io/en/latest/configuration_reference.html) 里固定字段的子模型会为缺失项补默认值，列表与开放字典应按完整替换来填写。若手工声明 presets，记得保留 `predict`。训练命令单独读取训练配置，不能假设推理缓存也会影响训练。

### 5.1 先算清楚六个候选需要几次前向

| 一条 query，R=3，200 步 | 模型前向 | 主干调用总数 | 候选 | 每个候选的去噪步数 |
|---|---|---|---|---|
| 1 个 seed × 6 个样本 | 1 | 4 | 6 | 200 |
| 2 个 seed × 3 个样本 | 2 | 8 | 6 | 200 |
| 6 个 seed × 1 个样本 | 6 | 24 | 6 | 200 |

一般地，Q 条查询、M 个不同的 seed、每个 seed S 个样本，成功完成时得到 Q×M×S 个候选，主干调用 Q×M×(R+1) 次。一个 seed 的 S 个样本共享主干条件。若把每条轨迹的步数相加，表中每行都是 1200，但多个样本可并行计算，不能拿 1200 当作串行网络调用数，更不能据此推断耗时相同。

[模型 seed 校验](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/entry_points/validator.py#L353-L398) 区分 `seeds: [42]` 与 `seeds: 42` 加 `num_seeds: 1`。前者实际用 42，后者从 42 初始化的伪随机数发生器中抽出一个值。`--num-model-seeds N` 使用第二种方式，覆盖 YAML 中的两个 seed 字段。显式列表不能同时设 `num_seeds`。模型 seed 应写在 runner 或 CLI。[query 模型](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/config/inference_query_format.py#L240-L249) 自带默认值 [42]，[query 日志](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/utils/callbacks.py#L317-L329) 可能仍写出这个值，而 [推理数据集配置](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/entry_points/experiment_runner.py#L905-L911) 使用实验 seed。应以 `experiment_config.json` 中的 `experiment_settings.seeds` 和实际输出的 seed 目录交叉确认。未固定数据 seed 时默认跟随首个模型 seed，改变列表可能连数据侧随机性也改变。

[预测步骤 L933–981](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/runner.py#L933-L981) 在模型调用前按当前 seed 重新播种。初始代码默认 R=3，推理固定 4 次主干调用。p2 报告采用更深评测配置。若希望只探测回收深度，保持输入比对、模板和显式 seed 列表一致，只改 `num_recycles`，并记录实际张量或随机数流。多执行一轮可能消耗额外随机数，固定同一整数不保证后续扩散起始噪声逐元素一致。精确配对的消融需要单独控制或记录各分支的随机数。

### 5.2 MSA 的随机性有两层

[生成比对](https://openfold-3.readthedocs.io/en/latest/precomputed_msa_generation_how_to.html)、[接入预计算文件](https://openfold-3.readthedocs.io/en/latest/precomputed_msa_how_to.html) 和 [模型内部处理](https://openfold-3.readthedocs.io/en/latest/precomputed_msa_explanation.html) 分别解决搜什么、读什么、每轮看什么。

1. **检索和配对。** 公共 ColabFold 模式会把蛋白序列提交到外部服务。**查询级 use_msas 设为 false 仍可能上传序列。** [数据模块 L703–723](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/data/framework/data_module.py#L703-L723) 按 use_msa_server 决定是否发起请求，[服务端输入整理 L599–628](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/data/tools/colabfold_msa_server.py#L599-L628) 遍历蛋白链。本地处理需显式设置 `--use-msa-server false`，离线示例同时关闭模板，预先备好权重、CCD 和所需比对。RNA 可以提供本地预计算 MSA，DNA 与配体对应列会被掩码。不同蛋白序列的异聚体可按物种配对，优先覆盖更多链。相同序列的同聚体共享主 MSA，隐式配对。物种相同只给出配对线索，无法保证旁系同源蛋白配对正确。
2. **数据侧取行。** 多数据库结果按顺序纵向拼接，不同链按 token 横向拼接。[MSASettings](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/config/dataset_config_components.py#L53-L116) 给出的总行数上限为 16384，paired 行数上限为 8191。`dataset_config_kwargs.msa.subsample_main` 控制数据阶段的主 MSA 子采样，[训练默认开启，验证和推理默认关闭](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/config/dataset_config_components.py#L117-L147)。查询级 `use_msas: false` 退回只含查询的输入，`use_main_msas`、`use_paired_msas` 可以单独控制来源。
3. **模型内每轮取行。** 默认 embedder 先把残基 one-hot、是否有 deletion 及其数值拼成 34 维，再按 [配置 L262–265](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/config/model_config.py#L262-L265) 从 main 与 paired 合并的有效行抽到目标深度 1024。每个主干 pass 都调用它。[有效行选择 L389–422](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/core/model/feature_embedders/input_embedders.py#L389-L422) 表明有效行不足时保留所有有效行，必要时用被掩码的行填充。只有一条查询序列时，重复回收不会凭空获得新同源信息。

因此上述泛素示例适合验证计数，不能用来证明深层 MSA 子采样带来的收益。想验证这项收益，可以给同一公开结构提供固定的深比对，记录每轮有效行 ID 的交集，再比较组内与组间结构差异。

### 5.3 怎样保证确实读到了自己的比对

| 路线 | 输入与设置 | 需要验证的产物 |
|---|---|---|
| 先请求服务再重复推理 | 对可公开的输入执行 `run_openfold align-msa-server --query-json examples/example_inference_inputs/query_ubiquitin.json --output-dir runs/align` | 后续将 `runs/align/query_msa.json` 传给 predict 并设 `--use-msa-server false`。只把文件放在某目录并不会自动命中缓存 |
| 自行生成 | 按 [Snakemake 工作流](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/scripts/snakemake_msa/MSA_Snakefile) 指定 FASTA、数据库、环境、临时目录和线程，在其目录先用 `snakemake -np -s MSA_Snakefile --configfile example_msa_config_protein.json` 检查改好路径的配置 | 每条唯一序列的 STO 或 A3M。官方估算蛋白基础数据库约 330 GB，BFD、CFDB 分别另需约 2.3 TB、1.5 TB，RNA 库约 27 GB |
| 已有文件 | 关闭服务，设置链的 `main_msa_file_paths`，有预配对结果再填 `paired_msa_file_paths` | 可提供文件列表、按链目录或预解析 NPZ。所有首行应与对应链匹配，预配对行要保持各链相同顺序 |

原始文件名去掉扩展名后，既要在 `max_seq_counts` 中允许读取，也要出现在 `aln_order` 中才能成为主 MSA。NPZ 数组可直接读取，但仍受拼接顺序及显式零行限制。`msas_to_pair` 控制用于物种配对的来源，`paired_msa_order` 控制预配对输入。仅有 `uniprot_hits` 时可能只配置了配对来源。替换 `max_seq_counts` 必须写全所需的名称。

保存主 MSA 时可按序列去重，跨链配对结果还要绑定复合物的链组成和化学计量。`msa_computation_settings.server_url` 指定服务，`save_openfold_outputs`、`save_colabfold_outputs` 控制组织好的文件与原始记录，`msa_file_format` 可选 NPZ 或 A3M。保留 `mappings` 中的序列、代表 ID 与 query 对应关系。重复使用显式输出目录会覆盖部分映射，应先存档。

### 5.4 模板、修饰和约束的边界

[模板操作指南](https://openfold-3.readthedocs.io/en/latest/template_how_to.html) 给出两条路径。[模板原理页](https://openfold-3.readthedocs.io/en/latest/template_explanation.html) 在这个版本仍是占位页。常规路径提供 STO、A3M 或 M8 模板命中及对应结构。直接路径提供 `template_cif_paths`，可接受 CIF 或压缩 CIF，由 Kalign 比对并按序列同一性乘覆盖度选择链。可选 `template_cif_chain_ids` 必须等长，某项为 null 表示自动选择。两种路径不要同时为同一链填写。

模板 precache 仅保存发布日期与链序列等元数据，template cache 保存经核验的命中及位置映射，结构数组才包含原子坐标。一个历史评测至少应留下模板清单和截止日期，否则无法排除用到了后来公开的同一结构。

蛋白的 `non_canonical_residues` 用从 1 开始的序号，检索仍依据基础序列。配体用 SMILES 或 CCD 代码二选一。优先保存 mmCIF，旧式 PDB 可能将配体名截为三个字符。文档对跨链共价连接、聚合配体和蛋白与 RNA 配对仍有限制，不可把写入一个字符串当作已建立化学键。`pocket_constraint` 指定配体链与口袋残基，默认接触判定距离 4 Å。这类条件会改变采样过程，结果应与无约束预测分栏比较。

### 5.5 验收一次预测，先检查缺失再看排名

```bash
python3 - <<'PY'
from pathlib import Path
import json
run = Path("runs/ubq-2x3")
settings = json.loads((run / "experiment_config.json").read_text())["experiment_settings"]
if settings["seeds"] != [42, 137]:
    raise SystemExit(f"Unexpected seeds: {settings}")
for seed in settings["seeds"]:
    folder = run / "ubiquitin" / f"seed_{seed}"
    files = sorted(folder.glob("*_model.cif"))
    if len(files) != 3:
        raise SystemExit(f"{folder} has {len(files)} models, expected 3")
    for model in files:
        scores = model.with_name(model.name.replace("_model.cif", "_confidences_aggregated.json"))
        metrics = json.loads(scores.read_text())
        print(model.name, metrics["avg_plddt"], metrics["ptm"])
PY
```

[输出说明](https://openfold-3.readthedocs.io/en/latest/inference.html#model-outputs) 中 `*_model.cif` 是坐标，`*_confidences.json` 含 pLDDT、PAE、PDE，聚合 JSON 提供 pTM、ipTM、界面分数、冲突标志和样本排序分。pLDDT 适合定位局部不确定性，PAE 要看跨结构域或链的块，PDE 关注成对距离误差。模型置信度不能替代有参考结构时计算的 lDDT、DockQ 或 RMSD。`has_clash` 也不能覆盖配体手性和键合理性检查。

`write_full_confidence_scores: false` 节省存储，但妨碍后续逐原子和 PAE 审计。`write_latent_outputs: true` 可保存 single、pair 嵌入。取舍前先估计 N² 存储。`timing.json` 不计 MSA 时间，端到端报告还需记录排队、检索、预处理、首次编译、推理、评估和失败重试。

[预测异常处理](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/runner.py#L955-L990) 能捕获单条查询的 OOM 并写入 `predict_err_rank*.log`。进程退出成功不保证文件齐全。用 `skip_existing: true` 续跑时保持 seed 列表和样本数不变，某个 seed 的全部坐标文件都在才会跳过。跳过条件未验证每个指标文件。续跑前备份 `experiment_config.json`、`model_config.json`、`inference_query_set.json`、`summary.txt`，这些运行级记录可能被覆盖。

### 5.6 内核与调试

[内核指南](https://openfold-3.readthedocs.io/en/latest/kernels.html) 说明 cuEquivariance 加速的是三角乘法更新和三角注意力。推理开关为 `model_update.custom.settings.memory.eval.use_cueq_triangle_kernels`。启用 DeepSpeed 时可作为回退，其他情形会走 PyTorch。短序列阈值由 `CUEQ_TRIATTN_FALLBACK_THRESHOLD` 控制，隐藏宽度超过 128 的相关形状也可能回退。不能因为装了 cuEq 就把全部去噪时间算成它的收益。

[预设](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/openfold3/projects/of3_all_atom/config/model_setting_presets.yml) 中 `[predict, low_mem]` 可降低峰值，但部分多样本计算会串行。AMD 可用 Triton，冷启动编译与热缓存运行应分开测。MPS 使用统一内存，有独立默认设置。比较精度和速度时固定输入、权重、seed、R、S、步数，以实际内核轨迹、峰值显存和重复测量时间为证。多卡分发独立 query 也不等于将一条长序列做上下文并行。

[容器调试](https://openfold-3.readthedocs.io/en/latest/debugging_how_to.html) 可使用 debugpy 与路径映射，端口只绑定本机或受控通道。先在单进程复现异常，记录实际文件路径、形状、掩码统计和首个非有限值，再排查多卡通信。[贡献指南](https://openfold-3.readthedocs.io/en/latest/contribution.html) 要求开发者审阅变更、提供测试，使用 pytest、Ruff 和 Markdown 格式化工具。新手保留任务有额外约定，向上游提交前需阅读相应说明。

## 6. 技术报告逐图读｜哪些数字可以放在同一张表里

### 6.1 OF3p 的 78000 步

[第一版报告，第 1–2 页](https://github.com/aqlaboratory/openfold-3/blob/914f5877c2bbd93f4edfb35d9dfab51319f2611d/assets/of3p1_technical_report.pdf) 把架构改动和训练过程分开记录。Algorithm 31 使用覆盖 3.25–50.75 Å 的 38 个等宽区间，另有更远距离一档。在置信度头最后投影前增加 LayerNorm，扩散中的 LayerNorm 去掉偏置，最后一个 MSA block 省去对返回的 pair 表示没有影响的 MSA 更新。初训、FT1、FT2、FT3 分别为 74250、1750、250、1750 步。阶段终点根据选模指标判断。该次训练没有使用核酸自蒸馏集。

- **图 1，第 3 页。** 常规评测为 5 个 MSA seed，每个 5 个扩散样本。抗体实验先生成 50 个 seed 再抽取 5 个，并保留 paired 行、只抽 unpaired 行。CASP16 把多个界面聚合到结构级，FoldBench 与抗体结果按界面计。直接平均这几根柱子会混用统计单位。
- **图 2–3，第 3–4 页。** RNA 对照中，8TJU 使用 MSA 后 RMSD 改善约 23 Å。这是单个明显案例，不能把 23 Å 当作 RNA 的平均增益。
- **图 4，第 4–5 页。** Runs N’ Poses 按训练集口袋相似度 SuCOS-pocket 分层。成功要求配体 RMSD 低于 2 Å 且 lDDT-PLI 大于 0.8。此处 AF3 使用模板，而报告其他 AF3 对照通常关闭模板。普通界面用 chain-pair ipTM，抗体用 bespoke ipTM，单体用样本排序分。p1 在生成的最好样本与实际选中样本之间有明显差距。

### 6.2 OF3p2 的训练数据和三个阶段

[第二版报告，第 1–2 页](https://portal.openfold.io/reports/of3p2_technical_report.pdf) 给出三个关键变化。首先，MGnify 2025_03 中只从至少有 3 个成员的簇取代表。约 500 万条走 JackHMMer 与 HHblits，另 1000 万条走 ColabFold / MMseqs2，后一路筛去 Neff 不超过 4 的序列，留下约 800 万条。合计约 1300 万条，每条用 OpenFold 的 AF2 权重分别做有模板和无模板预测，保留更高置信度的结构。这里的 1300 万是蒸馏样本量，不能标为实验解析的 PDB 结构数量。

其次，RNA 使用 RFAM 15.1，簇至少 3 个成员，由 OF3p 生成预测，平均 PDE 小于 2 的约 12.5 万条。报告披露训练所用 MI300A / rocBLASLt 版本的化学有效性较低，公开数据用 rocBLAS 重算修正。下载修订版数据可以复核方法，但训练输入与当时并不完全一致。

最后，256 张 H100 上初训 131500 步、FT1 为 8000 步、FT2 为 15500 步，合计 155000 步。PAE 从初训起便参与，取消了独立 FT3。p2 修复了模板链掩码误用链 ID 相乘、缺少未解析残基比例过滤，以及 pLDDT 中 15 Å 纳入条件使用不当三个问题。仅替换旧模型权重无法复现这三处代码修复。

### 6.3 p2 图 1–6 的对照条件

报告第 2 页写明，若无例外，采用 1024 行 MSA、结构模板、原文所称的 “10 trunk recycles”、5 个 MSA seed × 5 个扩散样本。表中共同子集只保留比较模型均成功完成预测与评估的目标。OF3p2 在 MI300A 上用改自 MegaFold 的 Triton 实现评估，其他模型使用 NVIDIA 设备或已有结果。此处的精度表无法直接回答同硬件性能问题。

**图 1–2，第 2–4 页。** RnP 用 OpenStructure 评估，排序依据是配体与接触链之间的平均 ipTM。分别按 AF3 和 Boltz-2 的训练截止日组织对照，后一组还限制相似度分箱未变化。与 AF3 相比，p2 排名后性能差距大于 oracle 差距，说明既有候选覆盖问题，也有选出好候选的问题。

**图 3–4，第 5–6 页。** FoldBench 单体看 lDDT 和 TM-score，界面图画的是 DockQ ≥ 0.23 的成功率，选模使用 sample ranking score。下表抄录图下的共同可评数量与原始总数，斜线两侧都不是准确率。Protenix-v1 从 20 个 seed 下采到 5 个，作者未给蛋白–肽结果，该项应留空。Boltz-2 使用其默认推理设置。

| FoldBench 模态 | AF3 截止日对应子集 | Boltz-2 截止日对应子集 |
|---|---|---|
| 蛋白单体 | 316 / 334 | 231 / 247 |
| RNA 单体 | 15 / 15 | 9 / 9 |
| DNA 单体 | 14 / 14 | 11 / 11 |
| 蛋白–蛋白 | 244 / 275 | 186 / 205 |
| 蛋白–肽 | 41 / 51 | 34 / 38 |
| 蛋白–DNA | 301 / 330 | 256 / 271 |
| 蛋白–RNA | 54 / 70 | 47 / 61 |

**图 5–6，第 6–8 页。** 抗体–抗原使用 AF3 测试集和完整生物组装体。p2、Protenix-v1 与 AF3 各有 1000 个 MSA seed 的池，Boltz-1 有 600 个，Chai-1 有 300 个。通过子采样和 bootstrap 估计不同预算下的平均 DockQ 与各档成功率。p2 的 oracle 随 seed 增长优于 Protenix-v1，但后者按模型置信度排序后表现更好，AF3 总体扩展性更强。不能把最大 seed 池写成所有模型共同的单次默认预算。

### 6.4 OpenBind-0 与当前评测怎么区分

[OpenBind-0 公告](https://openbind.uk/news/blog-openbind-0-advancing-open-molecular-structure-prediction/) 描述了训练数据截至 2025 年 6 月 30 日的另一份模型。在该截止日之后公开的 RnP 测试集上，启用推理引导后，同时满足姿势准确和 PoseBusters 化学有效的比例由 48% 提高到 61%，增加 13 个百分点。这个数字限定于公告中的数据、联合判据和采样条件，不可直接写成 p2 或所有复合物的准确率。

把这些结果录入评测工作台时，至少保留模型与权重、训练截止日、测试集版本、目标 ID、统计单位、模板与 MSA 来源、seed 列表、样本数、回收次数、去噪步数、选模方法和失败原因。历史论文、[CoFold Arena](https://cofoldarena.ai/) 的实时榜单、本地重跑分别维护。若某个模型 oracle 很高而排名首位的成功率低，优先检查排序。如果二者都低，再逐项核对输入覆盖、结构有效性与采样预算。无实验参考时只能报告置信度、一致性和几何检查，无法计算真实的 oracle。

## 7. 结课验收

1. 用固定提交从子集起跑，得到两个 epoch 的检查点，确认训练步数递增，至少一个可训练浮点参数发生变化。再用原配置把最大 epoch 提高到 3，并将 `restart_checkpoint_path` 改为 `last`，检查步数是否从原位置继续。
2. 将 EMA 导出后在公开泛素样例上检查接口。换回匹配版本的预训练权重，按 2×3 推理方案检查六个结构及六份聚合指标。把相同候选预算改成 1×6 和 6×1，分别记录耗时与组内差异。
3. 从 `1a3n` 缓存追到代表序列和参考分子，说明同一作者链 ID 为何可能对应不同标签链。指出一次模板日期泄漏可能出现在哪个环节。
4. 给出一张可复查的评测表，分别列出计划数、完成数、共同可评数、排名首位表现与可达到的候选上限。给每个数字附上版本、统计单位和来源。
