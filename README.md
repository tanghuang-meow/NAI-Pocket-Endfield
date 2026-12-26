<div align="center">

# NAI Pocket Endfield

**装在 Android 手机里的 NovelAI 创作工作台**

找画风 · 写双语 Prompt · 横滑选词 · Danbooru 导词 · 多工作区 · 素材对比 · 后台队列 · 离线图库

[![下载最新版 APK](https://img.shields.io/badge/下载-最新正式版%20APK-636AFF?style=flat-square)](https://github.com/tanghuang-meow/NAI-Pocket-Endfield/releases/latest)
[![Android 7.0+ ARM](https://img.shields.io/badge/Android-7.0%2B%20ARM-3DDC84?style=flat-square)](EXPERIENCE.md)
[![License: AGPL-3.0](https://img.shields.io/badge/License-AGPL--3.0-blue?style=flat-square)](LICENSE)
[![上游 PR #3](https://img.shields.io/badge/上游-PR%20%233-f08094?style=flat-square)](https://github.com/MayRain-Meow/NAI-Pocket/pull/3)

[**下载最新版**](https://github.com/tanghuang-meow/NAI-Pocket-Endfield/releases/latest) · [功能图解](docs/endfield/FEATURES.md) · [安装与构建](EXPERIENCE.md) · [Danbooru 画廊](DANBOORU.md) · [.15 更新说明](RELEASE-0.7.10-endfield.15.md) · [原项目](https://github.com/MayRain-Meow/NAI-Pocket)

</div>

> [!NOTE]
> **NAI Pocket Endfield** 是基于 [MayRain-Meow / NAI-Pocket](https://github.com/MayRain-Meow/NAI-Pocket) 的个人修改版。它完整保留原版的本机离线创作能力，并在此基础上增加了：多套可切换的界面风格、提示词横滑多选、原生 Danbooru 画廊、创作工作区 / 参考素材库 / 两图对比，以及图库文件夹、回收站预览等体验改进。
>
> 本仓库由个人独立维护，**并非原作者的官方发布**。如果你更喜欢原版，或希望跟随原项目主线更新，请优先关注原项目。

## 目录

- [界面一览](#15-界面风格和滑动多选)
- [功能介绍](#功能介绍)
- [安装与快速上手](#安装与快速上手)
- [版本演进](#版本演进)
- [仓库分工](#仓库分工)
- [唐璜的碎碎念](#唐璜的碎碎念)
- [来源、致谢与验证范围](#来源致谢与验证范围)
- [开发文档](#开发文档)

---

<a id="15-界面风格和滑动多选"></a>

## 界面一览：5 套风格 × 4 套配色

**界面风格（Skin）** 与 **颜色主题（Palette）** 相互独立，可以自由组合：

- 在「设置 → 显示」中点击预览卡片，即可切换 5 套风格；
- 配色可选 4 套预设，或跟随系统明暗；
- 应用启动时自动恢复上次的选择；
- ZIP 备份与恢复时勾选「主题与界面偏好」，即可在设备间迁移外观。

| Endfield · 工业切角（默认） | Atelier · 柔润工作室 | Prism · 磨砂玻璃 | Aurora · 霓彩柔光 | Folio · 画册纸感 |
| :---: | :---: | :---: | :---: | :---: |
| ![Endfield 工业切角](docs/endfield/skins/style-endfield.png) | ![Atelier 柔润工作室](docs/endfield/skins/style-atelier.png) | ![Prism 磨砂玻璃](docs/endfield/skins/style-prism.png) | ![Aurora 霓彩柔光](docs/endfield/skins/style-aurora.png) | ![Folio 画册纸感](docs/endfield/skins/style-folio.png) |

| 风格 | 视觉特点 | 适合场景 |
| --- | --- | --- |
| **Endfield**（默认） | 锐利直角、5px 切角按钮、分区色条 | 喜欢高对比、机能秩序感 |
| **Atelier** | 大圆角卡片、柔和投影、原生图标底栏 | 日常高频编辑，久看不累 |
| **Prism** | 环境柔光画布、磨砂玻璃控件、蓝紫渐变进度条 | 暗房式创作氛围 |
| **Aurora** | 五色柔光画布、顶栏流光细线、彩虹进度条、多彩 Tag、缎面按钮 | 想要明快、活泼的界面 |
| **Folio** | 衬线标题、细线分区、左侧书签色条索引卡 | 安静地翻看画师库 / 法典 / 图库 |

**四套配色：**

| 配色 | 主色 |
| --- | --- |
| 浅色 · 明黄 | `#F4F4F2` / `#FFFA00` |
| 深色 · 蓝紫 | `#0B0C10` / `#636AFF` |
| 浅色 · 蓝紫与珊瑚 | `#636AFF` / `#F08094` |
| 深色 · 玫红 | `#141414` / `#E4397E` |
| 跟随系统 | 随系统明暗自动切换 |

| 设置页：可视化换肤卡片 | 编辑器：横滑连续多选（可跨分区批处理） |
| :---: | :---: |
| <img src="docs/endfield/skins/skin-aurora-settings-mobile.png" width="320" alt="设置中的配色与五套界面风格卡片"> | <img src="docs/endfield/skins/skin-aurora-swipe-multi.png" width="320" alt="场景分区内横滑选中三个标签与批量操作栏"> |

<details>
<summary>展开查看四套配色总览</summary>

![四套 Endfield 配色](docs/endfield/themes-overview.jpg)

</details>

> 以上截图均在浏览器手机视口中使用隔离测试数据拍摄，不含个人图库或真实凭据。更多分步截图见 **[完整功能图集](docs/endfield/FEATURES.md)**。

---

## 功能介绍

> [!IMPORTANT]
> 图库、草稿、素材和偏好设置均保存在本机，账号凭据在本机加密存储。
> 生图需要联网，请使用自己的 NovelAI 账号或可信的中转服务；画廊、法典、语义搜索等在线功能会访问各自对应的服务。

### 1. 提示词编辑与手势操作

**结构化双语积木**

- 粘贴整段 Prompt，自动拆分为 **场景 / 镜头 / 画风 / 其他** 四栏，以及 **全局负面（UC）** 和 **多角色分区**（可在图上点选角色站位）。
- 标签按类别着色；命中本地词库时显示中文释义。
- 卡片视图、纯文本与实际生成用的提示词共用同一份数据，编辑、导入或删空后自动同步，无需再手动点「自动分类」。

**横滑选词与手势分流**

| 手势 | 效果 |
| --- | --- |
| 从未选标签左右横扫 | 进入多选，连续选中途经的相邻标签 |
| 多选模式下从未选 / 已选项起滑 | 连续添加 / 连续取消，往返经过同一项只处理一次 |
| 普通模式下横滑已选标签 | 调节权重（松手提交，取消即复原） |
| 纵向轻扫 | 正常滚动页面 |
| 静止长按 `360ms`（或拖动桌面手柄） | 拖拽排序；靠近上下边缘时自动滚动，越近越快 |

松手后还可以继续到其他分区、角色或负面区累加选择。

**批量处理**

- 选中的标签可跨分区、跨角色「移动到」目标位置，顺序与权重保持不变；移动和删除均可一步撤销。
- 「收藏所选」可把标签存入灵感库。
- 快速删除、括号权重转数字等操作收在 `⋯` 菜单中。

**多工作区与快照历史**

把漫画分镜、试画风、日常构图等草稿拆分为独立工作区，支持自动保存、手动存档、复制、切换、历史回滚，并保留已保存的重绘遮罩。

**语义工作台与灵感库**

- 通过 [DanbooruSearch](https://huggingface.co/spaces/SAkizuki/DanbooruSearch) 用中文描述搜索 Tag、联想词组；
- 切换到 [问秋月](https://huggingface.co/spaces/SAkizuki/WenQiuYue)，让 Agent 帮你把想法整理成提示词；
- 常用片段可存入本机 **灵感库**，随时按分区追加。

### 2. 画师库、法典、Storm 与 Danbooru 画廊

**2.2 万+ 画师资料库（本机离线找画风）**

- 收录约 2.1 万位画师的全年龄原作例图链接，以及 **1.2 万+ 张 NovelAI V5 同词对比图**；支持收藏、备注、一键加入画风。
- **按感觉找**：点选「水彩」「厚涂」「梦幻」等 63 个感觉词，按画风接近度排序。
- **以图找画师**：在手机本地用 CLIP 画风向量离线计算，图片不会上传。
- 详情页提供画风指纹和「找相似」（会自动重置旧的名称与筛选条件）。
- 以下资源均为可选，按需下载：

  | 资源 | 大小 |
  | --- | --- |
  | 画师资料包 | 内置轻量名录，例图按包下载 |
  | 画风数据 | 约 63 MB |
  | V5 例图 | 约 540 MB |
  | 以图找画师模型 | 约 293 MB |

**内置原生 Danbooru 画廊**

- **入口**：底栏「法典」页，首次进入默认打开左侧的「画廊」，可切换到右侧的「法典」；之后会记住上次所在的分栏。
- **浏览**：标签搜索；按最新 / 高分 / 收藏数排序；日 / 周 / 月榜；分级筛选（默认全年龄）；输入页码或前后跳 5 页。会记住上次的搜索词、浏览方式和分级。
- **收藏**：可按类别收藏标签，也可收藏图片与标签供离线查看；原图不可用时改存预览图。
- **详情**：缩放看图、查看来源、保存原图；标签按 **画师 / 作品 / 角色 / 通用 / 元信息** 分类，并显示本机词库释义。
- **导词**：标签可一键追加到搜索栏，或勾选后导入指定分区 / 角色——默认追加到角色 1 正向，没有角色时进入全局「其他」；目标分区内自动去重，替换前二次确认，导入可一步撤销。
- **账号与过滤**：Danbooru 账号独立加密保存，支持连接测试、内容黑名单与缓存控制。详见 [DANBOORU.md](DANBOORU.md)。

![Danbooru 画廊与标签导入预览（合成测试图）](docs/endfield/gallery-preview.png)

**社区法典、Storm 与图片反推**

- **法典**：读取 [QuickTagCloud](https://novelai.quicktagcloud.com/) 社区配方，支持收藏，并可在整本、当前分类或搜索结果中随机浏览。
- **Storm**：固定 Seed，批量调整画师权重或混入相近画风，直观对比不同配比，满意后一键放回编辑器。
- **反推与参数还原**：上传图片识别 Tag 并加入编辑器；或从 NovelAI 生成的 PNG / WebP / JPEG 中读取元数据，自选要导入的分区、角色或参数，缺失项标记为「未知」。

### 3. 生成工作流、参考素材库与多通道队列

**完整的 NovelAI 生成模式**

- 文生图、图生图、局部重绘（含 **框选高清修补**）、官方 Enhance / Upscale、Vibe Transfer、精确角色参考；
- 支持 V5 Full、V5 Full · Medium、V5 Curated、Quality / UC 预设，以及 V5 原生透明；
- 不同模型可用的选项有所不同。

**创作素材库（Vibe 与角色 / 服装参考）**

- 可从本地、图库、Danbooru 或编辑器收藏参考图及参数，并组合成常用参考组一键套用。
- Vibe 编码按原图哈希、模型和信息提取量自动复用。
- 支持导入单条 `.naiv4vibe` 或多条 `.naiv4vibebundle`，导出为单条 `.naiv4vibe`。
- V5 暂不支持 Vibe，可在 V5 Full 或 Curated 中改用精确参考。详见 [素材与对比说明](docs/endfield/CREATION-TOOLS.md)。

**多账号与第三方中转**

- 可同时保存多个 NovelAI 官方 Token（Android Keystore 加密）。
- 在「管理第三方中转」中接入 RBQ 等兼容中转；默认要求 HTTPS，使用 HTTP 需手动授权。
- 问号面板可实时查询、刷新官方 Anlas、RBQ 剩余张数及 Aurora 等中转点数。

**后台队列与安全清理**

任务进入本机后台队列，支持暂停、取消、重试；失败记录可单条删除或批量清理，进行中的任务以及关联图库 / 回收站图片的记录会被自动保护。

### 4. 离线图库、两图对比、下载与备份

**图库整理**

- 按创建时间从新到旧、从左到右逐行排列（修复了瀑布流错序问题）。
- 支持自定义文件夹与多重归类；可按模型叠加日期 / 角色 / 画师 / 提示词 / 收藏等条件筛选。
- 「载入新图」时保留当前筛选条件。

**两图同步对比**

在图库中多选两张作品，点击「对比两图」：支持并排或 A/B 切换、同步缩放与拖动，方便核对标签权重和参数差异，并可选择性地应用回编辑器（可一步撤销）。

**看图、回收站与下载**

- **看图**：100%–500% 缩放，支持双指、双击和滚轮；放大时防止误切换图片。
- **回收站**：直接查看缩略图、预览与原图，一键恢复；保留期可选 24 小时 / 3 天 / 7 天。
- **下载**：「设置 → 图片下载」会记住原图 / 净图偏好，以及保存到相册或授权文件夹的位置；支持批量保存、进度显示、取消与失败重试。

**备份、存储清理与流畅度**

- **本地 ZIP 备份**（「更多 → 方案 → 本地备份」）：可按类别导出 / 恢复工作区、素材、灵感、画师偏好、图库及配色 / 皮肤等界面偏好；恢复时界面偏好单独计数。**账号凭据与回收站永远不会被导出。**
- **本机存储**（「设置 → 本机存储」）：按类别查看并清理画师例图、图库预览、素材缩略图、Danbooru 缓存与法典离线缓存。法典缓存默认受保护，图库原图与收藏素材不会被误删。
- **性能优化**：针对移动端 WebView 做了 GPU 合成背景层、长列表 `content-visibility: auto` 按需绘制、弹窗滚动防穿透，以及轻量、可打断的动效（遵循系统「减少动态效果」设置）。
- **启动诊断**：如遇启动异常，可在「设置 → 启动诊断」中查看记录。

---

## 安装与快速上手

| 项目 | 说明 |
| --- | --- |
| 本页对应版本 | `0.7.10-endfield.15`（`versionCode 47`） |
| 安装包 | `NAI-Pocket-Endfield-0.7.10-endfield.15.apk`，请到 [Releases](https://github.com/tanghuang-meow/NAI-Pocket-Endfield/releases) 下载并核对版本号 |
| 运行要求 | Android 7.0 及以上的 ARM 手机 |
| 包名 | `app.naipocket.local.experience`（独立包名） |

> [!WARNING]
> **升级时请直接打开新 APK 覆盖安装，不要先卸载，也不要清除应用数据。**
> 适用于已安装过同签名 Endfield 独立版的用户。建议升级前先在「更多 → 方案 → 本地备份」导出一份备份。

1. **安装或覆盖升级**
   可与原版 NAI Pocket 同时安装，两者数据目录完全隔离，不会自动迁移数据。独立版已关闭原项目的自动更新，新版本请在本仓库查看。
2. **配置生图通道**
   打开「设置 → 生成通道」，添加 NovelAI 官方 Persistent Token 或第三方兼容中转。
3. **选择外观、下载资料包**
   在「设置 → 显示」切换风格与配色；需要找画风时，再按需下载画师资料、画风数据或 V5 例图。
4. **开始创作**
   粘贴 Prompt，或从画廊 / 法典 / 语义工作台挑词，横滑多选整理分区，点底栏「抽1张」即可入队出图。

> [!TIP]
> 普通构建 `npm --prefix app run build` 会完整保留原版界面与包名；五套皮肤仅在独立版 `--experience` 构建中启用。电脑端提供开发用的离线界面预览，生成请求使用模拟数据。构建、签名与预览方法见 [EXPERIENCE.md](EXPERIENCE.md) 和 [BUILD.md](BUILD.md)。

---

## 版本演进

**`.15`（当前版本）**

- 保留默认的 Endfield 风格，新增四套风格与可视化切换卡片；
- 左右滑过多个标签即可连续选中或取消；
- 优化长列表滚动与弹窗动效；
- 修复：启动时误报「提示词为空」、窄屏按钮重叠、浅色状态栏图标看不清，以及备份恢复单独统计界面偏好。

[查看 .15 更新说明](RELEASE-0.7.10-endfield.15.md) · [换肤与滑选图解](docs/endfield/FEATURES.md#15-换肤与滑选)

<details>
<summary>展开查看 .6 – .14 历史版本摘要</summary>

| 版本 | 主要变化 | 说明 |
| --- | --- | --- |
| `.11` – `.14` | 多工作区与快照历史、Vibe / 角色参考素材库与编码复用、灵感库、两图同步对比、选择性参数恢复、图库多条件筛选与「载入新图」、画廊跳页与离线收藏、法典随机浏览、本地 ZIP 分类备份、按类别清理缓存 | [累计更新](RELEASE-0.7.10-endfield.14.md) · [素材与对比](docs/endfield/CREATION-TOOLS.md) · [工作区与备份](docs/endfield/STAGE-2-CHECKPOINT.md) |
| `.10` | 修复 `.9` 图库文件夹建表触发器在 Android SQLite 插件中的启动兼容问题，增强启动诊断与恢复 | [修复说明](RELEASE-0.7.10-endfield.10.md) |
| `.9` | 图库文件夹与多重归类；问号面板查询、刷新余额；画廊详情标签可直接加入搜索栏 | [更新说明](RELEASE-0.7.10-endfield.9.md) |
| `.8` | 卡片、纯文本与实际提示词统一数据源，删改或导入后无需手动「自动分类」 | [更新说明](RELEASE-0.7.10-endfield.8.md) |
| `.7` | 记住画廊搜索词、柔和类别标签色、默认导词至角色 1、紧凑生成控制台（「抽1张」）、合并回收站撤销提示、官方 Anlas / RBQ / Aurora 多通道余额查询 | [更新说明](RELEASE-0.7.10-endfield.7.md) |
| `.6` | 独立仓库定名为 `NAI-Pocket-Endfield`，设置页新增个人仓库入口，补充完整功能图集 | [更新说明](RELEASE-0.7.10-endfield.6.md) |

完整逐版记录见 [CHANGELOG.md](CHANGELOG.md)。

</details>

---

## 仓库分工

| 仓库 | 用途 |
| --- | --- |
| **[NAI-Pocket-Endfield](https://github.com/tanghuang-meow/NAI-Pocket-Endfield)** | 独立公开仓库：发布本修改版的源码、Android 安装包、多风格外观、功能图解与更新说明 |
| **[NAI-Pocket-Contributions](https://github.com/tanghuang-meow/NAI-Pocket-Contributions)** | 保留与原项目的 fork 关系，用于维护 [上游 PR #3](https://github.com/MayRain-Meow/NAI-Pocket/pull/3) 及后续向上游提交的贡献（不含个人仓库链接） |

两个仓库都完整保留了原项目来源、AGPL-3.0 许可证与提交历史。

---

## 唐璜的碎碎念

原本只是想把界面改得清爽一点，结果一边用一边冒出新想法，就这样一天又一天地试了下去。

我没有亲手写代码，主要负责反复试用、复现问题、提需求、挑视觉方案，再一轮轮检查改动到底顺不顺手。架构整理、功能实现与回归验证由 **Yukino（Codex）** 一路协助推进；最新这一轮的五套界面风格、流畅度与微交互打磨，又拉上了 **Antigravity（Gemini）** 一起折腾。

最初还开玩笑说“压榨了 Yukino 两个多小时”，后来才发现那只是开场——我的时间、耐心，还有买 token 的 money，都陆续交代进去了……(´；ω；｀)
代码不是我手敲的，但这些体验反馈和折腾过程，确实花了不少心思。

<img src="docs/endfield/crying-cat.jpg" alt="时间和 token 账单一起长大的哭哭猫" width="220">

画廊的灵感要感谢 [Aaalice233 / ComfyUI-Aaalice-Nodes](https://github.com/Aaalice233/ComfyUI-Aaalice-Nodes)。这是我以前玩 ComfyUI 时发现的大佬项目，工作流和插件都很好用！现在我主要玩 NovelAI——“轮椅生图”实在太方便了 (￣▽￣)／——所以也想把这种看图、挑标签的便利带到手机上。

这个仓库先给喜欢这套风格的朋友使用。早期改动已提交到原项目的 [PR #3](https://github.com/MayRain-Meow/NAI-Pocket/pull/3)，而这次的 `.15` 更新只在独立版中提供。原作者最近比较忙，方便时再看就好：不催合并，也不把采纳当作理所当然。如果原项目之后采纳了合适的改进，建议大家优先使用原项目。

这边会根据自己的使用情况尽力维护，但不保证长期同步；也说不定哪天又忍不住继续折腾 (´･ω･`)。

### Yukino（Codex）的开发札记

这一轮最有价值的输入，是唐璜在实际使用中不断给出的具体反馈：按钮只露出一角、想同时移动几个标签、想横滑批量挑词、删掉的图也想先看清楚……正是这些细节让每一次改动都有了明确的目标。

我的工作是把这些反馈转化为实现，并通过自动化检查尽量减少回归。测试能覆盖许多已知路径，但真实手机上的体验仍需要大家帮忙继续检验。

感谢原作者把完整项目开源，也感谢提供灵感的插件作者。希望这些改动能让日常操作少一点折腾。

---

## 来源、致谢与验证范围

**原项目**

[MayRain-Meow / NAI-Pocket](https://github.com/MayRain-Meow/NAI-Pocket)，本版基于 `0.7.10` 快照 `25a14d731b4772f5ca49dee11e99f5465a66bcd6` 修改。原作者信息、许可证与既有第三方署名均完整保留；第三方服务、依赖与字体署名见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。

**生态与灵感致谢**

- [Aaalice233 / ComfyUI-Aaalice-Nodes](https://github.com/Aaalice233/ComfyUI-Aaalice-Nodes)：`BooruGalleryNode`（调研快照 `2395128e6f02d60ccc4c2b514201533cd8fd3f92`）。本项目按 NAI Pocket 的原生网络层与编辑器重新实现，未直接并入其源码。
- [mc5024 / Plana-App](https://github.com/mc5024/Plana-App)：创作工具与图库管理的交互思路参考。
- [DanbooruSearch](https://huggingface.co/spaces/SAkizuki/DanbooruSearch) 与 [问秋月](https://huggingface.co/spaces/SAkizuki/WenQiuYue)（SAkizuki）、[法典 · QuickTagCloud](https://novelai.quicktagcloud.com/) 及社区整理者。

**版权与许可**

Danbooru 图片版权归各自作者所有，站点访问规则与账号权限照常适用。本版并非 NovelAI 或原项目的官方发布，继续遵循 **[AGPL-3.0-only](LICENSE)** 许可证。

**验证范围与已知限制**

`.15` 已完成以下检查：

- 项目单元测试；队列 / HTTP / 原生媒体路由 / 旧库升级检查；
- 普通版与独立版构建；
- 真实浏览器 + 隔离 SQLite 的全套离线回归，覆盖 5 套风格 × 4 套配色、横滑多选、画廊、素材、对比、备份与减弱动效；
- 在 Android 16 模拟器上，将签名包从 `.14` 覆盖升级到 `.15`，并核验编辑器、图库选择与 ZIP 外观恢复。

> [!CAUTION]
> 所有测试均使用合成数据，不调用付费生成。模拟器与电脑端检查不代表所有实体手机均已验证；系统文件授权、边缘返回手势、账号权限与网络环境等，仍以真机实际表现为准。

---

## 开发文档

| 文档 | 内容 |
| --- | --- |
| [docs/endfield/FEATURES.md](docs/endfield/FEATURES.md) | 界面截图与功能分步图解 |
| [EXPERIENCE.md](EXPERIENCE.md) | 独立版完整说明、与原版的兼容边界、Android 签名构建步骤 |
| [DANBOORU.md](DANBOORU.md) | Danbooru 画廊接口、标签规则、导词逻辑与设置说明 |
| [docs/endfield/CREATION-TOOLS.md](docs/endfield/CREATION-TOOLS.md) | 参考素材库、Vibe 编码复用与两图对比 |
| [docs/endfield/STAGE-2-CHECKPOINT.md](docs/endfield/STAGE-2-CHECKPOINT.md) | 多工作区、快照历史、灵感库与本地 ZIP 备份 |
| [docs/endfield/EDITOR-ARCHITECTURE.md](docs/endfield/EDITOR-ARCHITECTURE.md) | 编辑器选区 / 手势解耦架构与回归测试入口 |
| [docs/endfield/THEME-CONTRACT.md](docs/endfield/THEME-CONTRACT.md) | 五套皮肤注册表、设计变量与新增外观的接入约定 |
| [BUILD.md](BUILD.md) | 源码结构、离线集成测试、桌面交互预览与资源包制作 |
| [CHANGELOG.md](CHANGELOG.md) | 完整分版更新日志 |
| [README.upstream.md](README.upstream.md) | 原作者 `0.7.10` 版本的原始项目介绍 |
