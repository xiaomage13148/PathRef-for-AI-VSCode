# PathRef for AI — VS Code

把文件路径、代码位置、目录结构和 Git 提交复制成可以直接粘贴给 AI 的文本。此项目是 IntelliJ IDEA 版 PathRef for AI 的独立 VS
Code 实现，不依赖 IDEA、uTools 或 AI 扩展。

## 安装与试用

要求 VS Code Desktop 1.100+。从 VSIX 安装：在扩展视图右上角 `…` 选择「从 VSIX 安装」，或运行：

```powershell
code --install-extension .\pathref-for-ai-0.2.0.vsix
```

扩展 ID：`xiaomage13148.pathref-for-ai`。

Git 功能依赖扩展宿主的 `PATH` 中可用的 Git，只在受信任的工作区启用；不会运行
`fetch` 或 `push`。

| 入口                       | 功能                                |
|--------------------------|-----------------------------------|
| 编辑器 `Alt+P`              | 默认复制 AI 锚点，也可设为路径或多行上下文           |
| 编辑器 `Alt+[`              | 复制编辑器的 WSL 路径，选中代码时附带行号           |
| 编辑器右键 → PathRef for AI   | 复制路径、锚点、上下文或 WSL 路径               |
| 资源管理器 `Alt+P` | 复制选中文件或文件夹的绝对路径，支持多选 |
| 资源管理器 `Alt+[` | 复制所选项目的 WSL 路径，支持多选 |
| 资源管理器右键 → PathRef for AI | 复制选中文件或目录的绝对路径、WSL 路径或目录树；支持多选    |
| 命令面板 → `PathRef`         | 复制 Git 修订号 / 提交详情 / 变更文件，或执行编辑器命令 |

资源管理器快捷键仅在本地工作区的文件树聚焦时生效，不影响编辑器的 `Alt+P` 默认动作。它们借用 VS Code 的原生路径复制命令，再统一加目录末尾 `/` 和配置的包裹符。Remote–WSL / SSH 等远程工作区继续使用右键菜单。

## 输出示例

```text
D:/work/demo/src/AuthService.ts AuthService.login L42-L68
/mnt/d/work/demo/src/AuthService.ts L42-L68
D:/work/demo/ -> bd431f47a4501d34441cdac95e337b8259fb7204
revision=bd431f47a4501d34441cdac95e337b8259fb7204 file=D:/work/demo/src/AuthService.ts status=M
```

示例关闭了包裹符。默认在每个非空行的两端添加逗号，中文界面为 `，`，英文界面为 `,`。在设置里搜索 `pathref`，可以分别关闭
`pathref.wrapStart` / `pathref.wrapEnd`、自定义 `pathref.wrapper`，或开启 `pathref.includeSingleLineSelection`
来附带单行选区的文字。快捷键在 VS Code 的「键盘快捷方式」里修改。

- **锚点**
  ：存在选区时使用选区的实际行号；选区在下一行行首结束时不计入下一行。无选区时，优先使用光标所在符号的行范围，找不到符号就使用光标行。符号名称由语言扩展提供，不保证拿到完整方法签名。行号来自当前缓冲区；如果文件有未保存编辑，磁盘上的版本可能对不上。
- **目录树**：单目录默认展开两层、最多 50 个节点，不遍历 `.git` 或目录符号链接。多选按公共目录折叠，去掉已被所选父目录涵盖的子项。
- **Git**：从扩展自己的可搜索列表选择提交，不读取内置 Source Control Graph 的选区。每个仓库默认加载最近 100
  条可达提交；修订号和详情支持多选，每笔使用实际仓库根和完整 SHA。变更文件先选一个提交，再多选文件；合并提交的变更相对于第一父提交。除了工作区目录和当前文件所在仓库，也尝试读取
  VS Code 内置 Git 已检测到的仓库，不递归扫描整个工作区。
- **WSL**：本地 Windows 盘符路径按默认挂载规则转换为 `/mnt/<盘符>/…`，不探测自定义挂载点。Remote–WSL 中的 Linux
  路径不做盘符转换；首版尚未在真实 Remote–WSL 会话中验收。

## 开发

```powershell
npm ci
npm test
npm run package
```

使用 VS Code 打开本项目后按 `F5` 启动 Extension Development Host。`npm run test:host` 运行扩展宿主测试，可设置
`VSCODE_EXECUTABLE_PATH` 使用本机的 `Code.exe`；否则测试工具会下载测试版 VS Code。测试启动独立的临时配置，不安装到日常使用的配置中。
