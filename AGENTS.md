# LadderPad 开发指南

本文件适用于整个仓库。用简体中文沟通，保留 Network、TON、CTU 等 PLC 常用术语。

## 接手任务

1. 从当前 Git 仓库根目录工作。先运行 `git status -sb`，检查与任务相关的差异，保留用户正在进行的修改。
2. 阅读 [项目背景与决策](docs/PROJECT_CONTEXT.md) 和 [路线图](docs/ROADMAP.md)，按照本次用户要求确定范围。候选功能需等用户选定后再实现。
3. 从 [README](README.md) 确认运行方式。以当前源码和锁文件为准，避免从旧目录复制代码覆盖仓库。

## 实现约定

- 采用 React 19、严格模式 TypeScript、SVG 和 Vite 7。沿用 npm 和 package-lock.json，依赖变化时同步锁文件。
- 保持纯静态部署，资源路径兼容 GitHub Pages 仓库子目录。修改缓存逻辑请编辑 vite.config.js，构建产物由 Vite 生成。
- 教学模拟使用 src/simulator.ts 的 compile 和 scan，运行状态独立于工程。新增指令需明确是否支持模拟并补充测试。
- 触屏、鼠标和键盘共用编辑逻辑。依赖悬停、右键或拖动的操作要提供可点击或长按的入口。输入框和对话框内优先处理文字编辑。
- 通过 src/main.tsx 的 change 更新工程，保持校验、撤销重做和自动保存一致。选区、缩放、手势等临时状态留在编辑器内。
- 调整数据结构时同时检查本机工程、导入 JSON 和分享链接。v1.2 以 format 2 为基线，按项目决定跳过 v1.1 迁移。后续格式变化需明确兼容范围。修改连线或行列时同步维护 rows 和 links。
- 新增功能块先读[指令扩展指南](docs/INSTRUCTIONS.md)，在 src/instructions.ts 注册，检查指令库、属性面板、画布和导出图纸。优先复用 Diagram 和 Glyph，保持图形一致。

- 案例定义放在 src/examples，编号保持稳定。新增案例时同步 [实训目录](docs/EXAMPLES.md) 和 tests/examples.test.mjs，检查紧凑、靠右两种布局及对应模拟步骤。tests/fixtures.ts 仅为旧版回归用图。

## 验证与交付

- 首次安装使用 `npm ci`。代码变更后执行 `npm run build`，它会依次运行类型检查和生产构建。执行 `npm test` 回归指令定义、布局和数据结构。
- 绘图改动用 README 中的自锁电路回归。分别检查桌面鼠标键盘、平板横竖屏，覆盖选格、分支、编辑、撤销与恢复。明确区分浏览器模拟和真机结果。
- 存储或分享改动需验证刷新恢复、JSON 往返、分享副本和损坏输入。离线改动需用生产预览完成首次联网加载，再断网刷新。
- 文档改动检查相对链接和命令。交付前运行 `git diff --check` 和 `git status --short`，留意新增文件。按实际变化更新 README、项目背景或路线图。
- 应用版本只从 package.json 读取。用户要求发布时，指定版本或升级级别优先，未指定时默认执行 `npm run bump -- patch`。若本次已调版本，跳过递增。普通开发、测试、构建和提交不升版。
- 准备版本发布时，核对 package.json 与 package-lock.json 的根版本号，更新 [变更记录](CHANGELOG.md)，区分已验证功能和待实测场景。检查新模块已纳入提交范围，避免本地构建成功但远端缺文件。
- 提交、推送和发布按用户明确指示执行。推送到 main 会触发 Pages 工作流。
