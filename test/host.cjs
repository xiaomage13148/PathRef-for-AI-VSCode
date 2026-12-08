const vscode = require('vscode');
const assert = require('node:assert/strict');
const {writeFileSync, mkdirSync} = require('node:fs');
const {join} = require('node:path');
const {absolutePath} = require('../out/format');
const {platform} = require('../out/platform');
const {execFileSync} = require('node:child_process');

exports.run = async function () {
    const root = process.env.PATHREF_TEST_FIXTURE;
    assert.ok(root);
    let symbols;
    const {readClipboard, copyNativePath} = platform;
    const nativePick = platform.pick;
    const clipboard = await vscode.env.clipboard.readText();
    const nativeWrite = platform.writeClipboard;
    let captured;
    await nativeWrite('pathref-test-probe');
    const hasNativeClipboard = (await vscode.env.clipboard.readText()) === 'pathref-test-probe';
    if (!hasNativeClipboard) {
        console.log('System clipboard unavailable; capturing clipboard output for this run.');
        platform.writeClipboard = async text => {
            captured = text;
        };
    }
    try {
        const cfg = vscode.workspace.getConfiguration('pathref');
        await cfg.update('wrapStart', false, true);
        await cfg.update('wrapEnd', false, true);
        const file = join(root, 'example.pathreftest');
        const src = join(root, 'src');
        mkdirSync(src);
        writeFileSync(join(src, 'one.txt'), 'hello');
        writeFileSync(file, '// first\n// second\n// third\n// fourth\n');
        const doc = await vscode.workspace.openTextDocument(file);
        const editor = await vscode.window.showTextDocument(doc);
        const p = (line, col = 0) => new vscode.Position(line, col);
        const range = (a, b) => new vscode.Range(p(a), p(b));
        const absolute = absolutePath(file);
        const copy = async (command, ...args) => {
            await vscode.commands.executeCommand(command, ...args);
            return hasNativeClipboard ? vscode.env.clipboard.readText() : captured;
        };
        editor.selection = new vscode.Selection(p(1), p(3));
        assert.equal(await copy('pathref.copy'), `${absolute} L2-L3`);
        assert.equal(await copy('pathref.copyPath'), `${absolute} L2-L3`);
        assert.equal(await copy('pathref.copyWslPath'), `${absolutePath(file, false, true)} L2-L3`);
        await editor.edit(builder => builder.insert(p(0), '// added and unsaved\n'));
        assert.equal(doc.isDirty, true);
        editor.selection = new vscode.Selection(p(3), p(3));
        assert.equal(await copy('pathref.copyAnchor'), `${absolute} L4`);
        await cfg.update('includeSingleLineSelection', true, true);
        editor.selection = new vscode.Selection(p(0), p(1));
        assert.equal(await copy('pathref.copyPath'), `${absolute} L1 // added and unsaved`);
        editor.selection = new vscode.Selection(p(2), p(2));
        symbols = vscode.languages.registerDocumentSymbolProvider({scheme: 'file', pattern: '**/*.pathreftest'}, {
            provideDocumentSymbols() {
                const cls = new vscode.DocumentSymbol('Example', '', vscode.SymbolKind.Class, range(0, 4), range(0, 0));
                cls.children.push(new vscode.DocumentSymbol('run', '', vscode.SymbolKind.Method, range(1, 4), range(1, 1)));
                return [cls];
            },
        });
        assert.equal(await copy('pathref.copyAnchor'), `${absolute} Example.run L2-L4`);
        assert.equal(await copy('pathref.copyContext'), `path: ${absolute}\nclass: Example\nmethod: run\nlines: 2-4`);
        const uri = vscode.Uri.file(file);
        const dirUri = vscode.Uri.file(src);
        assert.equal(await copy('pathref.explorer.path', uri, [uri, dirUri]), `${absolute}\n${absolutePath(src, true)}`);
        assert.equal(await copy('pathref.explorer.tree', dirUri, [dirUri]), `${absolutePath(src, true)}\n└─ one.txt`);
        assert.equal(await copy('pathref.explorer.tree', uri, [uri, dirUri]), `${absolutePath(root, true)}\n├─ src/\n└─ example.pathreftest`);
        let shortcutClipboard = 'previous clipboard contents';
        platform.readClipboard = async () => shortcutClipboard;
        platform.writeClipboard = async text => { shortcutClipboard = text; };
        platform.copyNativePath = async () => { shortcutClipboard = [file, src].join('\r\n'); };
        // The editor remains open; the shortcut uses only the native Explorer result, not its anchor.
        await cfg.update('wrapper', '，', true);
        await cfg.update('wrapEnd', true, true);
        await vscode.commands.executeCommand('pathref.explorer.shortcut.path');
        assert.equal(shortcutClipboard, `${absolute}，\n${absolutePath(src, true)}，`);
        await cfg.update('wrapEnd', false, true);
        await vscode.commands.executeCommand('pathref.explorer.shortcut.wsl');
        assert.equal(shortcutClipboard, `${absolutePath(file, false, true)}\n${absolutePath(src, true, true)}`);
        const beforeEmpty = shortcutClipboard;
        platform.copyNativePath = async fallback => { shortcutClipboard = fallback; };
        await vscode.commands.executeCommand('pathref.explorer.shortcut.path');
        assert.equal(shortcutClipboard, beforeEmpty);
        platform.readClipboard = readClipboard;
        platform.writeClipboard = hasNativeClipboard ? nativeWrite : async text => { captured = text; };
        platform.copyNativePath = copyNativePath;
        if (hasNativeClipboard) {
            for (const [item, expected] of [[dirUri, absolutePath(src, true)], [uri, absolute]]) {
                // The built-in reveal command selects an actual Explorer row and focuses the tree.
                await vscode.commands.executeCommand('revealInExplorer', item);
                assert.equal(await copy('pathref.explorer.shortcut.path'), expected);
            }
            await vscode.commands.executeCommand('revealInExplorer', dirUri);
            await vscode.commands.executeCommand('list.collapseAllToFocus');
            await vscode.commands.executeCommand('list.expandSelectionDown');
            const mixed = await copy('pathref.explorer.shortcut.path');
            assert.deepEqual(mixed.split('\n').sort(), [absolutePath(src, true), absolute].sort());
            const wslMixed = await copy('pathref.explorer.shortcut.wsl');
            assert.deepEqual(wslMixed.split('\n').sort(), [absolutePath(src, true, true), absolutePath(file, false, true)].sort());
            await vscode.window.showTextDocument(doc);
            await vscode.env.clipboard.writeText('keep when Explorer is not focused');
            assert.equal(await copy('pathref.explorer.shortcut.path'), 'keep when Explorer is not focused');
            console.log('PathRef native Explorer clipboard bridge passed: files, folders, mixed multi-selection, WSL formatting, and no tree focus.');
        }
        const gitEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
        const git = (...args) => execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'user.name=PathRef Test',
            '-c', 'user.email=pathref@example.test', ...args], {
            cwd: root,
            env: gitEnv,
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'pipe']
        }).trim();
        git('init', '-q');
        git('add', 'src');
        git('commit', '-qm', 'First revision');
        const sha = git('rev-parse', 'HEAD');
        platform.pick = async (items, options) => options.canPickMany ? items : items[0];
        assert.equal(await copy('pathref.copyGitRevision'), `${absolutePath(root, true)} -> ${sha}`);
        assert.match(await copy('pathref.copyGitInfo'), new RegExp(`^commit: ${sha}`));
        const files = await copy('pathref.copyGitFiles');
        assert.equal(files, `revision=${sha} file=${absolutePath(src, true)}one.txt status=A`);
        platform.pick = async () => undefined;
        assert.equal(await copy('pathref.copyGitRevision'), files);
        console.log('PathRef VS Code host passed: activation, editor symbols and selections, Explorer command arguments, Git commands.');
    } finally {
        symbols?.dispose();
        platform.pick = nativePick;
        platform.readClipboard = readClipboard;
        platform.copyNativePath = copyNativePath;
        platform.writeClipboard = nativeWrite;
        await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
        if (hasNativeClipboard) {
            await vscode.env.clipboard.writeText(clipboard);
        } else {
            platform.writeClipboard = nativeWrite;
        }
        // The runner cleans up after VS Code releases its Git and file watcher handles.
    }
};
