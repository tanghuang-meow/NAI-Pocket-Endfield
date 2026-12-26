# 编辑器架构与换肤交接

基线为独立仓库 `endfield-release` 的 `fbf0a0a`，对应 `0.7.10-endfield.14`。本次整理集中在标签编辑和外观切换，独立版发布编号升至 `.15`。数据库结构、工作区格式、账号、生成协议和包名沿用 `.14`。

## 审查结论

| 范围 | 现状与边界 |
| --- | --- |
| 启动与原生能力 | [app/src/main.js](../../app/src/main.js) 安装本机适配器并载入共享编辑器。独立版再安装 Endfield 的导航和设置视图。Android 文件、账号和媒体访问继续经本机适配器处理。 |
| 数据与业务 | [service](../../service/) 负责队列、生成、图库、素材和工作区等业务，[service/storage](../../service/storage/) 保存 SQLite 操作。改变界面时可复用已有接口。 |
| 编辑器 | [public/app.js](../../public/app.js) 仍负责初始化、`appState`、表单同步、历史和动作分派。原先标签选区、DOM、长按与横滑监听器也集中在这里，尤其容易造成一次触摸同时改权重和移动标签。 |
| 配色与样式 | 旧版首屏与设置各自判断配色，旧组件还有固定颜色。现在首屏与设置共享一份配色定义，样式组单独注册。新样式可选择是否加载既有兼容规则。详见[主题接入说明](THEME-CONTRACT.md)。 |

## 从输入到保存

1. [tag-gesture-controller.js](../../public/tag-gesture-controller.js) 识别按下的标签与触点，调用 [tag-gesture.js](../../public/tag-gesture.js) 的无 DOM 方向判断和线段命中计算。拖动时只显示预览，交互结束后通过 `bindTagGestures(editor, actions)` 的回调分派动作。
2. [tag-selection.js](../../public/tag-selection.js) 只保存分区、角色、正负面和标签 ID。点选用 `toggle`，批量更新用 `setSelected`，清空保留多选模式，`setMulti(false)` 同时退出多选。拖动或撤销后，`entries(lookup, locate)` 根据 ID 重定位，移除失效项。选区只存在于内存。
3. [tag-selection-view.js](../../public/tag-selection-view.js) 渲染卡片、勾选、操作条、移动目标和权重预览。控制器传入选区和可用动作，视图不读写数据库或工作区。仅选择、反选和取消不修改 Prompt，也不占用撤销步骤。
4. 确认移动、删除或调权重才走原有编辑动作。全局负面提示词以文本为准，涉及它的操作要调用 `syncUcChipsIfTouched`。`compilePromptToPreview` 同步实际提示词和历史，工作区沿用 `serializeState`、`saveDraftNow` 和已有修订检查。避免在新视图里直接改文本框或维护第二份提示词。

## 手势约定

| 起点与动作 | 行为 |
| --- | --- |
| 普通模式，未选标签文字 | 向左或向右扫到同一列表的另一张标签，松手自动进入多选。没有经过第二张标签时不切换模式。 |
| 普通模式，已选标签文字 | 横向每 22 个 CSS 像素调整一个权重步长。松手提交一次，取消恢复原值。 |
| 多选模式 | 从未选项起滑连续添加，从已选项起滑连续取消。同一次划过某项多次只处理一次。分次滑选可跨分区、正负面和角色，批量移动保持源列表顺序。 |
| 纵向或斜向起滑 | 交给原生滚动。移动不足 10 个 CSS 像素仍等待，达到阈值且横向距离至少是纵向的 1.5 倍才锁定横滑。 |
| 静止长按或桌面手柄 | 普通模式触摸长按 360 毫秒，或鼠标按住手柄进入拖动。沿用原有边缘滚动和放置目标。全局负面标签仍通过移动菜单调整分区。 |
| 中断与特殊操作 | 第二个触点、系统取消、失焦、退出编辑等会结束当前预览。快删只接受点击，画师跳转键不用于开始滑选。 |

## 给下一套 UI 的接入建议

- 先改 [tokens.css](../../public/endfield/tokens.css) 或增加独立的样式组。要改变标签结构时，从 `createTagSelectionView` 和 `chipRef` 入手。配色和样式组是独立维度，无需复制核心编辑器。
- 保留 `#editorTab`、`#tagMultiSelectButton`、`#tagBatchActions`、`#tagSelectionDock`。同一列表的卡片是直接兄弟节点，保留 `.tag-card.tag-chip[data-tag-id]`、`.tag-copy[data-action="select"]` 和独立的 `.drag-handle`。身份属性为 `data-group`、`data-uc-chip`，或 `data-character-id` 与 `data-character-kind`。
- 按钮沿用 `data-tag-batch` 和 `data-dock` 动作名。选中态同步 `.selected` 和 `aria-pressed`。滑动期间可用 `#editorTab[data-tag-sweep="add"]` 或 `[data-tag-sweep="remove"]` 配合 `.tag-chip[data-sweep-preview]` 只标出本次操作改变的标签。避免在手指按住时改变卡片宽高和间距，否则会改变命中位置。
- 标签文字区域保留 `touch-action: pan-y pinch-zoom`，避免把整个编辑区设成 `touch-action: none`。保持点击、键盘、减少动态效果和窄屏操作路径。
- 其他页面仍有直接查询固定 DOM、表单值和内联事件的代码。若下一套 UI 要改变页面层级，建议按页面提取视图适配器，逐个验证导航、返回键、弹窗、焦点和工作区恢复。仅注册皮肤样式不会自动替换导航结构。

## 回归入口

在项目根目录设置好 Playwright 模块路径后运行以下命令。两种构建共用 `app/www`，按顺序执行。

```sh
npm test
npm run test:creation-stage2
npm --prefix app run build
npm --prefix app run build:experience
npm --prefix app run test:tag-swipe
npm --prefix app run test:skins
npm --prefix app run test:experience
node app/tests/offline-integration.mjs --experience --creation-stage2-checks
```

本轮上述检查均已通过。专项检查包括 8 项单元测试、原有批量操作回归和触摸与鼠标滑选。跨分区用例从全局负面和角色正面各选 3 项，批量移到「其他」，再一步撤销并核对来源内容。界面测试覆盖 360、390、430 和 1280 像素宽度及四套配色。

浏览器专项测试使用隔离 SQLite、模拟本机桥、触摸和鼠标输入。另在 Android 16 模拟器上完成了 `.14` 覆盖升级至 `.15`、冷启动、滑选和取消选取、浅色状态栏、ZIP 外观恢复验证。实体手机仍需留意系统返回手势、屏幕边缘的长按拖动和软键盘展开后的操作。
