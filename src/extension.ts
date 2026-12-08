import * as vscode from 'vscode';
import {absolutePath, wrapOutput} from './format';
import type {Action} from './editor';
import {editorText, filesystemUri} from './editor';
import {directoryTree, selectionTree} from './tree';
import type {Change, Commit} from './git';
import {changedFiles, gitFilesText, gitInfoText, gitRoot, listCommits, revisionText} from './git';
import {platform} from './platform';
import {copyExplorerShortcut} from './explorerShortcut';

interface BuiltinGit {
    getAPI(version: 1): { repositories: { rootUri: vscode.Uri }[] };
}

interface CommitPick extends vscode.QuickPickItem {
    commit: Commit
}

interface FilePick extends vscode.QuickPickItem {
    change: Change
}

const zh = () => vscode.env.language.toLowerCase().startsWith('zh');
const tr = (en: string, cn: string) => zh() ? cn : en;
const config = () => vscode.workspace.getConfiguration('pathref');
const setting = (name: string, fallback: number, min: number, max: number) =>
    Math.min(max, Math.max(min, Math.trunc(config().get<number>(name, fallback)) || fallback));

async function copy(text: string): Promise<void> {
    if (!text) {
        return;
    }
    const prefs = config();
    await platform.writeClipboard(wrapOutput(text, prefs.get('wrapStart', true), prefs.get('wrapEnd', true),
        prefs.get('wrapper', ''), vscode.env.language));
    if (prefs.get('showNotification', true)) {
        vscode.window.setStatusBarMessage(tr('PathRef: Copied to clipboard', 'PathRef：已复制到剪贴板'), 2500);
    }
}

async function fromEditor(action: Action, target?: vscode.Uri): Promise<void> {
    const editor = vscode.window.activeTextEditor;
    // Do not copy an unrelated editor's cursor when the menu was opened on a different resource.
    if (!editor || !filesystemUri(editor.document.uri) || (target instanceof vscode.Uri && target.toString() !== editor.document.uri.toString())) {
        void vscode.window.showWarningMessage(tr('PathRef: Open a saved file first.', 'PathRef：请先打开一个有实际路径的文件。'));
        return;
    }
    await copy(await editorText(editor, action, config().get('includeSingleLineSelection', false)));
}

async function fromExplorer(mode: 'path' | 'tree' | 'wsl', resource?: vscode.Uri, selection?: readonly vscode.Uri[]): Promise<void> {
    const uris = [...new Map((Array.isArray(selection) && selection.length ? selection : [resource])
        .filter((uri): uri is vscode.Uri => uri instanceof vscode.Uri && filesystemUri(uri))
        .map(uri => [uri.toString(), uri])).values()];
    if (!uris.length) {
        return;
    }
    const entries = await Promise.all(uris.map(async uri => {
        const {type} = await vscode.workspace.fs.stat(uri);
        const directory = Boolean(type & vscode.FileType.Directory);
        return {
            uri,
            directory,
            symlink: Boolean(type & vscode.FileType.SymbolicLink),
            path: absolutePath(uri.fsPath, directory, mode === 'wsl')
        };
    }));
    if (mode !== 'tree') {
        return copy(entries.map(entry => entry.path).join('\n'));
    }
    const limit = setting('treeMaxNodes', 50, 1, 500);
    const [first] = entries;
    if (entries.length === 1 && first.directory && !first.symlink) {
        const text = await directoryTree(first.uri, first.path, {depth: setting('treeDepth', 2, 1, 8), limit},
            async dir => (await vscode.workspace.fs.readDirectory(dir)).map(([name, type]) => ({
                name,
                directory: Boolean(type & vscode.FileType.Directory),
                symlink: Boolean(type & vscode.FileType.SymbolicLink),
            })), vscode.Uri.joinPath);
        return copy(text);
    }
    await copy(selectionTree(entries, limit));
}

let explorerShortcutRunning = false;

async function fromExplorerShortcut(wsl: boolean): Promise<void> {
    if (explorerShortcutRunning || vscode.env.remoteName || !vscode.workspace.workspaceFolders?.length) {
        return;
    }
    explorerShortcutRunning = true;
    try {
        const result = await copyExplorerShortcut(platform, wsl, async path => {
            const uri = vscode.Uri.file(path);
            if (!vscode.workspace.getWorkspaceFolder(uri)) {
                throw new Error('VS Code did not copy a path inside this workspace.');
            }
            return Boolean((await vscode.workspace.fs.stat(uri)).type & vscode.FileType.Directory);
        }, copy);
        if (result === 'unavailable') {
            void vscode.window.showWarningMessage(tr('PathRef: Select a file or folder in Explorer, or use its context menu.',
                'PathRef：请在资源管理器选中文件或目录，或使用右键菜单。'));
        }
    } finally {
        explorerShortcutRunning = false;
    }
}

