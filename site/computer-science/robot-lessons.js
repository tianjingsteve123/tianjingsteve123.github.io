'use strict';
// Shared order and source links keep both editions in sync.
const robotLessons = [
  {
    "id": "act",
    "tag": "ACT",
    "en": {
      "title": "Teach the SO-101 to pick up a cube",
      "intro": "Pause the video just as the fingers close. The camera shows whether the cube sits between them. The joint readings tell you how far the arm has moved. A demonstration pairs what the robot saw and sensed with the command the operator gave next.",
      "sections": [
        [
          "Record the whole attempt",
          "Clamp the leader and follower, verify calibration and clear the workspace. Move the leader slowly. Record the follower’s cameras, joint state and commanded action with aligned timestamps. Begin with a light foam cube and a fixed bin. Five starting positions with ten successful attempts each make a useful first dataset. Keep entire episodes for evaluation."
        ],
        [
          "Read an action chunk",
          "Behavior cloning fits the policy to the operator’s commands. The Action Chunking Transformer (ACT) predicts several future commands together. At 30 Hz, a hypothetical chunk of 15 commands spans half a second. If the cube slips during that interval, executing all 15 commands before looking again can miss the slip. Replanning sooner gives the camera another chance to catch it."
        ],
        [
          "Establish a baseline",
          "Without hardware, inspect the public pick-and-place dataset linked below. Check its two view names, up and side, before reusing another camera configuration. In a LeRobot training environment, the command below uses two episodes for a short test. Check that a checkpoint appears and that the loss stays finite. Twenty updates only test the pipeline."
        ]
      ],
      "lab": "Play one held-out episode. Mark the first frame with contact and the first frame where the cube clears the table. A six-frame gap at 30 Hz lasts 0.2 seconds. Compare those frames with the predicted gripper commands. A network can imitate finger motion yet miss the object. For a physical test, report how often the cube lands in the bin without assistance."
    },
    "zh": {
      "title": "用 ACT 教 SO-101 抓积木",
      "intro": "把画面停在夹爪合拢的一刻。从画面里能看出方块有没有对准夹爪中心，读一下关节数据，就知道机械臂移到了哪里。一条示范会把这些信息和操作者紧接着发出的指令配在一起。",
      "sections": [
        [
          "从一次完整的抓取开始",
          "先固定主从臂、检查标定、清空工作区。慢慢移动主臂，同时记录从臂的相机画面、关节状态和动作指令，按时间戳对齐。用一块轻质泡沫积木和一个位置固定的收纳盒。先选 5 个起点，每个起点采集 10 次成功示范。评估时留出完整的回合。"
        ],
        [
          "一次预测一段动作",
          "行为克隆（Behavior Cloning）让策略学习操作者当时发出的指令。动作分块 Transformer（ACT）一次预测接下来的多条指令。假设控制频率为 30 Hz，执行 15 条指令要半秒。方块要是在这半秒里滑了，等机械臂做完 15 个动作再看画面，可能已经来不及了。中途重新规划一次，就有机会根据新画面调整夹爪。"
        ],
        [
          "先验证训练流程",
          "还没有机械臂时，可以先打开下面的公开抓取数据集。它的两个视角叫 up 和 side，换用其他数据配置前要核对相机名称。下方命令在配好 LeRobot 训练环境后，用两段示范试跑。看损失值是否有限、能否保存检查点。跑完 20 步只能说明流程跑通。"
        ]
      ],
      "lab": "回放一条留出的示范，记下夹爪第一次接触积木、积木第一次离开桌面的帧号。假设两者相隔 6 帧，帧率为 30 Hz，就相差 0.2 秒。把这两帧与预测的夹爪指令对齐。即使夹爪开合得很像，机械臂也可能抓空。真机评估时，另记无需人帮忙就把积木放进盒子的比例。"
    },
    "codeLabel": "ACT · CUDA",
    "code": "lerobot-train \\\n  --policy.type=act --policy.device=cuda \\\n  --dataset.repo_id=lerobot/svla_so101_pickplace \\\n  --dataset.episodes='[0,1]' \\\n  --steps=20 --batch_size=4 --log_freq=5 \\\n  --policy.push_to_hub=false --trackio.enable=false \\\n  --output_dir=outputs/train/act_smoke",
    "refs": [
      [
        "LeRobot · ACT",
        "https://huggingface.co/docs/lerobot/main/en/act"
      ],
      [
        "50 demonstrations",
        "https://huggingface.co/datasets/lerobot/svla_so101_pickplace"
      ],
      [
        "Record and evaluate",
        "https://huggingface.co/docs/lerobot/main/en/il_robots"
      ],
      [
        "SO-101 setup",
        "https://huggingface.co/docs/lerobot/main/en/so101"
      ],
      [
        "LeRobot installation",
        "https://huggingface.co/docs/lerobot/main/en/installation"
      ]
    ]
  },
  {
    "id": "smolvla",
    "tag": "LoRA",
    "en": {
      "title": "Can SmolVLA learn a grasp from 50 demonstrations?",
      "intro": "A wrist camera shows the gripper closing. The overhead camera shows where the cube sits relative to the bin. SmolVLA uses both views, the joint state and a language instruction to predict a sequence of actions. Can 50 demonstrations improve those predictions?",
      "sections": [
        [
          "Keep ten episodes for the test",
          "Open lerobot/svla_so100_pickplace. The cube starts in five different positions. The SO-100 repeats each pick-and-place task ten times per position. Inspect the opening frames to group trials by position. Hold out two whole episodes per position and train on the other 40. Splitting by frame could put nearly identical moments of one grasp on both sides of the test."
        ],
        [
          "Check what each camera sees",
          "In LeRobot’s --rename_map, map observation.images.top to observation.images.camera1 and observation.images.wrist to observation.images.camera2. Play both videos side by side from the same timestamp. Camera 1 should show the table. Camera 2 should move with the gripper. Keep this mapping for evaluation."
        ],
        [
          "Train a small adapter",
          "Load lerobot/smolvla_base with lerobot-train. Pass the 40 training IDs through --dataset.episodes. Set --peft.method_type=LORA and --peft.r=8. LoRA learns a low-rank correction to selected weights while the original weights stay fixed. On a 16 GB GPU, try --batch_size=2 for 20 steps. Record peak memory after the optimizer starts updating. If it fits, run a longer experiment. The command below uses just episodes 0 and 1 to test the setup. Start again from the base model with a fresh output directory and the 40 training IDs for the comparison."
        ]
      ],
      "lab": "Run the base model and the adapter on identical held-out frames with the same seed and preprocessing. For each joint, average the absolute difference between the first predicted action and the recorded action in the same units. Report both errors and flag any joint that got worse. Measuring actual grasp success requires separate robot trials."
    },
    "zh": {
      "title": "SmolVLA 能从 50 条示范中学会抓取吗？",
      "intro": "腕部相机能拍到夹爪合拢的瞬间，顶视相机能看清方块和收纳盒的相对位置。SmolVLA 结合这两个视角、关节状态和语言指令，预测接下来的一串动作。怎么判断它从示范里学到了什么？",
      "sections": [
        [
          "留出十条完整示范做测试",
          "打开公开数据集 lerobot/svla_so100_pickplace。SO-100 抓取的方块有 5 个起始位置，每个位置示范了 10 次。看每段视频的开头，按方块位置分组。每组留出 2 段完整视频做测试，用其余 40 段训练。如果随机拆分视频帧，同一次抓取中几乎相同的画面可能同时进入训练集和测试集。"
        ],
        [
          "核对两个相机的画面",
          "在 LeRobot 的 --rename_map 中，把 observation.images.top 映射到 observation.images.camera1，把 observation.images.wrist 映射到 observation.images.camera2。对照同一时刻的画面。相机 1 应能看到桌面，相机 2 应跟着夹爪移动。评估时沿用这套映射。"
        ],
        [
          "先训练一个小适配器",
          "用 lerobot-train 加载 lerobot/smolvla_base，通过 --dataset.episodes 指定 40 段训练示范的编号。设置 --peft.method_type=LORA 和 --peft.r=8。LoRA 固定原始权重，用低秩矩阵学习选定权重的改变量。用 16 GB 显卡时，先设 --batch_size=2 试跑 20 步。等优化器开始更新后记录峰值显存，确认有余量再延长训练。 下方命令只用第 0、1 段检查训练流程。正式比较时从基础模型重新开始，换用新的输出目录和前面选好的 40 个训练编号。"
        ]
      ],
      "lab": "固定随机种子和预处理方式，让基础模型和加上适配器的模型读取相同的测试帧。把预测序列中的第一个动作与示范动作换算到相同单位，逐关节计算平均绝对误差。并排列出微调前后的数值，标出误差变大的关节。要知道实际抓取成功率，还得另做真机测试。"
    },
    "refs": [
      [
        "SO-100 demonstrations",
        "https://huggingface.co/datasets/lerobot/svla_so100_pickplace"
      ],
      [
        "SmolVLA training",
        "https://huggingface.co/docs/lerobot/main/en/smolvla"
      ],
      [
        "Camera mapping",
        "https://huggingface.co/docs/lerobot/main/en/rename_map"
      ],
      [
        "LeRobot PEFT",
        "https://huggingface.co/docs/lerobot/main/en/peft_training"
      ],
      [
        "GPU sizing",
        "https://huggingface.co/docs/lerobot/main/en/hardware_guide"
      ]
    ],
    "code": "# LeRobot with training, smolvla and peft extras\nlerobot-train \\\n  --policy.path=lerobot/smolvla_base \\\n  --dataset.repo_id=lerobot/svla_so100_pickplace \\\n  --dataset.episodes='[0,1]' \\\n  --rename_map='{\"observation.images.top\":\"observation.images.camera1\",\"observation.images.wrist\":\"observation.images.camera2\"}' \\\n  --policy.device=cuda --batch_size=2 --steps=20 \\\n  --peft.method_type=LORA --peft.r=8 \\\n  --policy.push_to_hub=false --trackio.enable=false \\\n  --output_dir=outputs/train/smolvla_smoke",
    "codeLabel": "SmolVLA · CUDA"
  },
  {
    "id": "pi05",
    "tag": "π0.5 · GR00T",
    "en": {
      "title": "Which layers can you tune on a 16 GB GPU?",
      "intro": "A 16 GB GPU may run the policy comfortably and still run out of memory on the first training step. Activations, gradients and optimizer state all take space. How much you need depends in part on which weights you update.",
      "sections": [
        [
          "Choose what π0.5 learns",
          "In LeRobot, --policy.train_expert_only=true freezes the vision-language model and trains the action expert and projections. For a smaller update, use LoRA. By default, π0.5 adapters target the expert’s query and value projections plus the action and time projections. Both approaches use demonstrations. Neither requires a reward signal."
        ],
        [
          "How flow matching produces motion",
          "The action expert learns a velocity field along a path between noise and example action chunks. During inference the policy takes several steps along the learned field to produce a command sequence. An adapter can change that field while much of the visual and language backbone stays fixed."
        ],
        [
          "Count the weights in one layer",
          "Consider a hypothetical 2,048 × 2,048 projection with no bias. Updating the entire matrix trains 4,194,304 weights. Rank-8 LoRA learns two smaller matrices with 8 × (2,048 + 2,048) = 32,768 weights, about 0.78% of the original count. The frozen matrix still occupies memory. That percentage applies only to trainable weights in this layer."
        ],
        [
          "Match GR00T to the software version",
          "LeRobot’s main branch supports GR00T N1.7. Its defaults freeze the language and vision backbones and train the projectors, the action diffusion model and the action head’s vision-language normalization. For an older N1.5 checkpoint, use a separate environment with lerobot==0.5.1. Record the checkpoint and package version together. NVIDIA lists 16 GB for N1.7 inference and at least 40 GB for default fine-tuning."
        ],
        [
          "Read the measurement carefully",
          "One community experiment reports 9.75 GB peak training memory for π0.5 with a frozen vision tower, BF16, checkpointing, rank 16, alpha 32 and a batch of three. The authors used a 24 GB RTX 4090. An RTX 4080 user also reported tuning GR00T N1.5 with rank 16 and the diffusion model frozen. Neither report measures a 16 GB RTX 5000 Ada laptop. For N1.6 and N1.7, budget a larger remote GPU."
        ]
      ],
      "lab": "Physical Intelligence estimates over 22.5 GB for single-GPU LoRA in openpi. Treat LeRobot on 16 GB as an experiment. Try π0.5 with rank-8 LoRA, BF16, gradient checkpointing and a batch of one. Log trainable parameter count and peak GPU memory across ten optimizer steps and a checkpoint save. If memory runs out, record the failing stage and repeat on a larger GPU."
    },
    "zh": {
      "title": "用 16 GB 显卡微调 π0.5 和 GR00T，该动哪些层？",
      "intro": "同一张 16 GB 显卡，跑推理还有余量，一开始训练却可能耗尽显存。除了模型权重，训练还得存中间激活值、梯度和优化器状态。估算开销时，先确定哪些权重需要更新。",
      "sections": [
        [
          "决定让 π0.5 学什么",
          "在 LeRobot 里设置 --policy.train_expert_only=true，会冻结视觉语言模型，训练动作专家和投影层。想再减少可训练参数，可以用 LoRA。π0.5 默认给动作专家的查询和值投影、动作投影和时间投影加适配器。这里两种做法都从示范中学习，无需奖励信号。"
        ],
        [
          "流匹配怎样生成动作",
          "流匹配（Flow Matching）在噪声和示范动作块之间构造路径，动作专家学习沿途各处的速度场。推理时，模型从噪声出发，沿学到的速度场迭代几步，得到一段动作指令。适配器能改变这个速度场，同时保留视觉语言主干的大部分权重。"
        ],
        [
          "算一层到底要训练多少参数",
          "假设一个投影层没有偏置，权重矩阵大小为 2,048 × 2,048。整层微调要更新 4,194,304 个权重。秩为 8 的 LoRA 只训练两个小矩阵，共有 8 × (2,048 + 2,048) = 32,768 个权重，约占原来的 0.78%。冻结的原始矩阵仍占显存。这个比例只说明这一层要更新多少参数。"
        ],
        [
          "让 GR00T 权重和软件版本匹配",
          "LeRobot 主分支支持 GR00T N1.7。默认冻结语言和视觉主干，训练投影层、生成动作的扩散模型，以及动作头里处理视觉语言特征的归一化层。要复用 N1.5 的旧权重，另建环境安装 lerobot==0.5.1。保存实验记录时，把模型权重版本和软件版本写在一起。 NVIDIA 为 N1.7 列出的最低显存为推理 16 GB、默认微调 40 GB。"
        ],
        [
          "怎么看社区的显存记录",
          "一组 π0.5 社区实验冻结视觉编码器，开启 BF16 和梯度检查点，LoRA 的秩为 16、alpha 为 32，每批 3 条，报告训练峰值为 9.75 GB。实验用的是 24 GB RTX 4090。另有 RTX 4080 用户报告，用秩 16 的 LoRA 并冻结扩散模型后跑通了 GR00T N1.5。两者都没有测过 16 GB RTX 5000 Ada 笔记本。N1.6 和 N1.7 建议优先安排大显存云端实验。"
        ]
      ],
      "lab": "Physical Intelligence 估计，使用 openpi 在单卡上做 LoRA 微调需要超过 22.5 GB 显存。可以用 LeRobot 在 16 GB 显卡上做一次小实验。π0.5 选秩 8 的 LoRA，启用 BF16 和梯度检查点，每批 1 条样本。记录可训练参数量，完成 10 次优化器更新并保存一次模型，检查全程显存峰值。如果显存不足，记下出错的阶段，换显存更大的卡复测。"
    },
    "refs": [
      [
        "openpi requirements",
        "https://github.com/Physical-Intelligence/openpi#requirements"
      ],
      [
        "LeRobot π0.5",
        "https://huggingface.co/docs/lerobot/main/en/pi05"
      ],
      [
        "π0.5 adapter targets",
        "https://github.com/huggingface/lerobot/blob/main/src/lerobot/policies/pi05/modeling_pi05.py"
      ],
      [
        "GR00T versions",
        "https://huggingface.co/docs/lerobot/main/en/groot"
      ],
      [
        "GR00T training options",
        "https://github.com/huggingface/lerobot/blob/main/src/lerobot/policies/groot/configuration_groot.py"
      ],
      [
        "NVIDIA · N1.7 GPU requirements",
        "https://github.com/NVIDIA/Isaac-GR00T/blob/main/getting_started/hardware_recommendation.md"
      ],
      [
        "π0.5 · model",
        "https://huggingface.co/lerobot/pi05_base"
      ],
      [
        "Community · π0.5 measurements",
        "https://github.com/YunXiaoyia/alicia-d-vla-benchmark/tree/main/pi0_5"
      ],
      [
        "N1.5 user report",
        "https://huggingface.co/blog/nvidia/gr00t-n1-5-so101-tuning#689241b38fd03335ed89e36e"
      ],
      [
        "N1.6 example",
        "https://wiki.seeedstudio.com/fine_tune_gr00t_n1.6_for_lerobot_so_arm_and_deploy_on_agx_orin/"
      ]
    ]
  },
  {
    "id": "ppo",
    "tag": "PPO",
    "en": {
      "title": "How does PPO learn when to close the gripper?",
      "intro": "A simulated SO-101 reaches the cube. Close too early and the fingers knock it aside. Close at the right moment and the arm can lift it. How much should one good grasp change the next attempt?",
      "sections": [
        [
          "Five steps, two rewards",
          "Consider a toy task with five steps. Give the arm 0.4 points the first time the cube clears the table and 1 more point if it still holds the cube at the end. The quick grasp A earns [0.4, 0, 0, 0, 0]. The careful grasp B earns [0, 0, 0.4, 0, 1]. These are invented traces. Both start in the same state."
        ],
        [
          "The clock changes the score",
          "The return G adds the rewards, weighting step t by γ raised to the power t − 1. With γ = 0.50, the delayed lift contributes 0.4 × 0.5² = 0.10. The final hold adds 0.5⁴ = 0.0625. B earns 0.1625, so the arm can improve its score by taking A, even though it ends empty-handed. Raise γ to 0.90 and B earns 0.324 + 0.6561 = 0.9801. A always earns 0.4 with the lift bonus on."
        ],
        [
          "How a policy starts to change",
          "Suppose the policy chooses B with probability p and A otherwise. Its expected return is (1 − p)Gₐ + pGᵦ. At γ = 0.90, moving p from 0.50 to 0.60 gains 0.10 × (0.9801 − 0.4) = 0.05801. At γ = 0.50 the same change hurts. A real robot must estimate the returns from trials, including the times its grip slips."
        ],
        [
          "Run the two-choice experiment",
          "Set γ to 0.50 and run ten updates. Now remove the lift bonus and run them again. Watch which way the probability moves. A final hold is the only way to earn points in the second run, so early failures give the learner little information. Track the fraction of cubes held at the end separately from the return."
        ],
        [
          "Follow one grasp",
          "The calculation above assumes two known outcomes. PPO learns from sampled trajectories. In MuJoCo Playground’s SO101PickCube, the policy samples joint commands from the current simulation state. The task rewards grasping, lifting and moving the cube toward a target above the table. A critic predicts the return from each state. PPO estimates an advantage for each action, measuring how much better or worse the outcome was than expected."
        ],
        [
          "Work through a clipped update",
          "Suppose closing the gripper had an advantage of +2. For that same command in the same state, the new policy assigns a probability density 1.5 times the old one. With a clip parameter of 0.2, the PPO objective takes the smaller of 1.5 × 2 and 1.2 × 2. This sample contributes 2.4. Raising the ratio further earns no extra credit here. Other samples can still move the policy."
        ],
        [
          "Train and replay",
          "With uv installed on Linux or macOS, run the first CPU command to train across 64 simulated worlds. PPO collects fresh attempts after each round of updates. Once training saves a checkpoint, use the second command to watch it in MuJoCo Studio. Physical deployment requires a separate wrist-camera policy, SO101PickCubeVision, and hardware calibration."
        ]
      ],
      "lab": "Compare an early and a late checkpoint on the same 20 starting poses. Count trials where the cube reaches the target and stays there for one second. Record drops separately. If returns rise but success stays flat, replay a failure and check which part of the grasp still earns reward."
    },
    "zh": {
      "title": "PPO 如何学会何时合拢夹爪？",
      "intro": "仿真里的 SO-101 已经伸到方块旁边。夹爪合得太早，指尖会把方块碰开。时机刚好，机械臂就能把它提起来。一次成功的抓取，应该在多大程度上影响下一次尝试？",
      "sections": [
        [
          "五个时间步，两次得分机会",
          "设一轮只有五步，方块第一次离开桌面得 0.4 分，到第五步结束时还拿在手上，再得 1 分。两条轨迹从同一状态出发。A 的逐步奖励为 [0.4, 0, 0, 0, 0]，B 的奖励为 [0, 0, 0.4, 0, 1]。这里用的是教学示例，数值由我们设定。"
        ],
        [
          "同一串奖励，为什么能算出不同的结果？",
          "折扣回报 G 把每一步的奖励加起来，第 t 步的权重为 γ 的 t − 1 次方。把折扣因子 γ 设为 0.50，B 在第三步提起方块，只计 0.4 × 0.5² = 0.10 分。最后拿稳的 1 分也只计 0.5⁴ = 0.0625 分。B 总共得到 0.1625 分，输给了空手而归的 A。把 γ 调到 0.90，B 的回报升至 0.324 + 0.6561 = 0.9801。只要保留提起奖励，A 的回报始终是 0.4。"
        ],
        [
          "策略会往哪个方向变？",
          "假设策略以概率 p 选择 B，其余时候选择 A。期望回报就是 (1 − p)Gₐ + pGᵦ。当 γ = 0.90，把 p 从 0.50 提高到 0.60，期望回报增加 0.10 × (0.9801 − 0.4) = 0.05801。换成 γ = 0.50，同样的调整反而会降低回报。真机每次抓取都可能滑落，策略得从多轮尝试中估计这个差值。"
        ],
        [
          "试试两种抓法",
          "把 γ 调到 0.50，运行十次更新。取消提起奖励后再运行十次，观察选择 B 的概率朝哪个方向变。第二轮里，只有拿到最后才能得分，前期失败的尝试给出的反馈很少。评估时，单独记录最后仍拿稳方块的比例，和回报一起看。"
        ],
        [
          "跟着夹爪看一次抓取",
          "上面的计算假设两种结果都已知。PPO 则从采样得到的轨迹中学习。在 MuJoCo Playground 的 SO101PickCube 任务中，策略根据当前仿真状态采样，生成关节指令。夹住方块、提起方块、把它移向桌面上方的目标点都能获得奖励。价值网络会预测从当前状态出发，接下来能拿到多少累计奖励。PPO 据此估算每个动作的优势值，衡量结果比预期好或差多少。"
        ],
        [
          "算一遍 PPO 的裁剪",
          "假设合拢夹爪这个动作的优势值为 +2。在相同状态下，新策略给同一动作的概率密度是旧策略的 1.5 倍。设裁剪参数为 0.2，PPO 会在 1.5 × 2 和 1.2 × 2 中取较小值。这条样本对目标函数的贡献是 2.4。继续提高这个比值也不会让这条样本多得分，其他样本仍会影响策略更新。"
        ],
        [
          "训练与回放",
          "在装好 uv 的 Linux 或 macOS 上，运行第一条 CPU 命令，同时训练 64 个仿真环境。每轮更新后，PPO 都用新策略重新采集数据。保存检查点后，运行第二条命令，在 MuJoCo Studio 中观察动作。若要迁移到真机，还需训练使用腕部相机的 SO101PickCubeVision 策略，并标定硬件。"
        ]
      ],
      "lab": "选一个早期检查点和一个后期检查点，用相同的 20 组初始姿态分别测试。把方块送到目标点并保持一秒算成功，另记掉落次数。如果累计奖励上升、成功率却没变，回放一次失败，看看哪一步仍然拿到了奖励。"
    },
    "code": "# Train SO101PickCube on CPU\nuvx --default-index https://pypi.org/simple --python 3.14 \"playground[rl]>=1.1\" \\\n  train rsl_rl \\\n  --env=SO101PickCube \\\n  --logdir=/tmp/rslrl_logs/so101_pick_cube \\\n  --overrides='{\"nworld\": 64}'\n\n# Play trained policy in MuJoCo Studio web viewer\nuvx --default-index https://pypi.org/simple --python 3.14 \"playground[rl]>=1.1\" \\\n  play rsl_rl \\\n  --env=SO101PickCube \\\n  --resume_path=/tmp/rslrl_logs/so101_pick_cube",
    "refs": [
      [
        "MuJoCo Playground quickstart",
        "https://github.com/google-deepmind/mujoco_playground#train-visualize-and-deploy-an-rl-policy"
      ],
      [
        "SO-101 reward configuration",
        "https://github.com/google-deepmind/mujoco_playground/blob/main/mujoco_playground/tasks/manipulation/pick_cube/so101/task.py"
      ],
      [
        "PPO-Clip equations",
        "https://github.com/openai/spinningup/blob/master/docs/algorithms/ppo.rst"
      ],
      [
        "Vision policy deployment",
        "https://github.com/google-deepmind/mujoco_playground/tree/main/mujoco_playground/tasks/manipulation/pick_cube/so101/deploy"
      ],
      [
        "OpenAI · Reward and return",
        "https://spinningup.openai.com/en/latest/spinningup/rl_intro.html"
      ],
      [
        "OpenAI · Policy gradients",
        "https://spinningup.openai.com/en/latest/spinningup/rl_intro3.html"
      ]
    ],
    "codeLabel": "MuJoCo · CPU"
  },
  {
    "id": "hil-serl",
    "tag": "HIL-SERL",
    "en": {
      "title": "Can an SO-101 learn from a human takeover?",
      "intro": "The SO-101 pushes a foam block toward a taped square. Halfway there, the block slips sideways. A human steers the arm behind the block and hands control back. What can the robot learn from that correction?",
      "sections": [
        [
          "Decide what counts as success",
          "Clamp both arms, clear the workspace and limit speed and travel. Keep a power cutoff within reach. Record several slow pushes with the leader arm. Label success only when the block rests entirely inside the square. Start with manual labels. For automatic scoring, use successes and failures to train a vision classifier to give 1 for success and 0 otherwise. Test it on unseen frames where the block straddles the tape or the gripper hides an edge."
        ],
        [
          "Record the correction",
          "In LeRobot’s SO-101 leader mode, press Space to take over, guide the follower back into position with the leader, then press Space again to return control. Stop immediately if the robot moves unexpectedly. Log the action actually executed and mark the intervention. HIL-SERL stores the transition in online replay and also adds the correction to the demonstration buffer."
        ],
        [
          "How SAC uses that example",
          "Soft Actor-Critic samples from both buffers. Its critics estimate the long-term value of actions. The policy favors promising actions while an entropy term encourages exploration. Here SAC updates a dedicated controller. Direct reinforcement learning on a vision-language-action model would require connecting the reward to updates of that model’s own trainable parameters."
        ]
      ],
      "lab": "Freeze the policy. Try four starting positions five times each under supervision. Count unaided successes out of 20, interventions and safety stops. A rescued push can earn the task reward but counts as assisted. Check the classifier’s verdict against the video for every trial."
    },
    "zh": {
      "title": "人接管一次，SO-101 能学到什么？",
      "intro": "SO-101 正把泡沫块推向胶带围成的方框，推到一半，方块滑向一侧。操作员接管机械臂，把夹爪移回方块后方，再把控制权交给策略。这次纠正能教会机器人什么？",
      "sections": [
        [
          "先约定怎样算成功",
          "把主臂和从臂夹紧，清空工作区，限制速度和运动范围，确保随时能切断电源。用主臂慢速示范几次推块。只有方块完全进入框内并停稳，才标为成功。起步时可手工标记成败。若想自动给分，用成功和失败的画面训练视觉分类器，成功给 1 分，其余给 0 分。再用没参与训练的画面测试，重点检查方块压线、夹爪挡住边缘时是否误判。"
        ],
        [
          "把接管过程记下来",
          "在 LeRobot 的 SO-101 主臂控制模式下，按空格键接管，用主臂引导从臂回到合适的位置，再按一次空格键交还控制权。若机械臂出现异常动作，立即停机。记录实际执行的动作，并标明接管时段。HIL-SERL 把这一步的交互存入在线经验池，也会把人的纠正动作存入示范池。"
        ],
        [
          "SAC 怎样利用这次纠正",
          "SAC（Soft Actor-Critic）从两个池中抽取样本。价值网络估算各个动作的长期收益，策略会更倾向于选择预期收益高的动作，熵项则鼓励继续探索。这里更新的是独立的控制策略。要直接用强化学习对视觉语言动作模型（VLA）做后训练，还需要让奖励信号参与更新 VLA 自身的可训练参数。"
        ]
      ],
      "lab": "固定策略参数，在有人监护的情况下，选 4 个起点各试 5 次。统计 20 次里独立成功的次数，另记接管次数和安全停机次数。接管后推入框内仍可获得任务奖励，但评估时要记为有人协助。逐次回看录像，核对分类器的判断。"
    },
    "refs": [
      [
        "LeRobot real-robot guide",
        "https://huggingface.co/docs/lerobot/main/en/hilserl"
      ],
      [
        "LeRobot replay buffers",
        "https://github.com/huggingface/lerobot/blob/main/examples/tutorial/rl/hilserl_example.py"
      ],
      [
        "HIL-SERL project",
        "https://hil-serl.github.io/"
      ],
      [
        "Soft Actor-Critic",
        "https://spinningup.openai.com/en/latest/algorithms/sac.html"
      ],
      [
        "SO-101 · Calibration",
        "https://huggingface.co/docs/lerobot/main/en/so101"
      ]
    ]
  },
  {
    "id": "vla-rl",
    "tag": "VLA + RL",
    "en": {
      "title": "Did RL improve the π0.5 policy?",
      "intro": "A vision-language-action model sees a tabletop and reads a request to put the blue cube in a bowl. It grasps the right cube but releases it on the rim. What feedback would help on the next attempt?",
      "sections": [
        [
          "Choose the signal",
          "A human can demonstrate a later release. Supervised fine-tuning (SFT) raises the likelihood of a matching action under similar observations. With reinforcement learning, the environment can instead score where the cube comes to rest. An unfamiliar wrist path can earn full credit. The test for success has to exclude cubes that bounce out of the bowl."
        ],
        [
          "Know which weights changed",
          "A compact SAC controller trained beside a frozen VLA can improve the combined system while leaving the VLA unchanged. To study direct VLA post-training, follow the RLinf example that updates an OpenPI π0.5 policy with PPO in RoboLab. That example uses a DROID robot in simulation. Moving it to an SO-101 requires matching the cameras, joint commands, action timing and termination rules."
        ],
        [
          "Compare PPO and GRPO",
          "PPO can use a learned value function to estimate how much better an action did than expected. Group Relative Policy Optimization (GRPO) compares several rollouts for the same task. If all attempts fail with reward zero, the group provides no preference. Try a simulation that sometimes succeeds before scaling up. Plan for rollout workers as well as training memory, usually on cloud GPUs."
        ],
        [
          "Compare the same starting states",
          "Save the SFT checkpoint and evaluate both policies on the same 20 held-out starts. In a hypothetical trial, the updated policy fixes four misses but loses two earlier successes. The change is (4 − 2) / 20 = 10 percentage points. Inspect the two regressions. If one run received operator help, report assisted trials separately. A small paired test can reveal failure modes even when it cannot establish a reliable gain."
        ]
      ],
      "lab": "Design a paired evaluation before training. Record each start, instruction, policy checkpoint, final cube position, intervention and elapsed time. Define a success as the right cube resting inside the bowl after release. Replay a failure and check whether the reward detects it."
    },
    "zh": {
      "title": "用 RL 后训练，π0.5 真的抓得更准了吗？",
      "intro": "给视觉语言动作模型（VLA）一张桌面图像和指令“把蓝色方块放进碗里”。机械臂夹对了方块，却在碗沿上方提前松手。下一轮应该给它什么反馈？",
      "sections": [
        [
          "选择学习信号",
          "人可以示范一次稍晚松手的动作。监督微调（SFT）会让策略在相似观测下倾向于做出示范中的动作。用强化学习时，也可以直接按方块最终停留的位置给分。即使手腕走了一条人从没示范过的路线，只要放得准，也能拿满分。成功判据要排除碰到碗底又弹出去的情况。"
        ],
        [
          "确认更新了哪组权重",
          "如果冻结 VLA，只训练旁边的小型 SAC 控制器，整套系统的表现可能提升，VLA 的参数却没有变化。要研究直接更新 VLA 的强化学习，可以读 RLinf 的 RoboLab 实例，看看 PPO 怎样更新 OpenPI π0.5 策略。该实例使用仿真的 DROID 机器人。换成 SO-101，需要重新对齐相机、关节指令、动作时序和终止条件。"
        ],
        [
          "比较 PPO 和 GRPO",
          "PPO 可以用学到的价值函数来估计一个动作比预期好多少。组相对策略优化（GRPO）则比较同一任务下的一组尝试。若每次都失败且奖励全为零，组内就分不出好坏。先选一个偶尔能成功的仿真任务。扩大规模时，除了训练显存还要预留采样资源，建议安排在云端。"
        ],
        [
          "让两个策略从相同起点出发",
          "保留 SFT 检查点，用训练时没见过的同一组 20 个起点分别测试两个策略。假设新策略救回了 4 次原先的失败，又把原先成功的 2 次做错了，成功率净增 (4 − 2) / 20 = 10 个百分点。回看退步的两次。如果测试时有人接管，就把它们单独列出。这样的小样本适合查找失败原因，还不足以断言提升稳定。"
        ]
      ],
      "lab": "先做一张配对评估表，逐项记录起点、指令、策略检查点、最终落点、是否接管和用时。把成功定义成松手后正确的方块停在碗里。回放一次失败，检查奖励函数能否识别它。"
    },
    "refs": [
      [
        "RLinf · π0.5 with PPO in RoboLab",
        "https://rlinf.readthedocs.io/en/latest/rst_source/examples/embodied/robolab.html"
      ],
      [
        "RLinf · SO-101 demonstrations and corrections",
        "https://rlinf.readthedocs.io/en/latest/rst_source/examples/embodied/so101.html"
      ],
      [
        "OpenPI · Model checkpoints",
        "https://github.com/Physical-Intelligence/openpi"
      ],
      [
        "RLinf · PPO and GRPO",
        "https://github.com/RLinf/RLinf"
      ]
    ]
  }
];
const robotLabNotes = [
  {
    "en": {
      "title": "Why does the second tray have to wait?",
      "intro": "Both empty trays reach their destinations in the replay. To see whether they ever occupied the same marked spot on the virtual bench, rewind and check when each tray entered and left it.",
      "sections": [
        [
          "Read the scene and the event log",
          "In SimReady Lab Bench, articulated parts and simulated contact help explain how an object moves. OpenRSI Instrument Hall lets you inspect simulated workcells and the evidence behind each device model. For our tray example, sketch the spot and label its boundaries. Use the scene to check whether a tray has actually cleared them."
        ],
        [
          "Work out the waiting time",
          "PyLabRobot provides a common Python interface across devices. OpenRSI uses it to track virtual objects. A scheduler still needs a rule for who goes first. In this paper exercise, the first arrival keeps the spot until it leaves. Tray A enters at 0 seconds and leaves at 6. Tray B arrives at 2 seconds and needs 3 seconds there. B waits 6 − 2 = 4 seconds, enters at 6 and leaves at 9. We allow entry at the instant of release."
        ],
        [
          "Test a delay",
          "LabAtlas provides expert trajectories to replay and scores individual criteria. Borrow that approach here. Check the entry order, compare the occupancy intervals and verify both departures. Replaying the original timestamps checks the recorded sequence. To test the scheduler, change one departure time and let it decide again when B can enter."
        ]
      ],
      "lab": "On a timeline, delay A’s departure to 8 seconds. Keeping B’s recorded entry at 6 creates 2 seconds of overlap. A fresh scheduling decision should move B’s entry to 8 and departure to 11. Check for zero overlap and a 6-second wait. These are predictions for the virtual bench."
    },
    "zh": {
      "title": "第二只托盘为什么要等？",
      "intro": "回放的最后一帧里，两只空托盘都到了目的地。它们本该轮流经过虚拟工作台上的标记区。想知道途中有没有挤到一起，得把回放往前拖，记下每只托盘进出标记区的时刻。",
      "sections": [
        [
          "对照场景和事件记录",
          "SimReady Lab Bench 用可动部件和接触仿真来呈现物体是怎么移动的。在 OpenRSI Instrument Hall 里，你可以查看模拟工作站，也能查到各设备模型有哪些资料支持。回到托盘例子，先画出标记区的边界，再对照场景检查托盘是否已经完全离开。"
        ],
        [
          "算出第二只托盘要等多久",
          "PyLabRobot 为不同设备提供统一的 Python 接口。OpenRSI 用它跟踪虚拟物品的归属。谁先使用标记区，还得由调度规则决定。这道纸上练习约定先到先用，前一只离开的瞬间，下一只就可以进入。A 在第 0 秒进入，第 6 秒离开。B 在第 2 秒到达，需要占用 3 秒。它要等 6 − 2 = 4 秒，第 6 秒进入，第 9 秒离开。"
        ],
        [
          "把离开时间推迟两秒",
          "LabAtlas 提供可回放的专家轨迹，还能逐项查看评分结果。借用这种方法，分别检查进入顺序、占用时间是否重叠，以及两只托盘是否都已离开。沿用原来的时间戳回放，可以核对当时发生了什么。要检验调度器能否应对延迟，就改变 A 离开的时间，让调度器重新决定 B 何时进入。"
        ]
      ],
      "lab": "画一条时间轴，把 A 离开的时刻推迟到第 8 秒。若 B 仍按原记录在第 6 秒进入，两只托盘会重叠占用 2 秒。重新调度后，B 应在第 8 秒进入，第 11 秒离开。核对两项结果，重叠时间应为零，B 的等待时间应为 6 秒。以上数字均由虚拟工作台的假设推算得出。"
    }
  },
  {
    "en": {
      "title": "Why does the gripper miss the mark on video?",
      "intro": "In a simulation, a foam disk ends up centered on a printed cross. In a recording of a real robot, it lands to the right. Before blaming the policy, check what the camera could see and when the gripper let go.",
      "sections": [
        [
          "Compare what each policy sees",
          "IsaacLabTutorial trains an SO-101 teacher with simulator state, then distills its behavior into a policy that uses a wrist camera. NVIDIA’s SO-101 Workshop follows the transfer to hardware. For a fair comparison, pair a simulated camera-policy replay with a real recording. Match the starting pose and compare the first frame after release."
        ],
        [
          "Measure the miss in millimeters",
          "Suppose a calibrated overhead view shows 2 pixels per millimeter across the tabletop. The disk center lands 6 pixels right and 8 pixels above the cross. That gives offsets of 3 and 4 mm. The straight-line error is √(3² + 4²) = 5 mm. A 4 mm tolerance makes this a miss. A tilted wrist view needs its own calibration."
        ],
        [
          "Look a few frames earlier",
          "RoboClock measures timing on two ARX X5 arms. In a handoff replay, mark when the receiving gripper supports the prop and when the other lets go. A gap can explain a drop. Saman Mahdian’s simulations also show a Panda on a Ridgeback base. Check where the base stopped before assigning the whole error to the arm."
        ],
        [
          "Check whether the target was visible",
          "ChemLab offers 3D room views. Hooke provides recorded camera views and replays. Compare sightlines to an empty rack. Mark any frame where the gripper hides the reference point as unscorable."
        ]
      ],
      "lab": "Score three hypothetical pairs at a 4 mm tolerance. Simulation errors are 2, 3 and 1 mm. Real errors are 5 mm, 3 mm and one obscured view. Excluding the obscured pair leaves two simulated successes and one real success in two comparable trials."
    },
    "zh": {
      "title": "仿真里放得准，真机录像里为什么偏了？",
      "intro": "仿真中，泡沫圆片正好落在十字标记中央。换到真机录像里，圆片却偏右。先看看相机拍到了什么，再看看夹爪在哪一帧松开，就能缩小排查范围。",
      "sections": [
        [
          "先看策略能看到什么",
          "IsaacLabTutorial 先让 SO-101 的教师策略读取仿真状态，再通过蒸馏让使用腕部相机的学生策略学会同样的动作。NVIDIA 的 SO-101 Workshop 进一步讨论如何迁移到真机。比较两段录像时，仿真侧也要用相机策略。选取起始姿态相同的片段，对照松爪后的第一帧。"
        ],
        [
          "把偏差换算成毫米",
          "假设俯视相机已标定，桌面上每毫米对应 2 个像素。画面中圆心比十字中心向右偏 6 个像素、向上偏 8 个像素，换算后分别是 3 毫米和 4 毫米。直线距离为 √(3² + 4²) = 5 毫米。如果允许的偏差是 4 毫米，这次就没达标。斜拍的腕部相机需要单独标定。"
        ],
        [
          "往前多看几帧",
          "RoboClock 用两支 ARX X5 机械臂考察动作时机。回看双臂交接时，标出接收方托住道具和递出方松手的时刻。如果先松手、后托住，就可能导致道具掉落。Saman Mahdian 的仿真还展示了装在 Ridgeback 移动底盘上的 Panda 机械臂。看这类录像时，先核对底盘停在哪里，再判断有多少偏差来自机械臂。"
        ],
        [
          "检查目标是否可见",
          "ChemLab 提供房间的三维视图，Hooke 可以查看相机画面和录像回放。对比不同视角下的空架，看看哪些位置容易被遮挡。如果夹爪挡住了参照点，就把这一帧标为无法判定。"
        ]
      ],
      "lab": "用 4 毫米的容差，给三组假想记录打分。仿真偏差依次为 2、3、1 毫米。真机前两次偏差为 5、3 毫米，第三次画面被遮挡。剔除第三组后，还剩两组可比记录。仿真两次达标，真机一次达标。"
    }
  }
];
const robotProjects = [
  [
    "SimReady Lab Bench",
    "Workstation geometry",
    "工作站布局",
    "https://github.com/caoandong/simready-lab-bench",
    "https://www.antoniocao.com/writing/sim-ready-lab/videos/compiled-lab-walkthrough.mp4"
  ],
  [
    "RoboClock",
    "Two-arm timing",
    "双臂时序",
    "https://github.com/roboclockai/roboclock",
    "https://roboclockai.github.io/assets/videos/laboratory/C1/demo.mp4"
  ],
  [
    "NVIDIA SO-101 Workshop",
    "Simulation to hardware",
    "仿真到真机",
    "https://github.com/isaac-sim/Sim-to-Real-SO-101-Workshop",
    "https://docs.nvidia.com/learning/physical-ai/sim-to-real-so-101/latest/_images/so101_vial_to_rack_task.gif"
  ],
  [
    "LabAtlas",
    "Multi-view replay",
    "多视角回放",
    "https://github.com/CSU-JPG/LabAtlas",
    "https://huggingface.co/datasets/yumingfu/labatlas_page_media/resolve/main/tasks/042_thermal_cycler_loading_and_retrieval/four_views.mp4"
  ],
  [
    "OpenRSI Instruments",
    "Workstation scheduling",
    "工作站调度",
    "https://github.com/di-omics/autonomous-lab-instruments",
    "https://di-omics.github.io/autonomous-lab-instruments/functional-units/workflow/"
  ],
  [
    "PyLabRobot",
    "Tray motion",
    "托盘轨迹",
    "https://github.com/PyLabRobot/pylabrobot",
    "https://raw.githubusercontent.com/PyLabRobot/pylabrobot/main/docs/cookbook/assets/star_movement_plate_to_alpaqua_core/animation.mp4"
  ],
  [
    "Embodied AI Simulation",
    "Mobile base and arm",
    "移动底盘与机械臂",
    "https://github.com/SamanMahdian/emboddied-AI-simulation",
    "https://github.com/SamanMahdian/emboddied-AI-simulation/tree/main/ridgeback-tube-transport-isaaclab"
  ],
  [
    "ChemLab",
    "Hand and scene views",
    "灵巧手与场景",
    "https://github.com/mbzuai-nlp/ChemLab",
    "https://mbzuai-nlp.github.io/ChemLab/research/#ex-hands"
  ],
  [
    "Hooke",
    "Alignment",
    "精密对位",
    "https://github.com/RobotEurekaLab/Hooke",
    "https://roboteurekalab.github.io/Hooke/docs/assets/lab-task-biology-insert_centrifuge_5430-mujoco.mp4"
  ],
  [
    "IsaacLabTutorial",
    "Teacher and student policies",
    "教师与学生策略",
    "https://github.com/isaac-sim/IsaacLabTutorial",
    "https://media.githubusercontent.com/media/isaac-sim/IsaacLabTutorial/main/media/demo.gif"
  ]
];
