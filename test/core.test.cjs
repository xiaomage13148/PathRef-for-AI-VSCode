const test = require('node:test');
const assert = require('node:assert/strict');
const {absolutePath, anchorText, contextText, lineRange, wrapOutput} = require('../out/format');
const {directoryTree, selectionTree} = require('../out/tree');

test('Windows, WSL, POSIX, UNC and directory paths', () => {
    assert.equal(absolutePath('d:\\work\\My Project\\中文.ts'), 'D:/work/My Project/中文.ts');
    assert.equal(absolutePath('d:\\work\\My Project', true, true), '/mnt/d/work/My Project/');
    assert.equal(absolutePath('/home/me/work', true, true), '/home/me/work/');
    assert.equal(absolutePath('\\\\server\\share\\src', true), '//server/share/src/');
});

test('selection ending at the beginning of a line excludes that line', () => {
    const lines = lineRange({line: 4, character: 3}, {line: 7, character: 0});
    assert.deepEqual(lines, {first: 5, last: 7});
    assert.equal(anchorText({
        path: 'D:/demo/A.ts',
        lines,
        container: 'Demo',
        symbol: 'run'
    }), 'D:/demo/A.ts Demo.run L5-L7');
    assert.equal(contextText({path: 'D:/demo/A.ts', lines, container: 'Demo', symbol: 'run', method: true}),
        'path: D:/demo/A.ts\nclass: Demo\nmethod: run\nlines: 5-7');
});

test('line wrappers are independent and non-blank only', () => {
    assert.equal(wrapOutput('a\n \nb', true, true, '', 'zh-cn'), '，a，\n \n，b，');
    assert.equal(wrapOutput('a\nb', true, false, '`', 'en'), '`a\n`b');
    assert.equal(wrapOutput('a\nb', false, true, '', 'en'), 'a,\nb,');
    assert.equal(wrapOutput('a\nb', false, false, '', 'en'), 'a\nb');
});

test('multi-selection folds shared prefixes, deduplicates and keeps different drives apart', () => {
    const directory = {path: 'D:/work/src/', directory: true};
    assert.equal(selectionTree([directory, directory, {path: 'D:/work/src/Foo.ts', directory: false},
            {path: 'D:/work/README.md', directory: false}, {path: 'E:/tmp/a.txt', directory: false}], 50),
        'D:/work/\n├─ src/\n└─ README.md\n\nE:/tmp/\n└─ a.txt');
    assert.match(selectionTree([{path: 'D:/work/a', directory: false}, {
        path: 'D:/work/b',
        directory: false
    }], 1), /omitted/);
});

test('directory preview respects depth and node cap and avoids symlink recursion', async () => {
    const fixture = {
        '/demo': [{name: 'src', directory: true}, {name: 'readme', directory: false},
            {name: '.git', directory: true}, {name: 'link', directory: true, symlink: true}],
        '/demo/src': [{name: 'lib', directory: false}],
    };
    const tree = await directoryTree('/demo', '/demo/', {depth: 1, limit: 3},
        async dir => {
            assert.ok(fixture[dir], dir);
            return fixture[dir];
        }, (dir, name) => `${dir}/${name}`);
    assert.equal(tree, '/demo/\n├─ link/\n├─ src/\n└─ readme\n... (+more omitted)');
});

const {copyExplorerShortcut} = require('../out/explorerShortcut');
const {tmpdir} = require('node:os');
const {join} = require('node:path');

function shortcutFixture(nativeCopy, initial = 'previous text') {
    let clipboardText = initial;
    const writeClipboard = async text => { clipboardText = text; };
    return {
        readClipboard: async () => clipboardText,
        writeClipboard,
        copyNativePath: async fallback => nativeCopy(fallback, writeClipboard),
    };
}

test('Explorer shortcut formats single directory and mixed multiple selections', async () => {
    const file = join(tmpdir(), 'demo with spaces', '中文.ts');
    const directory = join(tmpdir(), 'demo with spaces', 'folder');
    for (const paths of [[directory], [file, directory, file]]) {
        const io = shortcutFixture((_, write) => write(paths.join('\r\n')));
        const result = await copyExplorerShortcut(io, true, async path => path === directory, io.writeClipboard);
        assert.equal(result, 'copied');
        assert.equal(await io.readClipboard(), [...new Set(paths)].map(path => absolutePath(path, path === directory, true)).join('\n'));
    }
});

test('Explorer shortcut never uses the active editor: no native write or explicit fallback restores the previous text', async () => {
    for (const nativeCopy of [async () => {}, async (fallback, write) => write(fallback)]) {
        const io = shortcutFixture(nativeCopy);
        const result = await copyExplorerShortcut(io, false, () => assert.fail('no selection should be inspected'),
            () => assert.fail('nothing should be copied'));
        assert.equal(result, 'unavailable');
        assert.equal(await io.readClipboard(), 'previous text');
    }
});

test('Explorer shortcut leaves newer clipboard text untouched during path validation', async () => {
    const file = join(tmpdir(), 'test.txt');
    const io = shortcutFixture((_, write) => write(file));
    const result = await copyExplorerShortcut(io, false, async () => {
        await io.writeClipboard('copied meanwhile');
        return false;
    }, () => assert.fail('new clipboard text should not be replaced'));
    assert.equal(result, 'interrupted');
    assert.equal(await io.readClipboard(), 'copied meanwhile');
});
