# 构建与测试

只想使用插件请看 [安装到 Chrome](../README.md#安装到-chrome)。扩展使用原生 JavaScript、HTML 和 CSS，仓库里的 `extension/` 可以直接加载，无需编译或启动服务。修改代码后，在 `chrome://extensions/` 重新加载扩展，再刷新私信网页。

## 打包

在仓库根目录运行，使用 Python 3.10+ 标准库即可。

```sh
python3 scripts/build.py
```

Windows 可以用 `py -3 scripts/build.py`。装有 npm 时也可用 `npm run build`。输出为 `dist/better-webim-<版本号>.zip`，终端打印 SHA-256。ZIP 根目录直接包含 `manifest.json`。脚本比对扩展和项目版本，只收录清单引用的文件、弹窗资源、离线指南、许可和隐私说明。固定条目顺序、权限和时间，方便同环境重建比对。

## 验证

需要 Node.js 22+、npm、Python 3.10+ 和带 libx264 的 FFmpeg。确保命令行能运行 `python3`、`ffmpeg`。Playwright 和 Prettier 都只用于开发。

```sh
npm ci
npx playwright install chromium --no-shell
npm run check
npm run build
npm run test:package
```

- `npm test` 使用 Node 内置测试器，覆盖来源和权限、站点开关、文件限制、账号与会话切换、超时、拒绝和下载隔离。`npm run check` 在此之前检查格式。
- `npm run test:browser` 用独立 Chrome for Testing 配置直接加载 `extension/`。测试页面和媒体在本地提供，FFmpeg 生成一秒无声 MP4。脚本模拟粘贴、拖放和网站的发送逻辑，用浏览器鼠标点击确认和媒体按钮。图片和路径只写入测试替身，不覆盖系统剪贴板。
- `npm run test:package` 先检查 ZIP 的文件清单和逐个文件内容，再解压并运行浏览器测试，包括离线指南、两个站点、暂停恢复和真实下载。测试还会检查自动命名和同名编号。无头模式下模拟另存为窗口返回的改名、取消结果，核对传给 Chrome 的 `saveAs` 和预填名称，下载仍使用真实浏览器。通过修改测试配置中的到期时间验证自动恢复。测试结束后移除临时浏览器目录。
- 需要更新 README 截图时，在 macOS 或 Linux 运行 `CAPTURE_DOCS=1 npm run test:browser`，检查 `extension/help/` 的两张图再打包。

## 从哪里改

| 文件                              | 职责                                                       |
| --------------------------------- | ---------------------------------------------------------- |
| `extension/manifest.json`         | 版本、站点、权限和两个脚本环境的入口                       |
| `extension/settings.js`、`popup/` | 站点开关、暂停截止时间和工具栏界面                         |
| `extension/controller.js`         | 在隔离环境中监听设置变化，启动或清理本站增强               |
| `extension/page.js`               | 在网页环境核对会话、管理预览、调用网页原有的发送和引用功能 |
| `extension/media.js`              | 在隔离环境校验媒体来源和类型，处理复制与保存               |
| `extension/filename.js`           | 文件名模板校验、预览和安全字符处理                         |
| `extension/worker.js`             | 核对来源、开关和下载归属，管理下载任务                     |
| `tests/fixtures/`                 | 两个网站的最小离线测试页面，不包含账号或私信记录           |

## 发布前

1. 同步 `extension/manifest.json`、`package.json`、`package-lock.json` 里的版本，更新变更记录和 README 的版本号、下载直链。保留清单中的公开密钥以维持扩展 ID。
2. 在干净目录运行上述验证。GitHub Actions 也会检查、构建并保留测试通过的 ZIP，不会自动发布。
3. 离线测试无法确认网站当前版本和账号权限。实站验收请仅用已授权的测试会话，检查文字粘贴、取消预览、关闭后恢复网页原有行为、保存与复制。选择「每次询问」，手动确认系统另存为窗口中的预填名称，尝试改名和取消。确认需要发送且对方同意后，才测试实际收发。
4. 发布时将已测试的单个 ZIP 附到对应 GitHub Release，标明本次实测范围。不要把测试配置、私信内容或本地下载文件打包。
