# 历史开发记录（基于 0.7.10-endfield.10）

> 以下是早期的开发快照，文中的待办状态仅对应当时的进度。这里列出的启动诊断与创作工具已收入 `.11`。后续版本见[更新日志](CHANGELOG.md)与[.14 累计更新说明](RELEASE-0.7.10-endfield.14.md)。

用户已确认 .10 正常启动；本轮只保留源码，等待下次统一更新，不生成安装包、不更改 GitHub。版本号留给下一次打包时确定。

- 启动失败和安全启动恢复弹窗共用详细诊断。数据库启动阶段细分为建立连接、打开文件、初始化与升级结构、初始化画师资料表、准备图库索引。
- 捕获明确的错误类别、已识别技术片段、错误代码、时间、操作耗时；系统未告知原因时明确标注未知。
- 原始错误可在当前失败页面展开查看，不写入持久记录，也不包含在复制报告中。原生异常只保留异常类型与简短代码调用位置。
- 最近一次故障记录独立于本次启动状态，下一次成功启动后仍可从「设置 → 启动诊断」预览、复制，不自动发送。包含设备型号、系统/WebView/应用版本、内存和剩余存储。
- 安全启动实际跳过资料整理和图库预载，与提示文案一致。

检查：`app/tests/startup-diagnostics.test.mjs`；构建网页资源后运行 `node app/tests/offline-integration.mjs --experience --startup-diagnostics-checks`、`--startup-recovery-checks` 和 `--folder-checks`。Android 仅编译 Java 进行检查，不组装 APK。

## 创作工具第一阶段（2026-12-01）

基于上述源码开发，已建立本地 Git 分支 `endfield-local-development`。继续保持未发布状态。调查和三阶段安排见 [CREATION-ROADMAP](docs/endfield/CREATION-ROADMAP.md)，功能操作、协议边界和验证见 [CREATION-TOOLS](docs/endfield/CREATION-TOOLS.md)。

- Vibe 库、角色/服装参考库、参考组合、现有 V5 参考适配与验证。
- 图片对比、参数/标签/角色位置的选择性应用与撤销。
- 暂未实现第二、第三阶段；之后继续从本地分支开发，不从公开 .6 或旧 .10 源码覆盖这些改动。
