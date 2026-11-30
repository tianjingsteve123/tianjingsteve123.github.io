# 出处、许可证和校验值 / Provenance, licences and checksums

`data/` 下的文件是 2026-11-26 取进本项目的。除了 [README.md](README.md) 和本文件，没有一个是本项目写的。
本文件记录：每个文件从哪里来、适用什么许可证、它的 SHA-256，以及哪些东西没有改动。

The files under `data/` were taken into this project on 2026-11-26. Apart from [README.md](README.md) and this
file, none of them was written by this project. This file records where each file comes from, which licence
applies, its SHA-256, and what was not changed.

## 1. 两个来源 / The two sources

| | NVIDIA cuPotential | OpenFreeEnergy openfe-benchmarks |
|---|---|---|
| 仓库 / repository | <https://github.com/NVIDIA/cuPotential> | <https://github.com/OpenFreeEnergy/openfe-benchmarks> |
| 版本 / version | 标签 / tag `v0.3.5`，提交 / commit `fbfc4cb6282cd52d33f7adbbcbaeaa5c19b47d74`（2026-11-15） | 提交 / commit `f85850eb2c4e53b6bbff563d882f4b6707a69d18` |
| 取了什么 / what was taken | `data/` 下的九个溶剂化体系和 TYK2 冻结体系的 `rbfe`，以及它们的说明文档；`LICENSE-apache.txt` / nine solvated systems and the `rbfe` case of the frozen TYK2 systems under `data/`, with their documents; `LICENSE-apache.txt` | `openfe_benchmarks/data/benchmark_systems/jacs_set/tyk2/` 下的蛋白、配体和说明；仓库根目录的 `LICENSE` / protein, ligands and note under that path; `LICENSE` of the repository root |
| 许可证 / licence | Apache-2.0（见第 4 节 / see section 4） | MIT（见第 4 节 / see section 4） |

cuPotential 的文件取自本项目目录下 `upstream/` 里的只读克隆（`git rev-parse HEAD` 给出上面的提交）。
cuPotential 自己的数据又是从 openfe-benchmarks 做出来的：八个蛋白是那里 `jacs_set/<name>/protein.pdb` 的
蛋白（上游没有为它们写明提交），冻结的 TYK2 体系用的是上面那个提交的 TYK2 蛋白、配体和网络文件。

The cuPotential files come from the read-only clone in `upstream/` of this project directory
(`git rev-parse HEAD` gives the commit above). cuPotential's own data was in turn made from openfe-benchmarks:
the eight proteins are those of `jacs_set/<name>/protein.pdb` there (upstream names no commit for them), and
the frozen TYK2 system uses the TYK2 protein, ligands and network file of the commit above.

## 2. 每个文件从哪里来 / Where each file comes from

cuPotential 的路径相对
<https://github.com/NVIDIA/cuPotential/blob/fbfc4cb6282cd52d33f7adbbcbaeaa5c19b47d74/>，openfe-benchmarks 的
路径相对
<https://github.com/OpenFreeEnergy/openfe-benchmarks/blob/f85850eb2c4e53b6bbff563d882f4b6707a69d18/>。
`<name>` 是 `mcl1`、`thrombin`、`tyk2`、`ptp1b`、`jnk1`、`p38`、`bace`、`cdk2` 之一。

Paths of cuPotential are relative to
<https://github.com/NVIDIA/cuPotential/blob/fbfc4cb6282cd52d33f7adbbcbaeaa5c19b47d74/>, paths of
openfe-benchmarks relative to
<https://github.com/OpenFreeEnergy/openfe-benchmarks/blob/f85850eb2c4e53b6bbff563d882f4b6707a69d18/>.
`<name>` is one of `mcl1`, `thrombin`, `tyk2`, `ptp1b`, `jnk1`, `p38`, `bace`, `cdk2`.

