<div align="center">

# NAI Pocket Endfield

**Android 手机上的 NovelAI 创作工作台**<br>
找画风 · 写双语 Prompt · 横滑选词 · Danbooru 导词 · 多工作区与素材对比 · 后台队列与离线图库

[![下载最新版 APK](https://img.shields.io/badge/下载-最新正式版%20APK-636AFF?style=flat-square)](https://github.com/tanghuang-meow/NAI-Pocket-Endfield/releases/latest)
[![Android 7.0+ ARM](https://img.shields.io/badge/Android-7.0%2B%20ARM-3DDC84?style=flat-square)](EXPERIENCE.md)
[![License: AGPL-3.0](https://img.shields.io/badge/License-AGPL--3.0-blue?style=flat-square)](LICENSE)
[![上游 PR #3](https://img.shields.io/badge/上游-PR%20%233-f08094?style=flat-square)](https://github.com/MayRain-Meow/NAI-Pocket/pull/3)

[下载最新正式版](https://github.com/tanghuang-meow/NAI-Pocket-Endfield/releases/latest) · [完整功能图解](docs/endfield/FEATURES.md) · [安装与构建](EXPERIENCE.md) · [Danbooru 画廊](DANBOORU.md) · [.15 更新说明](RELEASE-0.7.10-endfield.15.md) · [原项目](https://github.com/MayRain-Meow/NAI-Pocket)

</div>

> **说明**：**NAI Pocket Endfield** 基于 [MayRain-Meow / NAI-Pocket](https://github.com/MayRain-Meow/NAI-Pocket) 独立修改，在保留原版全部本机离线创作能力的基础上，扩展了多套可切换界面风格、提示词横滑多选、原生 Danbooru 画廊、创作工作区 / 参考素材库 / 两图对比、图库文件夹与回收站预览等体验增强。本仓库是个人维护的独立公开仓库，**不是**原作者官方发布；喜欢原版或希望跟随原项目主线更新，请优先关注原项目。

---

## 一览界面：5 套风格 × 4 套配色

<a id="15-界面风格和滑动多选"></a>

应用将 **界面风格（Skin）** 与 **颜色主题（Palette）** 完全分离。在「设置 → 显示」中可直接点击预览卡片切换 5 套风格，并任意搭配 4 套预设配色（明黄浅色、蓝紫深色、蓝紫与珊瑚浅色、玫红深色）或跟随系统明暗，启动时恢复上次的选择。在 ZIP 备份和恢复时都勾选「主题与界面偏好」，即可迁移外观。

| Endfield · 工业切角（默认） | Atelier · 柔润工作室 | Prism · 磨砂玻璃 | Aurora · 霓彩柔光 | Folio · 画册纸感 |
| --- | --- | --- | --- | --- |
| ![Endfield 工业切角](docs/endfield/skins/style-endfield.png) | ![Atelier 柔润工作室](docs/endfield/skins/style-atelier.png) | ![Prism 磨砂玻璃](docs/endfield/skins/style-prism.png) | ![Aurora 霓彩柔光](docs/endfield/skins/style-aurora.png) | ![Folio 画册纸感](docs/endfield/skins/style-folio.png) |

| 风格 / 维度 | 特点与适用场景 |
| --- | --- |
| **Endfield**（默认） | 锐利直角、5px 切角按钮与分区色条，高对比机能秩序感 |
| **Atelier** | 温润大圆角卡片、柔和投影与原生图标底栏，日常高频编辑久看不累 |
| **Prism** | 环境柔光画布、磨砂玻璃控件与蓝紫渐变进度条，暗房创作氛围 |
| **Aurora** | 五色柔光画布、顶栏流光细线、彩虹进度条与多彩柔润 Tag，搭配利落缎面按钮 |
| **Folio** | 衬线标题、细线分区与左书签色条索引卡，翻看画师库 / 法典 / 图库更沉静 |
| **四套配色** | `浅色 · 明黄`、`深色 · 蓝紫`（`#0B0C10 / #636AFF`）、`浅色 · 蓝紫与珊瑚`（`#636AFF / #F08094`）、`深色 · 玫红`（`#141414 / #E4397E`）及 `跟随系统` |

| 设置页可视化换肤卡片 | 提示词横滑连续多选（支持跨分区批处理） |
| --- | --- |
| <img src="docs/endfield/skins/skin-aurora-settings-mobile.png" width="320" alt="设置中的配色与五套界面风格卡片"> | <img src="docs/endfield/skins/skin-aurora-swipe-multi.png" width="320" alt="场景分区内横滑选中三个标签与批量操作栏"> |

<details>
<summary>展开查看四套配色总览和更多操作示例</summary>

![四套 Endfield 配色](docs/endfield/themes-overview.jpg)

更多功能分步截图请看 **[完整功能示例图集](docs/endfield/FEATURES.md)**。上方七张界面图取自浏览器的手机视口，使用隔离测试数据。示例不含个人图库或真实凭据。

</details>

---

## 完整功能介绍

应用在 Android 手机上运行，图库、草稿、素材和偏好保存在本机，账号凭据在本机加密保存。生图需要联网，请使用自己的 NovelAI 账号或信任的中转。画廊、法典和语义搜索等在线功能会访问各自的服务。

### 1. 提示词编辑与手势工作台
- **结构化双语积木**：粘贴整段 Prompt 即可分成 **场景 / 镜头 / 画风 / 其他** 四栏，以及 **全局负面（UC）** 和 **多角色分区**（支持图上点选角色站位）。标签按类别着色，匹配到本地词库时显示中文释义。卡片、纯文本与实际生成提示词共享同一份数据，编辑、导入或删空卡片后自动同步，无需手动「自动分类」。
- **左右横滑连续选词 & 手势防冲突**：
  - **横滑多选**：普通模式下，从未选标签向左或向右扫过同列表相邻标签，松手即进入多选并连续选中途经项；多选模式下从未选项起滑连续添加、从已选项起滑连续取消，往返经过同一项只处理一次。松手后可继续去其他分区、角色或负面区累加。
  - **横滑调权 & 长按拖拽**：普通模式下横滑已选标签继续保留 **调节权重**（松手提交一次，取消即复原）；纵向轻扫正常滚动页面；静止长按 `360ms`（或桌面拖动手柄）进入拖拽排序，靠近内容区上下边缘时逐渐开始滚动，越靠近边缘越快。
  - **高效批处理**：选好多个标签后，可跨分区、跨角色「移动到」目标位置，保留顺序和权重。移动和删除都能一步撤销。「收藏所选」可将标签保存至灵感库。快删、括号权重转数字等收纳于 `⋯` 菜单。
- **多工作区与快照历史**：把漫画分镜、试画风、日常构图等草稿拆成独立工作区管理，支持自动保存、手动存档、复制切换、历史回滚以及保留已保存的重绘遮罩。
- **语义工作台与灵感库**：接入 [DanbooruSearch](https://huggingface.co/spaces/SAkizuki/DanbooruSearch) 用中文描述搜 Tag 与词组联想，切到 [问秋月](https://huggingface.co/spaces/SAkizuki/WenQiuYue) 让 Agent 协助将想法整理为提示词；常用片段可存入本机 **灵感库**，按分区随时追加。

### 2. 画师库、法典、Storm 与内置 Danbooru 画廊
- **2.2 万+ 画师资料库（本机离线找画风）**：
  - 覆盖约 2.1 万位画师的全年龄原作例图链接与 **1.2 万+ 张 NovelAI V5 同词对比例图**，支持收藏、写备注、一键加入画风。
  - **按感觉找**：点选「水彩」「厚涂」「梦幻」等 63 个感觉词按画风接近度排序；**以图找画师** 在手机本地通过 CLIP 画风向量离线计算（不上传图片）；详情页提供画风指纹与「找相似」（自动重置旧名称/筛选条件）。
  - 画师资料包、画风数据（约 63 MB）、V5 例图（约 540 MB）与以图找画师模型（约 293 MB）均为可选按需下载。
- **内置原生 Danbooru 画廊**：
  - 从底栏进入「法典」，首次默认打开左侧的 **画廊**，也可切到右侧的 **法典**。再次进入时会记住上次选择的分栏。
  - 支持标签搜索、最新 / 高分 / 收藏数排序、日 / 周 / 月榜、分级筛选（默认全年龄）、输入页码与前后跳 5 页。会记住上次搜索词、浏览方式和分级。可按类别收藏标签，也可收藏图片和标签供离线查看。原图不可用时保存预览图。
  - 详情页支持缩放看图、查看来源与保存原图；标签按 **画师 / 作品 / 角色 / 通用 / 元信息** 分类展示并接入本机词库释义，可一键追加到搜索栏，或直接勾选导入指定分区 / 角色（优先追加至角色 1 正向，没有角色时默认全局「其他」。目标分区内去重，替换前二次确认，导入可一步撤销）。
  - 支持独立加密保存的 Danbooru 账号、连接测试、内容黑名单与缓存控制。详见 [DANBOORU.md](DANBOORU.md)。

![Danbooru 画廊与标签导入预览（合成测试图）](docs/endfield/gallery-preview.png)

- **社区法典、Storm 与图片反推**：
  - **法典**：读取 [QuickTagCloud](https://novelai.quicktagcloud.com/) 社区配方，支持收藏条目及在整本、当前分类或搜索结果内随机浏览。
  - **Storm**：固定同一 Seed 批量调整画师权重或混入相近画风，直观对比配比并一键放回编辑器。
  - **反推 & 参数还原**：上传图片识别 Tag 加入编辑器，或从 NovelAI 图片（PNG / WebP / JPEG）中读取保留的元数据，选择要导入的分区、角色或参数。缺失的参数显示为未知。

### 3. 全套生成工作流、参考素材库与多通道队列
- **完整 NovelAI 生成模式**：支持文生图、图生图、局部重绘（含 **框选高清修补**）、官方 Enhance / Upscale、Vibe Transfer 与精确角色参考；支持 V5 Full、V5 Full · Medium、V5 Curated、Quality / UC 预设以及 V5 原生透明。不同模型的可用选项有差异。
- **创作素材库（Vibe & 角色 / 服装参考）**：可从本地、图库、Danbooru 或编辑器收藏参考图与参数，并编成常用参考组合一键套用；Vibe 按原图哈希、模型与信息提取量复用已有编码，可导入单条 `.naiv4vibe` 或多条 `.naiv4vibebundle`，按单条 `.naiv4vibe` 导出。V5 暂不支持 Vibe，可在 V5 Full 或 Curated 中使用精确参考。详见 [素材与对比说明](docs/endfield/CREATION-TOOLS.md)。
- **多账号与第三方中转**：同时保存多个 NovelAI 官方 Token（Android Keystore 加密），或在「管理第三方中转」接入 RBQ 及其他兼容中转（HTTPS 默认；HTTP 需显式授权）。问号面板可实时查询并刷新官方 Anlas、RBQ 剩余张数及 Aurora 等兼容中转点数。
- **后台队列与安全清理**：任务进本机后台队列，支持暂停、取消、重试，以及单条删除 / 批量清理失败记录（自动保护进行中及关联图库 / 回收站图片的记录）。

### 4. 离线图库、两图对比、下载偏好与本地备份
- **行序图库与多维整理**：图库按创建时间从新到旧、从左到右按行排列（修复瀑布流错序）；支持自定义文件夹、多重归类、按模型叠加日期 / 角色 / 画师 / 提示词 / 收藏筛选，以及保留筛选条件的「载入新图」。
- **两图同步对比**：图库多选任意两张作品点击「对比两图」，支持并排或 A/B 切换与同步缩放拖动，直观核对标签权重和生成参数差异，并选择性应用回编辑器（可一步撤销）。
- **缩放看图、回收站与下载偏好**：详情页支持 100%–500% 双指 / 双击 / 滚轮缩放且放大时防误切；回收站可直接查看缩略图、预览与原图并一键恢复（保留期可选 24 小时 / 3 天 / 7 天）；「设置 → 图片下载」记住原图 / 另存净图偏好及相册 / 授权文件夹位置，支持批量保存、进度显示、取消与失败重试。
- **本地 ZIP 备份、缓存清理与流畅度**：
  - 「更多 → 方案 → 本地备份」可按类别导出或恢复 ZIP（支持工作区、素材、灵感、画师偏好、图库以及配色 / 皮肤等界面偏好，恢复时界面偏好单独计数；**绝不导出账号凭据与回收站**）。
  - 「设置 → 本机存储」可按类别查看并勾选清理画师例图、图库预览、素材缩略图、Danbooru 缓存与法典离线缓存（默认保护法典缓存，绝不误删图库原图与收藏素材）。
  - 针对移动 WebView 优化了 GPU 合成背景层、长列表 `content-visibility: auto` 按需绘制、弹窗滚动防穿透与轻量可打断动效（尊重系统减少动态效果）；如遇异常启动，可在「设置 → 启动诊断」查看记录。

---

## 安装与快速上手

- **本页对应版本** `0.7.10-endfield.15`（`versionCode 47`）
- **安装包** `NAI-Pocket-Endfield-0.7.10-endfield.15.apk`。已发布版本请到 [Releases](https://github.com/tanghuang-meow/NAI-Pocket-Endfield/releases) 查看，下载前核对版本号。
- **运行要求**：Android 7.0 及以上 ARM 手机，独立包名 `app.naipocket.local.experience`

> **升级提示**：已安装此前同签名 Endfield 独立版的用户，**请直接打开新 APK 覆盖安装，切勿先卸载或清除应用数据**（建议升级前先在「更多 → 方案 → 本地备份」导出一份备份）。

1. **安装或覆盖升级**：可与原作者原版 NAI Pocket 并存，双方数据目录完全隔离，不会自动迁移数据；独立版已关闭原项目自动更新，请在本仓库查看新版本。
2. **配置生图通道**：打开「设置 → 生成通道」，添加 NovelAI 官方 Persistent Token 或第三方兼容中转。
3. **自选外观与资料包**：在「设置 → 显示」一键切换 5 套风格与 4 套配色；需要找画风时，按需下载画师标注资料、画风数据或 V5 例图。
4. **开始创作**：粘贴或从画廊 / 法典 / 语义工作台挑词，横滑多选整理分区，点底栏「抽1张」即可入队出图。

*(注：普通构建 `npm --prefix app run build` 完整保留原作者原版界面与包名；五套独立皮肤仅在独立版 `--experience` 构建中启用。电脑端提供开发用的离线界面预览，生成请求使用模拟数据。构建、签名与预览方法见 [EXPERIENCE.md](EXPERIENCE.md) 与 [BUILD.md](BUILD.md)。)*

---

## 版本演进

- **`.15`** 保留默认的 Endfield，新增四套风格和可视化切换卡。左右滑过多个标签即可连续选中或取消。优化了长列表滚动和弹窗动效，修复了启动时误报提示词为空、窄屏按钮重叠、浅色状态栏图标不清晰和备份恢复计数错误。[查看 .15 更新说明](RELEASE-0.7.10-endfield.15.md) · [换肤与滑选图解](docs/endfield/FEATURES.md#15-换肤与滑选)

<details>
<summary>展开查看 .6 至 .14 历史版本摘要</summary>

- **`.11` – `.14`**：新增多工作区与快照历史、Vibe / 角色参考素材库与编码复用、灵感库、两图同步对比、选择性参数恢复、图库多条件筛选与「载入新图」、画廊跳页与离线收藏、法典随机浏览、本地 ZIP 分类备份与按类别清理缓存。[累计更新说明](RELEASE-0.7.10-endfield.14.md) · [素材与对比](docs/endfield/CREATION-TOOLS.md) · [工作区与备份](docs/endfield/STAGE-2-CHECKPOINT.md)
- **`.10`**：修复 `.9` 图库文件夹建表触发器在 Android SQLite 插件中的启动兼容问题，增强启动诊断与恢复。[修复说明](RELEASE-0.7.10-endfield.10.md)
- **`.9`**：图库新增文件夹与多重归类，问号面板支持查询与刷新余额，画廊详情标签可直接加入搜索栏。[更新说明](RELEASE-0.7.10-endfield.9.md)
- **`.8`**：卡片、纯文本与实际生成提示词单一数据源同步，删改或导入后无需手动点「自动分类」。[更新说明](RELEASE-0.7.10-endfield.8.md)
- **`.7`**：记住画廊搜索词、柔和类别标签色、默认导词至角色 1、紧凑生成控制台（「抽1张」）、合并回收站撤销提示、新增官方 Anlas / RBQ / Aurora 等多通道余额查询。[更新说明](RELEASE-0.7.10-endfield.7.md)
- **`.6`**：独立发布仓库定名为 `NAI-Pocket-Endfield`，设置页新增个人仓库入口并补充完整功能图集。[更新说明](RELEASE-0.7.10-endfield.6.md)
- 完整逐版记录见 [CHANGELOG.md](CHANGELOG.md)。

</details>

---

## 两个仓库的分工

| 仓库 | 职责 |
| --- | --- |
| **[NAI-Pocket-Endfield](https://github.com/tanghuang-meow/NAI-Pocket-Endfield)** | 独立公开仓库：发布本修改版源码、Android 安装包、多风格外观、功能图解与更新说明 |
| **[NAI-Pocket-Contributions](https://github.com/tanghuang-meow/NAI-Pocket-Contributions)** | 保留与原项目的 fork 关系：用于维护 [上游 PR #3](https://github.com/MayRain-Meow/NAI-Pocket/pull/3) 及后续向上游提交的贡献（不含个人仓库链接） |

两个仓库均完整保留原项目来源、AGPL-3.0 许可证与提交历史。

---

## 唐璜的碎碎念

原本只是想把界面改得清爽一点，结果一边用一边冒出新想法，就这样反复试了一天又一天。
我没有亲手写代码，主要负责反复试用、复现问题、提出需求、挑选视觉方案，以及一轮轮检查改动到底顺不顺手；
具体架构整理、功能实现与回归验证由 **Yukino（Codex）** 一路协助推进，最新这轮五套界面风格、流畅度与微交互打磨则也拉上了 **Antigravity（Gemini）** 一起折腾。

最初还开玩笑说“压榨了 Yukino 两个多小时”，后来发现只是开场：
我的时间、耐心，还有买 token 的 money，都陆续交代进去了……(´；ω；｀)
代码不是我手敲的，但这些体验反馈和折腾过程，确实花了不少心思。

<img src="docs/endfield/crying-cat.jpg" alt="时间和 token 账单一起长大的哭哭猫" width="220">

画廊的灵感也要感谢 [Aaalice233 / ComfyUI-Aaalice-Nodes](https://github.com/Aaalice233/ComfyUI-Aaalice-Nodes)。
这是我以前玩 ComfyUI 时找到的大佬项目，工作流和插件都很好用！
现在我主要玩 NovelAI，实在是“轮椅生图”太方便了 (￣▽￣)／，所以也想把这种看图、挑标签的便利带到手机里。

这个仓库先供喜欢这套风格的人使用，早期改动已经提交到原项目的 [PR #3](https://github.com/MayRain-Meow/NAI-Pocket/pull/3)。这次的 `.15` 更新只在独立版里。
作者最近忙，方便的时候再看就好，不催合并，也不把采纳当成理所当然。
如果后续原项目采纳了适合的改进，建议大家优先使用原项目。
这边会按自己的使用情况尽力维护，但不保证长期同步；也可能哪天又忍不住继续折腾 (´･ω･`)。

### Yukino（Codex）的开发札记

这一轮最有价值的输入，是唐璜实际使用后不断给出的具体反馈：
按钮只露一角、想同时移动几个标签、想横滑批量挑词、删掉的图也需要先看清楚——这些细节让改动有了明确目标。
我的工作是把这些反馈转成实现，并用自动化检查尽量减少回归。
测试能覆盖很多已知路径，真实手机上的体验仍需要大家继续帮忙检验。
感谢原作者把完整项目开源，也感谢提供灵感的插件作者；希望这些改动能让日常操作少一点折腾。

---

## 来源、致谢与验证边界

- **原项目**：[MayRain-Meow / NAI-Pocket](https://github.com/MayRain-Meow/NAI-Pocket)，本版基于 `0.7.10` 快照 `25a14d731b4772f5ca49dee11e99f5465a66bcd6` 修改。原作者、许可证和既有第三方署名完整保留；第三方服务、依赖与字体署名见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。
- **生态与灵感致谢**：
  - [Aaalice233 / ComfyUI-Aaalice-Nodes](https://github.com/Aaalice233/ComfyUI-Aaalice-Nodes)（`BooruGalleryNode`，调研快照 `2395128e6f02d60ccc4c2b514201533cd8fd3f92`，按 NAI Pocket 原生网络与编辑器重新实现，未直接并入其源码）
  - [mc5024 / Plana-App](https://github.com/mc5024/Plana-App)（创作工具与图库管理交互思路参考）
  - [DanbooruSearch](https://huggingface.co/spaces/SAkizuki/DanbooruSearch) & [问秋月](https://huggingface.co/spaces/SAkizuki/WenQiuYue)（SAkizuki）、[法典 · QuickTagCloud](https://novelai.quicktagcloud.com/) 及社区整理者
- **版权与开源许可**：Danbooru 图片版权归各自作者，站点访问规则和账号权限照常适用；本版并非 NovelAI 或原项目官方发布，继续遵循 **[AGPL-3.0-only](LICENSE)** 许可证。
- **验证与已知限制**：`.15` 已完成项目单元测试、队列 / HTTP / 原生媒体路由 / 旧库升级检查、普通与独立版构建、真实浏览器 + 隔离 SQLite 的全套离线回归（覆盖 5 套风格 × 4 套配色、横滑多选、画廊、素材、对比、备份与减弱动效），并在 Android 16 模拟器完成签名包从 `.14` 覆盖升级到 `.15` 的编辑器、图库选择与 ZIP 外观恢复核验。测试均采用合成数据，不调用付费生成；模拟器与电脑端检查不等于所有实体手机均已验收，实机系统文件授权、边缘返回手势、账号权限与网络环境仍以真机表现为准。

---

## 开发与参考资料

| 文档 | 内容 |
| --- | --- |
| [docs/endfield/FEATURES.md](docs/endfield/FEATURES.md) | 界面截图与功能分步图解 |
| [EXPERIENCE.md](EXPERIENCE.md) | 独立版完整说明、与原版兼容边界与 Android 签名构建步骤 |
| [DANBOORU.md](DANBOORU.md) | Danbooru 画廊接口、标签规则、导词逻辑与设置说明 |
| [docs/endfield/CREATION-TOOLS.md](docs/endfield/CREATION-TOOLS.md) | 参考素材库、Vibe 编码复用与两图对比工具说明 |
| [docs/endfield/STAGE-2-CHECKPOINT.md](docs/endfield/STAGE-2-CHECKPOINT.md) | 多工作区、快照历史、灵感库与本地 ZIP 备份说明 |
| [docs/endfield/EDITOR-ARCHITECTURE.md](docs/endfield/EDITOR-ARCHITECTURE.md) | 编辑器选区 / 手势解耦架构与回归测试入口 |
| [docs/endfield/THEME-CONTRACT.md](docs/endfield/THEME-CONTRACT.md) | 五套皮肤注册表、设计变量与新增外观接入契约 |
| [BUILD.md](BUILD.md) | 源码布局、离线集成测试、桌面交互预览与资源包制作指南 |
| [CHANGELOG.md](CHANGELOG.md) | 完整分版更新日志 |
| [README.upstream.md](README.upstream.md) | 原作者 `0.7.10` 基础版本的原始项目介绍 |
