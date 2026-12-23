# PathRef for AI

**在 VS Code 里复制「文件在哪、代码在哪一行、改动在哪个提交」，直接粘贴给 AI。** 不必手写绝对路径、数行号或查提交 ID。扩展只把引用写入剪贴板，不会自动发送给 AI。

## 安装后，先试这两步

1. 在 VS Code 桌面版（1.100+）的扩展视图搜索 `PathRef for AI`，安装发布者为 `xiaomage13148` 的扩展。也可以运行 `code --install-extension xiaomage13148.pathref-for-ai`。
2. 打开一个有实际路径的文件，选中几行代码，按 **`Alt+P`**，然后粘贴到 AI 对话。你会得到类似 `D:/work/demo/src/AuthService.ts AuthService.login L42-L48` 的引用。

下面的示例为了便于阅读，省略了默认添加在每行两端的逗号。想直接复制无逗号的结果，请看[输出设置](#输出设置)。

## 1. 告诉 AI 看哪段代码

- **复制当前选区**：在编辑器中选中代码，按 **`Alt+P`**。默认输出绝对路径、能识别到的符号名和选区行号，不附带代码正文。
- **复制整个方法的位置**：不选代码，把光标放在方法内再按 **`Alt+P`**。能识别到方法时使用方法的行范围；找不到符号时仍会输出路径和光标行号。
- **换一种格式**：编辑器右键 **PathRef for AI**，可单独选择「复制 AI 路径」「复制 AI 锚点」或「复制 AI 上下文」。上下文适合粘贴到多行提示词：

  ```text
  path: D:/work/demo/src/AuthService.ts
  class: AuthService
  method: login
  lines: 42-48
  ```

符号名由对应的语言扩展提供，不保证包含完整方法签名。行号以编辑器当前内容为准；如果 AI 要从磁盘读取该文件，建议先保存。

## 2. 一次复制多个文件，或让 AI 看目录结构

在 VS Code 左侧**资源管理器（文件树）**中选中文件或文件夹。按住 `Ctrl`（macOS 用 `Cmd`）可点选多项，也可按住 `Shift` 选中一段。

| 想复制什么 | 怎么操作 |
| --- | --- |
| 文件或文件夹的绝对路径 | 按 **`Alt+P`**，或右键 **PathRef for AI → 复制 AI 路径** |
| 目录树 | 右键 **PathRef for AI → 复制 AI 目录树** |
| WSL 路径 | 按 **`Alt+[`**，或右键 **PathRef for AI → 复制 AI 路径（WSL）** |

复制路径时每项占一行，统一使用 `/`，文件夹末尾保留 `/`。只选一个文件夹复制目录树时，默认展开两层、最多显示 50 个节点，并跳过 `.git`。多选复制目录树时，会把所选项按共同目录整理成树，例如：

```text
D:/work/demo/
├─ src/
│  └─ AuthService.ts
└─ README.md
```

**快捷键看焦点**：`Alt+P` 在编辑器里默认复制代码锚点，在本地工作区的文件树里复制选中路径。远程工作区（如 Remote–WSL、SSH）的文件树请使用右键菜单。

**把路径交给 WSL 里的 AI 工具**：例如 `D:/work/demo/src/AuthService.ts` 会转换成 `/mnt/d/work/demo/src/AuthService.ts`。编辑器里也能用 `Alt+[`，有选区时会附带行号。转换使用 WSL 默认的 `/mnt/<盘符>/` 规则，不探测自定义挂载点；已有的 Linux 路径不做盘符转换。

## 3. 让 AI 查看某个 Git 提交

打开**命令面板**（`F1`），搜索 `PathRef`，然后按用途选择命令：

| 命令（中文 / 英文） | 怎么选、会复制什么 |
| --- | --- |
| 复制 Git 修订号 / Copy Git Revision | 可多选提交。每行输出一条「该提交实际所属的仓库根目录 → 完整 SHA」，适合直接让 AI 查看某次改动。 |
| 复制 Git 提交详情 / Copy Git Info | 可多选提交。复制提交标题、作者、时间和变更文件等摘要，不包含完整 diff。 |
| 复制 Git 变更文件 / Copy Git Changed Files | 先选一条提交，再选择一个或多个变更文件。输出提交 SHA、文件绝对路径和变更状态。 |

```text
D:/work/demo/ -> 0123456789abcdef0123456789abcdef01234567
revision=0123456789abcdef0123456789abcdef01234567 file=D:/work/demo/src/AuthService.ts status=M
```

在扩展弹出的列表中，可以按提交标题、仓库路径或 SHA 搜索。它不读取 VS Code 内置 Source Control Graph 的选区。Git 命令需要受信任的工作区，并且扩展运行所在的环境能从 `PATH` 找到 `git`；只读取本地 Git 记录，不会拉取或推送。

## 输出设置

在 VS Code 设置（`Ctrl+,`，macOS 为 `Cmd+,`）中搜索 `pathref`：

| 设置 | 用途 |
| --- | --- |
| `pathref.defaultAction` | 修改编辑器里 `Alt+P` 的默认结果：`anchor`（锚点，默认）、`context`（多行上下文）或 `path`（路径，有选区时带行号）。不影响左侧文件树的快捷键。 |
| `pathref.wrapStart` / `pathref.wrapEnd` | 分别控制每行开头和末尾的包裹符。默认两端都开启：中文界面用 `，`，其他界面用 `,`。只想要原始路径或引用，就把两项都关闭。 |
| `pathref.wrapper` | 自定义包裹符，例如反引号。留空时跟随界面语言。 |
| `pathref.includeSingleLineSelection` | 默认关闭。开启后，复制「路径」或「WSL 路径」时可附带单行选中的文字；多行选区仍只附带行号。 |
| `pathref.treeDepth` / `pathref.treeMaxNodes` | 调整单目录的展开深度和目录树显示的节点上限。 |
| `pathref.gitMaxCommitsPerRepo` | 调整 Git 列表每个仓库最多加载的可达提交数，默认 100。 |

快捷键不方便或有冲突时，在 VS Code 的「键盘快捷方式」中搜索 `PathRef` 即可修改；也可以直接从右键菜单操作。

## 本地构建

```bash
npm ci
npm test
npm run package
```

用 VS Code 打开源码后按 `F5` 启动扩展开发宿主。运行 `npm run test:host` 可执行宿主测试；设置 `VSCODE_EXECUTABLE_PATH` 能指定本机的 VS Code。许可证：MIT。