| 这里的路径 / path here | 来源 / source | 来源里的路径 / path in the source |
|---|---|---|
| `LICENSE-apache.cuPotential.txt` | cuPotential | `LICENSE-apache.txt` |
| `jacs_set/PROVENANCE.upstream.md` | cuPotential | `data/PROVENANCE.md` |
| `jacs_set/<name>/solvated.pdb.gz` | cuPotential | `data/<name>/solvated.pdb.gz` |
| `water_100k/solvated.pdb.gz` | cuPotential | `data/water_100k/solvated.pdb.gz` |
| `tyk2_rbfe/system.xml.gz` | cuPotential | `data/tyk2_alchemical/rbfe/system.xml.gz` |
| `tyk2_rbfe/positions.npz` | cuPotential | `data/tyk2_alchemical/rbfe/positions.npz` |
| `tyk2_rbfe/expressions.json` | cuPotential | `data/tyk2_alchemical/rbfe/expressions.json` |
| `tyk2_rbfe/preparation.json` | cuPotential | `data/tyk2_alchemical/rbfe/preparation.json` |
| `tyk2_rbfe/manifest.upstream.json` | cuPotential | `data/tyk2_alchemical/manifest.json` |
| `tyk2_rbfe/README.upstream.md` | cuPotential | `data/tyk2_alchemical/README.md` |
| `tyk2_rbfe/PROVENANCE.upstream.md` | cuPotential | `data/tyk2_alchemical/PROVENANCE.md` |
| `tyk2_openfe_benchmarks/protein.pdb` | openfe-benchmarks | `openfe_benchmarks/data/benchmark_systems/jacs_set/tyk2/protein.pdb` |
| `tyk2_openfe_benchmarks/ligands_antechamber_am1bcc.sdf` | openfe-benchmarks | `openfe_benchmarks/data/benchmark_systems/jacs_set/tyk2/ligands_antechamber_am1bcc.sdf` |
| `tyk2_openfe_benchmarks/PREPARATION_DETAILS.md` | openfe-benchmarks | `openfe_benchmarks/data/benchmark_systems/jacs_set/tyk2/PREPARATION_DETAILS.md` |
| `tyk2_openfe_benchmarks/LICENSE.openfe-benchmarks` | openfe-benchmarks | `LICENSE` |

改了名字的只有文档和许可证文件（加上 `.upstream`、`.cuPotential`、`.openfe-benchmarks`，免得和本项目自己
的文档重名）；数据文件的名字没有变，只是换了目录。

