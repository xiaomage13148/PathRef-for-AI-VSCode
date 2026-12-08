import {commands, env, Uri, window} from 'vscode';

// Keep external effects behind a small boundary so the extension host tests can run without a desktop clipboard or manual input.
export const platform = {
    writeClipboard: (text: string) => env.clipboard.writeText(text),
    readClipboard: () => env.clipboard.readText(),
    copyNativePath: (fallback: string) => commands.executeCommand<void>('copyFilePath', Uri.file(fallback)),
    pick: window.showQuickPick,
};