async function repositoryRoots(): Promise<string[]> {
    const folders = (vscode.workspace.workspaceFolders ?? []).map(item => item.uri);
    const editorUri = vscode.window.activeTextEditor?.document.uri;
    const extension = vscode.extensions.getExtension<BuiltinGit>('vscode.git');
    // The built-in extension supplies open nested repos and worktrees; CLI also handles single-folder workspaces and standalone files.
    let detected: vscode.Uri[] = [];
    if (extension) {
        try {
            detected = (await extension.activate()).getAPI(1).repositories.map(item => item.rootUri);
        } catch { /* Git features can still use the CLI. */
        }
    }
    const candidates = [...detected, ...folders, ...(editorUri && filesystemUri(editorUri) ? [vscode.Uri.joinPath(editorUri, '..')] : [])];
    const dirs = [...new Set(candidates.filter(filesystemUri).map(uri => uri.fsPath))];
    const roots = await Promise.all(dirs.map(gitRoot));
    return [...new Set(roots.filter((r): r is string => Boolean(r)).map(root => absolutePath(root)))];
}

async function fromGit(mode: 'revision' | 'info' | 'files'): Promise<void> {
    if (!vscode.workspace.isTrusted) {
        void vscode.window.showWarningMessage(tr('PathRef: Git commands require a trusted workspace.', 'PathRef：Git 命令仅在受信任的工作区可用。'));
        return;
    }
    const commits = await vscode.window.withProgress({
        location: vscode.ProgressLocation.Window,
        title: tr('PathRef: Reading Git history', 'PathRef：正在读取 Git 历史')
    }, async () => {
        const roots = await repositoryRoots();
        const limit = setting('gitMaxCommitsPerRepo', 100, 10, 500);
        return (await Promise.all(roots.map(root => listCommits(root, limit)))).flat();
    });
    if (!commits.length) {
        void vscode.window.showInformationMessage(tr('PathRef: No Git commits found in the open repositories.', 'PathRef：当前打开的仓库没有可选提交。'));
        return;
    }
    const items: CommitPick[] = commits.map(commit => ({
        label: commit.subject || commit.short,
        description: `${commit.short}  ${commit.time.slice(0, 10)}`,
        detail: `${absolutePath(commit.root, true)}  ${commit.hash}`,
        commit
    }));
    const options = {
        title: tr('PathRef: Select Git commits', 'PathRef：选择 Git 提交'),
        matchOnDescription: true,
        matchOnDetail: true,
        placeHolder: tr('Search by subject, repository or SHA', '按提交标题、仓库路径或 SHA 搜索')
    };
    if (mode === 'files') {
        const selected = await platform.pick(items, options);
        if (!selected) {
            return;
        }
        const changes = await changedFiles(selected.commit);
        if (!changes.length) {
            void vscode.window.showInformationMessage(tr('PathRef: No changed files in this commit.', 'PathRef：该提交没有变更文件。'));
            return;
        }
        const files: FilePick[] = changes.map(change => ({
            label: `${change.status} ${change.file}`,
            description: change.from,
            change
        }));
        const picked = await platform.pick(files, {
            canPickMany: true, matchOnDescription: true,
            title: tr(`PathRef: Select changed files (${selected.commit.short})`, `PathRef：选择变更文件（${selected.commit.short}）`)
        });
        if (picked?.length) {
            await copy(gitFilesText(selected.commit, picked.map(item => item.change)));
        }
        return;
    }
    const picked = await platform.pick(items, {...options, canPickMany: true});
    if (!picked?.length) {
        return;
    }
    if (mode === 'revision') {
        return copy(revisionText(picked.map(item => item.commit)));
    }
    const blocks: string[] = [];
    for (const {commit} of picked) {
        blocks.push(gitInfoText(commit, await changedFiles(commit)));
    }
    await copy(blocks.join('\n\n'));
}

export function activate(context: vscode.ExtensionContext): void {
    const output = vscode.window.createOutputChannel('PathRef for AI');
    context.subscriptions.push(output);

    function register(name: string, run: (first?: vscode.Uri, second?: readonly vscode.Uri[]) => Promise<void>) {
        context.subscriptions.push(vscode.commands.registerCommand(`pathref.${name}`, async (first, second) => {
            try {
                await run(first, second);
            } catch (error) {
                output.appendLine(String(error));
                const missingGit = (error as NodeJS.ErrnoException).code === 'ENOENT' && name.startsWith('copyGit');
                void vscode.window.showErrorMessage(missingGit
                    ? tr('PathRef: Git was not found in PATH.', 'PathRef：PATH 中找不到 Git。')
                    : tr('PathRef: Could not copy. See the PathRef for AI output channel.', 'PathRef：复制失败，详情请查看 PathRef for AI 输出频道。'));
            }
        }));
    }

    register('copy', uri => {
        const action = config().get<string>('defaultAction', 'anchor');
        return fromEditor(action === 'path' || action === 'context' ? action : 'anchor', uri);
    });
    register('copyPath', uri => fromEditor('path', uri));
    register('copyAnchor', uri => fromEditor('anchor', uri));
    register('copyContext', uri => fromEditor('context', uri));
    register('copyWslPath', uri => fromEditor('wsl', uri));
    register('explorer.path', (uri, selection) => fromExplorer('path', uri, selection));
    register('explorer.wsl', (uri, selection) => fromExplorer('wsl', uri, selection));
    register('explorer.shortcut.path', () => fromExplorerShortcut(false));
    register('explorer.shortcut.wsl', () => fromExplorerShortcut(true));
    register('explorer.tree', (uri, selection) => fromExplorer('tree', uri, selection));
    register('copyGitRevision', () => fromGit('revision'));
    register('copyGitInfo', () => fromGit('info'));
    register('copyGitFiles', () => fromGit('files'));
}
