import {execFile} from 'node:child_process';
import {absolutePath} from './format';

export interface Commit {
    root: string;
    hash: string;
    short: string;
    parents: string[];
    author: string;
    time: string;
    refs: string;
    subject: string;
}

export interface Change {
    status: string;
    file: string;
    from?: string
}

function git(cwd: string, args: string[]): Promise<string> {
    // A VS Code launch shell can pass Git overrides (including empty config values that
    // Electron drops on Windows). Use the selected cwd, not a parent process's Git context.
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !(
        /^GIT_(?:CONFIG_COUNT|CONFIG_KEY_\d+|CONFIG_VALUE_\d+|CONFIG_PARAMETERS|DIR|WORK_TREE|COMMON_DIR|INDEX_FILE|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|NAMESPACE|PREFIX)$/i.test(key)
    )));
    env.GIT_TERMINAL_PROMPT = '0';
    env.LC_ALL = 'C';
    return new Promise((resolve, reject) => {
        execFile('git', ['--no-pager', '--no-optional-locks', '-c', 'i18n.logOutputEncoding=utf-8', ...args], {
            cwd, env, encoding: 'utf8', timeout: 10_000, maxBuffer: 12 * 1024 * 1024, windowsHide: true,
        }, (error, stdout, stderr) => error ? reject(Object.assign(error, {stderr})) : resolve(stdout));
    });
}

export async function gitRoot(cwd: string): Promise<string | undefined> {
    try {
        return (await git(cwd, ['rev-parse', '--show-toplevel'])).replace(/\r?\n$/, '') || undefined;
    } catch (error) {
        if (/not a git repository/i.test((error as { stderr?: string }).stderr ?? '')) {
            return undefined;
        }
        throw error;
    }
}

export async function listCommits(root: string, limit: number): Promise<Commit[]> {
    const output = await git(root, ['log', '--all', '-z', '--decorate=short', '-n', String(limit),
        '--format=%H%x00%h%x00%P%x00%an <%ae>%x00%ai%x00%D%x00%s']);
    const fields = output.split('\0');
    const result: Commit[] = [];
    for (let i = 0; i + 6 < fields.length; i += 7) {
        const [hash, short, parents, author, time, refs, subject] = fields.slice(i, i + 7);
        invariantHash(hash);
        result.push({root, hash, short, parents: parents.split(' ').filter(Boolean), author, time, refs, subject});
    }
    return result;
}

function invariantHash(hash: string): void {
    if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(hash)) {
        throw new Error('Invalid full Git commit ID.');
    }
}

export async function changedFiles(commit: Commit): Promise<Change[]> {
    invariantHash(commit.hash);
    const [parent] = commit.parents;
    if (parent) {
        invariantHash(parent);
    }
    const output = await git(commit.root, ['diff-tree', '-r', '--root', '--no-commit-id', '--name-status', '-z',
        '--no-ext-diff', '--no-textconv', '--find-renames', ...(parent ? [parent, commit.hash] : [commit.hash]), '--']);
    const fields = output.split('\0');
    const result: Change[] = [];
    for (let i = 0; i < fields.length && fields[i];) {
        const status = fields[i++][0];
        const path = fields[i++];
        const rename = status === 'R' || status === 'C';
        const file = rename ? fields[i++] : path;
        if (!file || !path) {
            throw new Error('Could not parse Git file changes.');
        }
        result.push({status, file, ...(rename ? {from: path} : {})});
    }
    return result;
}

export function revisionText(commits: Commit[]): string {
    return commits.map(commit => `${absolutePath(commit.root, true)} -> ${commit.hash}`).join('\n');
}

export function gitInfoText(commit: Commit, changes: Change[]): string {
    const root = absolutePath(commit.root, true);
    return [`commit: ${commit.hash}`, `short: ${commit.short}`, `author: ${commit.author}`, `time: ${commit.time}`,
        `subject: ${commit.subject}`, ...(commit.refs ? [`refs: ${commit.refs}`] : []), `root: ${root}`, 'files:',
        ...changes.slice(0, 50).map(change => `- ${change.status} ${change.from ? `${root}${change.from} -> ` : ''}${root}${change.file}`),
        ...(changes.length === 0 ? ['- (none)'] : []), ...(changes.length > 50 ? [`- ... +${changes.length - 50} more files`] : []),
    ].join('\n');
}

export function gitFilesText(commit: Commit, changes: Change[]): string {
    const root = absolutePath(commit.root, true);
    return changes.map(change => `revision=${commit.hash} file=${root}${change.file} status=${change.status}`).join('\n');
}
