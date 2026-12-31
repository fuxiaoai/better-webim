<p align="center">
  <img src="extension/icons/icon128.png" width="72" height="72" alt="">
</p>

<h1 align="center">网页消息助手 · Better WebIM</h1>

<p align="center">在小红书和 B 站网页版私信里粘贴截图、拖入图片，确认后再发送。</p>

<h3 align="center">
  <a href="https://github.com/fuxiaoai/better-webim/releases/download/v1.0.0/better-webim-1.0.0.zip">⬇ 下载 Chrome 插件 v1.0.0（ZIP）</a>
</h3>

<p align="center">
  Windows 和 Mac 用同一个文件 · 无需安装其他软件<br>
  <a href="#安装到-chrome">安装步骤</a> ·
  <a href="#效果预览">效果预览</a> ·
  <a href="#聊天时怎么用">使用方法</a> ·
  <a href="#更新卸载和排查">常见问题</a> ·
  <a href="https://github.com/fuxiaoai/better-webim/releases/latest">最新版本</a>
</p>

## 安装到 Chrome

**[下载插件 ZIP](https://github.com/fuxiaoai/better-webim/releases/download/v1.0.0/better-webim-1.0.0.zip) 并解压。** Windows 右键选「全部解压」，Mac 双击压缩包。把文件夹放进「文档」，安装后请保留。

1. 在电脑上打开 Chrome，把 `chrome://extensions/` 复制到地址栏，按回车。
2. 打开右上角的 **「开发者模式」**，左上角就会出现加载按钮。
3. 点左上角的 **「加载未打包的扩展程序」**（有些版本叫「加载已解压的扩展程序」），选择刚解压的插件文件夹。

在 Windows 上，如果窗口里只看到 `help`、`icons`、`popup` 三个文件夹，直接点右下角的 **「选择文件夹」**，不用进入任何一个。这个窗口只显示文件夹，看不到 `manifest.json` 是正常的。

![Chrome 加载插件示意图，① 打开扩展管理页，② 开启开发者模式，③ 加载未打包的扩展程序](docs/screenshots/load-extension.png)

**刷新私信网页**，打开一个聊天，粘贴一张截图。看到预览就说明装好了，按 Esc 可以取消。点 Chrome 右上角的拼图，固定「网页消息助手」，就能随时改设置。

> 下载的文件夹里有图文教程「先看这里.html」。如果你从 GitHub 下载的是 Source code，第三步请选择源码里的 `extension` 文件夹。[查看 Chrome 官方安装图解](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world?hl=zh-cn#load-unpacked)

## 效果预览

小红书网页版私信截图，点击可查看大图。

|                                     粘贴或拖入图片后，核对收件人再发送                                      |                                 鼠标移到视频上，点「保存」下载到电脑                                  |
| :---------------------------------------------------------------------------------------------------------: | :---------------------------------------------------------------------------------------------------: |
| [![发送前的图片预览和发送图片按钮](docs/screenshots/confirm-image.png)](docs/screenshots/confirm-image.png) | [![视频悬浮菜单，红框标出保存按钮](docs/screenshots/save-video.png)](docs/screenshots/save-video.png) |

## 聊天时怎么用

- **发截图**　点聊天输入框，按 <kbd>Ctrl</kbd> + <kbd>V</kbd>，Mac 按 <kbd>⌘</kbd> + <kbd>V</kbd>。也可以把图片拖进聊天区。先看收件人和预览，确认后点「发送图片」。
- **收图片**　鼠标移到聊天图片上，点「复制图片」就能粘贴到别处。想保留动图请点「保存」。保存后可点「在文件夹中显示」。
- **临时停用**　点工具栏的红色图标，单独开关某个站点，或暂停全部 15 分钟、1 小时。到期按最新开关恢复，也可以提前恢复。

| 功能         | 小红书                                 | B 站普通私信                        |
| ------------ | -------------------------------------- | ----------------------------------- |
| 发图         | 粘贴、拖入、相册按钮                   | 粘贴、拖入                          |
| 图片格式     | JPG、PNG、GIF、WebP、BMP               | JPG、PNG、GIF                       |
| 发送限制     | 一次最多 9 个文件，图片每张 10 MB 以内 | 一次一张，最多 20 MB，GIF 最多 1 MB |
| 视频         | 发送、保存、复制路径                   | 仅增强图片                          |
| 引用         | 悬停点「引用」，再编辑文字             | 网站自带菜单                        |
| 默认保存位置 | 下载目录下的「小红书私信」             | 下载目录下的「B站私信」             |

B 站原有的图片按钮可能选完直接发送，需要预览请用粘贴或拖入。小红书可发送 Chrome 能预览的 MP4、MOV、WebM，每个最多 100 MB。最终能否发送由平台决定。

### 保存时怎么命名

点工具栏的「网页消息助手」，在「保存方式」里选择。

<p align="center">
  <img src="extension/help/popup.png" alt="站点开关、文件名设置和临时暂停" width="352">
</p>

- **自动命名（默认）** 用聊天对象昵称和本地保存时间命名，例如 `小林_2026-12-14-1945.png`。群聊用群名，读不到名称时用「未知会话」。同名文件自动加序号。
- **每次询问** 点「保存」时打开另存为窗口，预填文件名。可以改名、选择位置或取消。
- **自定义格式** 点「文件名格式」，用按钮插入用户名、日期、时间、平台或类型，再点「应用格式」。默认是 `{用户名}_{日期}-{时间}`，时间精确到分钟。想隐藏昵称可以改成 `{平台}_{日期}-{时间}`。后缀会自动添加。

「复制路径」会复制文件在电脑上的位置。还没保存的文件会先下载。分享文件或路径前，请留意其中的昵称和个人目录信息。

### 更新、卸载和排查

<details>
<summary>装好了却没看到按钮？</summary>

检查站点开关、暂停时间和 Chrome 站点访问权限，刷新网页后再进具体会话。工具栏只在鼠标移到支持的媒体上时出现，头像、表情和卡片封面不显示。网站改版也可能影响功能。

</details>

<details>
<summary>发送失败、超时，或者找不到下载？</summary>

发送时请留在当前会话。小红书已有引用时，请先完成或取消引用。多文件逐条提交，遇到错误会停止。超时后先看聊天记录，避免重复发送。暂停会关闭未发送的预览，已交给网站的消息无法撤回。

找不到下载时，点保存提示里的「在文件夹中显示」或打开 `chrome://downloads/`。复制图片得到的是静态 PNG。高清资源不可用时会尝试网页当前显示的版本。

</details>

<details>
<summary>如何更新或卸载？</summary>

手动加载的插件需要手动更新。下载[最新版本](https://github.com/fuxiaoai/better-webim/releases/latest)，用新版文件替换原目录里的内容，在扩展管理页点插件的圆形刷新箭头，再刷新私信网页。

卸载时先在扩展管理页点「移除」，再删除插件文件夹。下载的附件会保留。

</details>

## 隐私与贡献

独立开源项目，与小红书、哔哩哔哩没有官方关联。没有中转服务器，不收集聊天记录。扩展只在这两个网站注册脚本，设置保存在浏览器本地。

[隐私与权限](PRIVACY.md) · [报告问题](https://github.com/fuxiaoai/better-webim/issues/new/choose) · [安全反馈](SECURITY.md) · [构建与测试](docs/BUILD.md) · [贡献指南](CONTRIBUTING.md) · [更新记录](CHANGELOG.md) · [MIT 许可](LICENSE)
