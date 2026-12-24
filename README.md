# OpenCode Web 文档预览

在 OpenCode Web 的聊天界面里打开 PDF、Word、PowerPoint 和 Excel 文件。文档由浏览器渲染，无需 LibreOffice、外部文档服务或浏览器扩展。

**OpenCode Web Document Preview** adds a floating document viewer to OpenCode Web. This unofficial reverse proxy serves the viewer locally and keeps the original OpenCode server available. Tested with OpenCode 2.6.7 and Chrome on macOS.

| 文件 | 支持的操作 |
| --- | --- |
| PDF | 翻页、缩放、适应宽度 |
| DOCX、PPTX | 连续滚动、翻页、缩放、适应宽度 |
| XLSX | 查看表格、切换工作表 |

## 快速开始

需要 Node.js 22.13 或更新版本，以及一个已启用 HTTP Basic 身份验证、监听 49374 端口的 OpenCode Web 服务。请先确认原服务可以登录。本项目作为独立进程运行，无需修改 OpenCode 插件列表。

从 [Releases](https://github.com/zhaoruizhe81/opencode-web-document-preview/releases/latest) 下载预构建包并解压。在解压后的目录运行以下命令，无需安装 npm 依赖。

```sh
node server.mjs
```

也可以从源码构建。

```sh
git clone https://github.com/zhaoruizhe81/opencode-web-document-preview.git
cd opencode-web-document-preview
npm ci
npm run build
npm start
```

1. 访问 [本机增强入口](http://127.0.0.1:49375)，使用原 OpenCode 凭据登录。新端口拥有独立的浏览器存储。
2. 点击右侧绿色「文档预览」按钮，选择工作区，再进入文件夹。输入框可筛选当前目录。按钮可拖动。
3. 点击文件进行预览。可展开面板、下载原件，或按 Esc 关闭。

打开原文件面板中的文档时，增强层会尝试识别文件读取请求并自动预览。若文件已缓存或请求格式不同，请使用绿色按钮手动选择。

## 局域网部署

在运行 OpenCode 的机器上，将 BIND 设置为该机器的具体局域网 IPv4 地址。下方使用文档示例地址，运行前请替换。

```sh
BIND=192.0.2.10 node server.mjs
```

浏览器需使用相同的地址加端口 49375。UPSTREAM 默认为 127.0.0.1，只接受主机地址，上游端口固定为 49374。停止代理可按 Ctrl+C，原服务继续运行。

**仅在可信网络使用。** 此版本使用 HTTP，登录凭据和文档内容在传输中没有 TLS 加密。请勿将服务暴露到公网。代理会转发 OpenCode 的完整 API 权限，请仅连接可信上游并打开可信文档。项目不包含密码，运行时通过原服务校验登录。

## 限制与测试

- 单个文档上限 32 MiB，读取超时 20 秒。Office 文件解压预算为 128 MiB，单个条目最多 32 MiB。
- 字体、分页和图表可能与原生 Office 有差异。暂不支持旧版 DOC、XLS、PPT。
- 本项目依赖 Web 入口脚本和文件 API 的结构。升级 OpenCode 后请复测。
- 端到端测试需要 Chrome 和已启动的增强服务。通过环境变量提供 URL_BASE、OC_PASS、PROJECT_SUFFIX 和 FOLDER 后运行 `npm test`。使用专用测试工作区，路径以 PROJECT_SUFFIX 结尾，根目录放一份 PDF，FOLDER/output 下各放一份 PPTX、DOCX、XLSX。请勿提交凭据或测试文件。

## 许可证与依赖

项目源码采用 [ISC 许可证](LICENSE)。文档渲染使用 [PDF.js](https://github.com/mozilla/pdf.js) 和 [@silurus/ooxml](https://github.com/yukiyokotani/office-open-xml-viewer)。第三方组件保留各自的许可证，构建后可在 dist/notices 及对应资源目录中查看。
