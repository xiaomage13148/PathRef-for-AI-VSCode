import {randomUUID} from 'node:crypto';
import {homedir} from 'node:os';
import {isAbsolute, join} from 'node:path';
import {absolutePath} from './format';

interface Clipboard {
    readClipboard(): Thenable<string>;
    writeClipboard(text: string): Thenable<void>;
    copyNativePath(fallback: string): Thenable<void>;
}

export type ShortcutResult = 'copied' | 'unavailable' | 'interrupted';

function nativePaths(text: string): string[] | undefined {
    if (!text) {
        return undefined;
    }
    const paths = text.split(/\r?\n/).map(path => path === '~' ? homedir() : path.startsWith('~/') ? join(homedir(), path.slice(2)) : path);
    // On Windows, reject drive-relative and bare rooted paths (e.g. \src).
    const isFullPath = process.platform === 'win32'
        ? (path: string) => /^(?:[a-z]:[\\/]|[\\/]{2}[^\\/]+[\\/][^\\/]+)/i.test(path)
        : isAbsolute;
    return paths.every(path => !path.includes('\0') && isFullPath(path)) ? paths : undefined;
}

// The native command publishes Explorer selections to the clipboard; it doesn't return URIs.
// Give it a unique explicit fallback so an empty or lost tree focus cannot target the active editor.
export async function copyExplorerShortcut(
    clipboard: Clipboard, wsl: boolean,
    isSelectedDirectory: (path: string) => Thenable<boolean>,
    copy: (text: string) => Thenable<void>,
): Promise<ShortcutResult> {
    const token = `.pathref-no-explorer-selection-${randomUUID()}`;
    const fallback = join(homedir(), token);
    const previous = await clipboard.readClipboard();
    let ours = token;
    let copied = false;
    try {
        await clipboard.writeClipboard(token);
        if (await clipboard.readClipboard() !== token) {
            return 'unavailable';
        }
        await clipboard.copyNativePath(fallback);
        ours = await clipboard.readClipboard();
        if (ours === token || ours.includes(token)) {
            return 'unavailable';
        }
        const paths = nativePaths(ours);
        if (!paths) {
            // The built-in command only writes path labels. Don't replace unrelated text copied concurrently.
            return 'interrupted';
        }
        const formatted = await Promise.all(paths.map(async path => absolutePath(path, await isSelectedDirectory(path), wsl)));
        if (await clipboard.readClipboard() !== ours) {
            return 'interrupted';
        }
        await copy([...new Set(formatted)].join('\n'));
        copied = true;
        return 'copied';
    } finally {
        if (!copied && (ours === token || ours.includes(token)) && await clipboard.readClipboard() === ours) {
            await clipboard.writeClipboard(previous);
        }
    }
}
