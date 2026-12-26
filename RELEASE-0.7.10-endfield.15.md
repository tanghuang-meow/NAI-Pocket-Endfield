# NAI Pocket Endfield 0.7.10-endfield.15

这次可以给编辑器换个样子，也可以一划选中多个标签了。原来的 Endfield 工业切角仍是默认风格。升级后，第一次打开会沿用你上次的配色。

**已安装同签名 Endfield 独立版的朋友，直接打开 APK 覆盖安装即可。请勿先卸载或清除数据。** 建议先备份重要作品。适用于 Android 7.0 及以上的 ARM 手机，版本编号 47。可以和原作者的 NAI Pocket 并存，两边分别保存数据。

## 五种界面风格

打开「设置 → 显示 → 界面风格」，点卡片就能切换，想换回原来的样子就选 Endfield。

| 风格 | 特点 |
| --- | --- |
| Endfield · 工业切角 | 保留原来的切角按钮和分区色条 |
| Atelier · 柔润工作室 | 圆角卡片和柔和阴影 |
| Prism · 磨砂玻璃 | 半透明面板和带光感的分区线 |
| Aurora · 霓彩柔光 | 渐变背景和柔光色条 |
| Folio · 画册纸感 | 细线分区和书页式标题 |

风格和配色分别记住。每种风格都能搭配「明黄」「蓝紫」「蓝紫与珊瑚」「玫红」四套配色，明暗模式也可以跟随系统。调整了长列表绘制和弹窗、多选栏的动画，保留减少动态效果设置。

[查看五套风格和滑选示例](https://github.com/tanghuang-meow/NAI-Pocket-Endfield/blob/endfield-release/README.md#15-界面风格和滑动多选)

## 滑选提示词

- 从未选中的标签向左或向右扫过相邻标签，松手即可**连续选中**。还可以在其他分区、角色或负面提示词里继续选。
- 在多选模式下，从已选中的标签起滑可以**连续取消选择**。同一次滑动中来回经过同一项只处理一次。
- 在普通模式下，横滑已选标签仍然可以**调节权重**。纵向轻扫滚动页面，长按拖动标签。想一起移动多项，选好后用「移动到」指定目标区，移动后可以一步撤销。

## 其他修复

- 启动时等工作区和生成通道恢复后再显示编辑器，避免一打开就点抽图时误报提示词为空。
- 修复法典短卡片快捷菜单被截断、滑选时无关标签出现虚线、部分小屏上设置与帮助按钮重叠的问题。
- 修复部分 Android 设备浅色主题下状态栏图标看不清的问题。
- 在「更多 → 方案 → 本地备份」导出和恢复时都勾选「主题与界面偏好」，可以一起带走风格和配色。界面偏好会单独显示恢复数量，重启后生效。没有风格字段的旧备份会保留当前风格。

[Android 安装包、源码与校验文件](https://github.com/tanghuang-meow/NAI-Pocket-Endfield/releases)随独立版提供。基于 [MayRain-Meow / NAI-Pocket](https://github.com/MayRain-Meow/NAI-Pocket) 修改，沿用 AGPL-3.0，并保留原作者署名。画廊参考 [ComfyUI-Aaalice-Nodes](https://github.com/Aaalice233/ComfyUI-Aaalice-Nodes) 的 BooruGalleryNode，创作工具参考 [Plana-App](https://github.com/mc5024/Plana-App) 的使用思路。感谢大家的反馈，也感谢 Antigravity 和 Codex 协助完成这次界面与交互更新。
