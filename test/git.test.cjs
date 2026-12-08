const test = require('node:test');
const assert = require('node:assert/strict');
const {mkdtempSync, mkdirSync, writeFileSync, rmSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const {execFileSync} = require('node:child_process');
const {gitRoot, listCommits, changedFiles, revisionText, gitInfoText, gitFilesText} = require('../out/git');
const {absolutePath} = require('../out/format');

function git(root, ...args) {
    return execFileSync('git', ['-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false', '-c', 'user.email=pathref@example.test', '-c', 'user.name=PathRef Test', ...args],
        {cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']}).trim();
}

test('reads actual, distinct repository roots and full SHAs, including nested repositories', async t => {
    const root = mkdtempSync(join(tmpdir(), 'PathRef repo '));
    t.after(() => rmSync(root, {recursive: true, force: true}));
    const nested = join(root, 'nested repo');
    mkdirSync(nested);
    const sub = join(nested, 'src');
    mkdirSync(sub);
    git(root, 'init', '-q');
    git(nested, 'init', '-q');
    assert.deepEqual(await listCommits(nested, 50), []);
    writeFileSync(join(root, 'readme'), 'outer');
    git(root, 'add', 'readme');
    git(root, 'commit', '-qm', 'outer commit');
    writeFileSync(join(sub, 'old name.ts'), 'export const a = 1;\n');
    git(nested, 'add', 'src');
    git(nested, 'commit', '-qm', 'create file');
    const original = git(nested, 'rev-parse', 'HEAD');
    git(nested, 'mv', 'src/old name.ts', 'src/new name.ts');
    git(nested, 'commit', '-qm', 'rename file');
    const outer = await gitRoot(root);
    const inner = await gitRoot(sub);
    assert.equal(absolutePath(outer), absolutePath(root));
    assert.equal(absolutePath(inner), absolutePath(nested));
    const [latest, first] = await listCommits(inner, 50);
    const [other] = await listCommits(outer, 50);
    assert.deepEqual(latest.parents, [original]);
    assert.equal(latest.hash, git(nested, 'rev-parse', 'HEAD'));
    assert.equal(first.hash, original);
    assert.deepEqual(await changedFiles(first), [{status: 'A', file: 'src/old name.ts'}]);
    const changes = await changedFiles(latest);
    assert.deepEqual(changes, [{status: 'R', file: 'src/new name.ts', from: 'src/old name.ts'}]);
    assert.equal(revisionText([latest, other]), `${absolutePath(inner, true)} -> ${latest.hash}\n${absolutePath(outer, true)} -> ${other.hash}`);
    assert.equal(gitFilesText(latest, changes), `revision=${latest.hash} file=${absolutePath(inner, true)}src/new name.ts status=R`);
    assert.match(gitInfoText(latest, changes), /- R .*old name\.ts -> .*new name\.ts/);
    git(nested, 'checkout', '--detach', 'HEAD');
    git(nested, 'commit', '--allow-empty', '-qm', 'detached head');
    const detached = git(nested, 'rev-parse', 'HEAD');
    assert.ok((await listCommits(inner, 50)).some(commit => commit.hash === detached));
});