Only documents and licence files were renamed (`.upstream`, `.cuPotential` and `.openfe-benchmarks` were added
so that they do not collide with this project's own documents); the data files kept their names and only
changed folders.

## 3. 上游怎么说这些数据是做出来的 / What upstream says about how the data was made

下面是对两份上游文档的转述，原文随项目分发，以原文为准：`jacs_set/PROVENANCE.upstream.md` 和
`tyk2_rbfe/PROVENANCE.upstream.md`（后者还有 `tyk2_rbfe/README.upstream.md`）。本项目没有重做这些步骤，
也就没有独立验证它们；独立核对过的内容列在第 5、6 节和 [README.md](README.md) 里。

What follows restates two upstream documents; the originals are vendored and take precedence:
`jacs_set/PROVENANCE.upstream.md` and `tyk2_rbfe/PROVENANCE.upstream.md` (the latter together with
`tyk2_rbfe/README.upstream.md`). This project did not repeat these steps and therefore did not verify them
independently; what it did check independently is listed in sections 5 and 6 and in [README.md](README.md).

- **八个蛋白 / the eight proteins** (`jacs_set/<name>/solvated.pdb.gz`)：openfe-benchmarks 分发的 JACS 基准集
  蛋白（`jacs_set/<name>/protein.pdb`，原子一一对应），用 PDBFixer 在 pH 7 下补全缺失的原子和氢，溶在
  TIP3P-FB 水里（0.15 M NaCl，1 nm 的边距），再用 Amber14 和 OpenMM 8.4 最小化并平衡（200 ps 带限制，然后
  5 ns 不带限制的 NPT）。
  The proteins of the JACS benchmark set as distributed by openfe-benchmarks
  (`jacs_set/<name>/protein.pdb`, atom for atom), with missing atoms and hydrogens added (PDBFixer, pH 7),
  solvated in TIP3P-FB water with 0.15 M NaCl and 1 nm padding, minimised and equilibrated (200 ps restrained,
  then 5 ns unrestrained NPT) with Amber14 and OpenMM 8.4.
- **水盒子 / the water box** (`water_100k/solvated.pdb.gz`)：NVIDIA 用 OpenMM 8.4 建立并平衡的 TIP3P-FB 水
  盒子。上游的文档写的是 35,546 个水分子；文件里是 33,334 个水分子（100,002 个原子），这是本项目建体系时
  数出来的。
  A box of TIP3P-FB water built and equilibrated by NVIDIA with OpenMM 8.4. Upstream's document says 35,546
  water molecules; the file holds 33,334 (100,002 atoms), counted by this project when building the system.
- **冻结的 TYK2 体系 / the frozen TYK2 system** (`tyk2_rbfe/`)：用 openfe-benchmarks 的 TYK2 蛋白、配体坐标和
  AM1-BCC 电荷（电荷原样保留，没有重算），取数据集网络文件里已有的边 ejm_31 → ejm_42 和它的原子映射
  （0..29 → 0..29，31 → 30）；Amber14 + TIP3P + OpenFF Sage 2.2.1，菱形十二面体盒子，1 nm 边距，中和并加
  0.15 M 盐；用固定在提交 `1d4610ba845f6fd7b9a107b262a345d1a063d89a` 的 OpenFE HybridTopologyFactory 生成
  杂化体系（Gapsys v2 softcore，alpha 0.85）；在 `namd` 方案主 lambda 0.5 的窗口上最小化，再以 2 fs 跑
  5 ps、以 4 fs 跑 20 ps（LangevinMiddle，300 K，摩擦 1/ps）。生成用的是 OpenFE 1.13.0、OpenMM 8.4.0，
  准备是在一块 RTX 5090 上以 mixed 精度做的。它是固定窗口的哈密顿量和 MD 性能基准，不是一套完整的 FEP
  方案；上游说明那段很短的准备不代表热力学平衡。
  Built from the TYK2 protein, ligand coordinates and AM1-BCC charges of openfe-benchmarks (the charges are
  retained exactly, not computed again), with the existing edge ejm_31 → ejm_42 of the dataset's network file
  and its atom map (0..29 → 0..29, 31 → 30); Amber14 + TIP3P + OpenFF Sage 2.2.1 in a rhombic dodecahedron with
  1 nm padding, neutralised, 0.15 M salt; the hybrid system generated with OpenFE's HybridTopologyFactory pinned
  at commit `1d4610ba845f6fd7b9a107b262a345d1a063d89a` (Gapsys v2 soft-core, alpha 0.85); minimised in the
  window at master lambda 0.5 of the `namd` schedule, then run for 5 ps at 2 fs and 20 ps at 4 fs
  (LangevinMiddle, 300 K, friction 1/ps). Generation used OpenFE 1.13.0 and OpenMM 8.4.0; the preparation ran
  in mixed precision on an RTX 5090. It is a benchmark of a fixed-window Hamiltonian and of MD performance, not
  a complete FEP protocol; upstream states that the short preparation does not establish thermodynamic
  equilibration.
- **TYK2 的蛋白和配体 / the TYK2 protein and ligands** (`tyk2_openfe_benchmarks/`)：数据集的
  `PREPARATION_DETAILS.md` 说配体文件没有改动；蛋白文件用 Maestro 12.6 改过：封端基团从 UNK 改名为 ACE / NME
  并重新编号，封端基团和相邻残基之间的键是手工补上的。SDF 里每个配体的 `charge_provenance` 写着电荷方法
  `am1bcc_at`（AmberTools 24.8，OpenFE 1.8.0）。
  The dataset's `PREPARATION_DETAILS.md` says the ligand file was not changed; the protein file was changed
  with Maestro 12.6: the capping groups were renamed from UNK to ACE / NME and renumbered, and the bonds between
  the caps and their neighbouring residues were added by hand. The `charge_provenance` entry of every ligand in
  the SDF names the charge method `am1bcc_at` (AmberTools 24.8, OpenFE 1.8.0).

## 4. 许可证 / Licences

下表只转述来源自己的说法，不是本项目的法律判断。

The table only restates what the sources say themselves; it is no legal assessment by this project.

| 文件 / files | 来源怎么说 / what the source states | 写在哪里 / where |
|---|---|---|
| `tyk2_openfe_benchmarks/` 下的四个文件 / the four files under it | MIT，Copyright (c) 2022 Irfan Alibay | `tyk2_openfe_benchmarks/LICENSE.openfe-benchmarks` |
| `jacs_set/<name>/solvated.pdb.gz` | 上游数据集表的许可证一栏："MIT (openfe-benchmarks)" / the licence column of upstream's dataset table: "MIT (openfe-benchmarks)" | `jacs_set/PROVENANCE.upstream.md` |
| `water_100k/solvated.pdb.gz` | 同一张表 / the same table: "Apache-2.0, as this repository" | `jacs_set/PROVENANCE.upstream.md` |
| `tyk2_rbfe/` 下的数据文件、清单和 `README.upstream.md` / the data files, the manifest and `README.upstream.md` under it | 同一张表 / the same table: "MIT (openfe-benchmarks) ... for the inputs"；上游为这些衍生的体系保留了 MIT 声明 / upstream retains the MIT notice for these derived systems | `jacs_set/PROVENANCE.upstream.md`、`tyk2_rbfe/PROVENANCE.upstream.md` |
| 两个 `PROVENANCE.upstream.md` / the two `PROVENANCE.upstream.md` | SPDX 头 / SPDX header: Apache-2.0，Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES | 文件开头 / the top of each file |
| `LICENSE-apache.cuPotential.txt` | Apache License 2.0 的全文，前面有 NVIDIA 的版权行 / the full text of the Apache License 2.0, preceded by NVIDIA's copyright line | 文件本身 / the file itself |

cuPotential 仓库的 `NOTICE` 写明：仓库里 NVIDIA 自己的代码适用 Apache License 2.0，例外是 cupo 运行库等
几个专有的部分。那些例外不在这个目录里：这里只有数据和文档。

The `NOTICE` of the cuPotential repository states that NVIDIA's own code in the repository is under the Apache
License 2.0, with the cupo runtime and a few other proprietary parts as exceptions. None of those exceptions is
in this folder: it holds data and documents only.

所以两份声明都跟着这些文件走，它们也都在这里：MIT 声明的全文在下面，也在
`tyk2_openfe_benchmarks/LICENSE.openfe-benchmarks` 里；Apache License 2.0 的全文在
`LICENSE-apache.cuPotential.txt` 里（也见 <http://www.apache.org/licenses/LICENSE-2.0>）。

Both notices therefore travel with these files, and both are here: the full MIT notice follows and is also in
`tyk2_openfe_benchmarks/LICENSE.openfe-benchmarks`; the full text of the Apache License 2.0 is in
`LICENSE-apache.cuPotential.txt` (see also <http://www.apache.org/licenses/LICENSE-2.0>).

### openfe-benchmarks 的 MIT 声明 / the MIT notice of openfe-benchmarks

```text
MIT License

Copyright (c) 2022 Irfan Alibay

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## 5. SHA-256

`data/` 下每个取来的文件一行，格式是 `sha256sum` 的输出：64 位十六进制、两个空格、相对 `data/` 的路径。
二进制文件（`.gz`、`.npz`）的值是对文件原样的字节算的；文本文件的值是对 LF 行尾的内容算的，也就是 git 按
本项目的 `.gitattributes`（`* text=auto eol=lf`）存进仓库、再检出来的那个形式。

One line for every file under `data/` that was taken over, in the format of `sha256sum`: 64 hex digits, two
blanks, the path relative to `data/`. The value of a binary file (`.gz`, `.npz`) is taken over the bytes of
the file as they are; the value of a text file is taken over its content with LF line endings, the form in
which git stores it and checks it out under this project's `.gitattributes` (`* text=auto eol=lf`).

```text
4f321b887d0350e672e06c8a8bc85cff17ee2d1f3c360617079041ceee324c81  LICENSE-apache.cuPotential.txt
ff25cb812202e016d30e81cce459f70ba7b9f8457635d47c906ec6164d124ca0  jacs_set/PROVENANCE.upstream.md
cefefbbb4a88d720dc207ffadd3ddc7f64ea2f61713f3caa27e9364c2662eb65  jacs_set/bace/solvated.pdb.gz
6bdc38d1767bfd29140bfc5eba31daa9c4f059a4e2659397bdfbd5f6f27a6e11  jacs_set/cdk2/solvated.pdb.gz
cbcd747c8d5e6cb8bcac491f5b582e019308b1516de9b558080725ed9c227a0e  jacs_set/jnk1/solvated.pdb.gz
9aa3bfe5dbecf3c45ba4b08fac1f685ee249fcb601b3b5be4e2d3174ec857e1c  jacs_set/mcl1/solvated.pdb.gz
ff8445679a22bac83b26dfb6a2b8f815bf8e1ce52f42113d5e9641b0666e9672  jacs_set/p38/solvated.pdb.gz
53a8c6f80a15340487ad4edef565b13233edc72839151957c9cc7094dbda353b  jacs_set/ptp1b/solvated.pdb.gz
b5a017c181a26c967921092693e4835a77103a63571fd015ed1272aea48a89eb  jacs_set/thrombin/solvated.pdb.gz
3c6e89b933b994b113310f4000ad987e853530044bb3548a00359a89ee118f57  jacs_set/tyk2/solvated.pdb.gz
bcf849f59c95a7f80b50f38b34c1d64278a37a13e4b874ac5f7eaf1aff57b21f  tyk2_openfe_benchmarks/LICENSE.openfe-benchmarks
d9c02e4d69554e91aec68a8423c01dc78524cfe9e434edfabf5263320fef3bc2  tyk2_openfe_benchmarks/PREPARATION_DETAILS.md
7cd476fa7f2aa3dfb618c10fd802e637eaf7a2b708ef0961d2ed83f67d1ccc2c  tyk2_openfe_benchmarks/ligands_antechamber_am1bcc.sdf
eb5b4eb0170997d781e878c25a69f5f4ecdd90f5c70797e6d32f0d44024c203b  tyk2_openfe_benchmarks/protein.pdb
786d71b6db3aa372aa45c73003b0ca1d1250ebb589f021e19f67e7350d6ccffb  tyk2_rbfe/PROVENANCE.upstream.md
ae30d467f22ba89d33763d13ff99e398994ecdadcc14ca485384a2d6caf2c388  tyk2_rbfe/README.upstream.md
34b5c494172fef8668fb2112670115d379481856f0ddee692b78bd4286679ab4  tyk2_rbfe/expressions.json
c6d03009d20d851918dbbd56f0bd5be5104182b878e6db7b6969c59f6e99f0f3  tyk2_rbfe/manifest.upstream.json
03ed0c2f47e2ef6cad0f8fbd74623aeb8708624ae082700ef32ea907edeb15ee  tyk2_rbfe/positions.npz
2166f3177876c00e069b093a2f09fb6b103fa65d21785f6cf017ff8d9fb26f1f  tyk2_rbfe/preparation.json
5e1c2312d6c547883acb9e678d81e22c7e2b4082f5455a638edca7e62af84b64  tyk2_rbfe/system.xml.gz
303d48f3957749daf1af9c775609b770462a1c4aff2ca33c00051aa7a7cb9626  water_100k/solvated.pdb.gz
```

这些值在 2026-11-26 和来源逐一对过 / On 2026-11-26 these values were compared with the sources one by one:

- 十一个二进制文件（九个 `solvated.pdb.gz`、`system.xml.gz`、`positions.npz`）：和 `upstream/` 克隆里提交
  `fbfc4cb6` 的文件逐字节相同（`cmp`）。`system.xml.gz` 和 `positions.npz` 的值还等于上游清单
  `manifest.upstream.json` 里 `file_sha256` 记录的值。
  The eleven binary files (nine `solvated.pdb.gz`, `system.xml.gz`, `positions.npz`) are byte for byte the
  files of commit `fbfc4cb6` in the `upstream/` clone (`cmp`). The values of `system.xml.gz` and
  `positions.npz` also equal those recorded under `file_sha256` in upstream's manifest
  `manifest.upstream.json`.
- 取自 cuPotential 的七个文本文件：上面的值等于 git 里对应对象的 SHA-256
  （`git -C upstream show HEAD:<路径> | sha256sum`）；`expressions.json` 和 `preparation.json` 的值也等于清单
  里记录的值。
  The seven text files taken from cuPotential: the values above equal the SHA-256 of the corresponding git
  objects (`git -C upstream show HEAD:<path> | sha256sum`); the values of `expressions.json` and
  `preparation.json` also equal those recorded in the manifest.
- 取自 openfe-benchmarks 的四个文件：值等于上游清单 `provenance.source_files` 里为原始文件记录的 SHA-256
  （那里的 `LICENSE.txt` 就是这里的 `LICENSE.openfe-benchmarks`）。
  The four files taken from openfe-benchmarks: the values equal the SHA-256 that upstream's manifest records
  for the original files under `provenance.source_files` (its `LICENSE.txt` is `LICENSE.openfe-benchmarks`
  here).

再核对一次 / to check again: `bash in_env.sh python -m pytest tests/test_cupo_targets.py -q`（测试
`test_provenance_lists_the_sha256_of_every_vendored_file` 把上面的表和磁盘上的文件逐个比较 / the test of
that name compares the table above with the files on disk one by one）。

## 6. 没有改动什么 / What was not changed

- **内容。** 没有一个文件的内容被改过：没有重新溶剂化、重新平衡、重新参数化，没有增删或重排原子，没有改
  电荷、坐标或实验值，没有重新压缩（`.gz` 和 `.npz` 逐字节相同）。
  **Content.** The content of no file was changed: nothing was solvated, equilibrated or parameterised again,
  no atom was added, removed or reordered, no charge, coordinate or experimental value was edited, and nothing
  was recompressed (the `.gz` and `.npz` files are byte for byte the same).
- **变了的只有两样。** 一是位置和文档的名字（第 2 节的表）。二是行尾：取文件时 `upstream/` 是在 Windows 上
  以 `core.autocrlf=true` 检出的，所以取自 cuPotential 的七个文本文件（`LICENSE-apache.cuPotential.txt`、
  两个 `PROVENANCE.upstream.md`、`README.upstream.md`、`manifest.upstream.json`、`expressions.json`、
  `preparation.json`）在取进来的那个工作目录里是 CRLF 行尾。把 CRLF 换成 LF 之后，它们和 git 里的对象逐字节
  相同（第 5 节）；本项目的 `.gitattributes` 让 git 按 LF 保存和检出它们。取自 openfe-benchmarks 的四个文件
  本来就是 LF。`cupo_targets.py` 读文本文件时不区分这两种行尾。
  **Only two things differ.** One is the location and the names of the documents (the table of section 2). The
  other is line endings: when the files were taken, `upstream/` was a checkout on Windows with
  `core.autocrlf=true`, so the seven text files taken from cuPotential (`LICENSE-apache.cuPotential.txt`, the
  two `PROVENANCE.upstream.md`, `README.upstream.md`, `manifest.upstream.json`, `expressions.json`,
  `preparation.json`) had CRLF line endings in the working directory they were taken into. With CRLF folded to
  LF they are byte for byte the git objects (section 5), and this project's `.gitattributes` makes git store
  and check them out with LF. The four files taken from openfe-benchmarks had LF from the start.
  `cupo_targets.py` reads text files without regard to which of the two line endings they have.
- **代码在内存里做、但不写回文件的事。** `build_system` 给 `solvated.pdb.gz` 的拓扑套上 Amber14 + TIP3P
  （文件里只有拓扑和坐标，没有力场参数）；`load_tyk2_rbfe` 和 `tyk2_ligands` 只读不改。
  **What the code does in memory without writing anything back.** `build_system` parameterises the topology of
  a `solvated.pdb.gz` with Amber14 + TIP3P (the file holds topology and coordinates, no force-field
  parameters); `load_tyk2_rbfe` and `tyk2_ligands` read and change nothing.
- **没有取的。** 数据集的网络文件 `industry_benchmarks_network.json` 没有随项目分发。原子映射
  `cupo_targets.TYK2_EDGE_MAPPING` 抄自 `tyk2_rbfe/PROVENANCE.upstream.md`，测试用冻结体系里的电荷和成键
  关系逐个原子核对过它。
  **What was not taken.** The dataset's network file `industry_benchmarks_network.json` is not vendored. The
  atom map `cupo_targets.TYK2_EDGE_MAPPING` is copied from `tyk2_rbfe/PROVENANCE.upstream.md`, and the tests
  check it atom by atom against the charges and the bonding of the frozen system.
