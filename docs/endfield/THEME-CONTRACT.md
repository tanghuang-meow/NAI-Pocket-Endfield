# Endfield 视图与主题接入

独立版沿用现有四套配色，并提供五套独立组件样式组（`endfield`、`atelier`、`prism`、`aurora`、`folio`）。更换整套界面时，可以单独替换组件样式，无需调整提示词、图库、生成队列或本地数据库。设置页「显示」区块同时提供「颜色主题」与「界面风格」选择。

## 三个根节点属性

| 属性 | 作用 | 示例 |
| --- | --- | --- |
| `data-ef-palette` | 用户选择的配色，沿用 `nai-pocket-theme` | `system`、`light`、`dark`、`blue-coral`、`rose-night` |
| `data-theme` | 当前实际明暗模式，供 CSS 和 Android 系统栏使用 | `light`、`dark` |
| `data-ef-skin` | 组件样式组，独立于配色，保存于 `nai-pocket-skin` | `endfield`、`atelier`、`prism`、`aurora`、`folio` |

[appearance.js](../../public/endfield/appearance.js) 统一维护配色与皮肤的名称、标识和明暗模式。构建时 [boot.js](../../public/endfield/boot.js) 会打包成同步脚本，在页面内容显示前设好根节点属性。设置面板和系统明暗变化也调用同一套解析逻辑。遇到无法读取的偏好或无效值，配色跟随系统、皮肤回到首组 `endfield`。更改样式不会覆盖已保存的配色；两项偏好均受 [portable-backup.js](../../service/portable-backup.js) 白名单保护。

## Android 系统栏

Capacitor 的 `SystemBars.setStyle` 设置图标明暗后会重设窗口背景。先等待图标样式完成，再由 `PocketNative.setAppearance` 绘制 `--ef-paper`。快速切换时仅使用最新一次选择。Android 显示配置变化后，原生插件在系统栏回调结束时重新应用当前背景，普通构建没有设置独立版颜色时保持默认行为。

## 设计变量

[tokens.css](../../public/endfield/tokens.css) 对所有独立版样式组生效。跨界面共用组件可继续使用 `--bg`、`--panel`、`--text`、`--line` 等基础变量。独立版组件按用途选用下列变量。

| 用途 | CSS 变量 |
| --- | --- |
| 页面、卡片、浅底控件、分隔线 | `--ef-paper`、`--ef-surface`、`--ef-soft`、`--ef-line` |
| 正文、次级文字、危险操作 | `--ef-ink`、`--ef-muted`、`--ef-delete` |
| 主操作及其文字、次要强调及其文字 | `--ef-accent` 与 `--ef-on-accent`、`--ef-secondary` 与 `--ef-on-secondary` |
| 提示词语义 | `--ef-scene`、`--ef-camera`、`--ef-style`、`--ef-misc`、`--ef-character`、`--ef-negative`、`--ef-params` |
| 移动端导航和操作栏实测高度 | `--ef-nav-height`、`--ef-dock-height` |

字体、切角、顶栏、遮罩及标签选中时的着色比例属于 [theme.css](../../public/endfield/theme.css) 的组件设计。保留 `--ef-paper` 为 Android 可以直接读取的十六进制颜色。标签用 `.tag-chip.selected` 和 `.tag-copy[aria-pressed="true"]` 表达选择结果。业务状态由编辑器维护，界面不要依据样式推断选择，也不要为新样式重复绑定拖拽或滑动事件。

## 接入另一套样式

1. 将样式文件放入 `public/endfield/`。在 [endfield-assets.mjs](../../app/scripts/endfield-assets.mjs) 的 `skins` 中按加载顺序登记本地文件名。首组 `endfield` 作为默认值。构建器只给独立版添加这些样式和首屏脚本。
2. `endfield` 沿用 `compat.css`（同时映射旧版颜色并清除圆角与阴影）；其余现代风格（`atelier`、`prism`、`aurora`、`folio`）加载 `compat-colors.css`（仅映射旧版固定颜色到设计变量，保留圆角、阴影与磨砂能力）+ 共享结构层 `skin-base.css` + 独立风格文件 `skin-<id>.css`。不要直接修改生成目录 `app/www`。
3. 在视图模块中调用 `applySkin(document, id)` 启用登记的样式组。构建器为同一文件只生成一个链接，`data-ef-skin-style` 用空格分隔共享它的风格标识。按首次登记的顺序加载，未知标识回到首组。共用的 `motion.css` 和 `shared.css` 放在各组样式之后，切换时保持启用。
4. 若还需要改变导航结构、文案或交互动效，请在 [ui.js](../../public/endfield/ui.js) 的视图安装入口处理。切换样式表本身只改变 CSS。新增动效前应调用 `installEndfieldMotion()` 返回的清理函数，保留减少动态效果、键盘焦点、对话框关闭和安全区行为。
5. 若新增配色或皮肤，需同步更新 `appearance.js`、`service/portable-backup.js`、`app/src/portable-backup.js` 与对应测试。

## 验证

在 `app` 目录安装依赖后，从项目根目录运行以下命令。浏览器回归的 Playwright 路径配置见 [BUILD.md](../../BUILD.md)。

```sh
node --test tests/endfield-theme.test.mjs
npm --prefix app run build:experience
npm --prefix app run test:skins
node app/tests/offline-integration.mjs --experience --usability-checks
node app/tests/offline-integration.mjs --experience --experience-checks
```

验收时覆盖四种配色、跟随系统、重启恢复、窄屏、安全区、标签选择与深浅色对比度。普通构建单独执行 `npm --prefix app run build`，不加载独立版的首屏脚本和样式组。
