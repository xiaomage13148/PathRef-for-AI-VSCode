import {env, window} from 'vscode';

// Keep external effects behind a small boundary so the extension host tests can run without a desktop clipboard or manual input.
export const platform = {
    writeClipboard: (text: string) => env.clipboard.writeText(text),
    pick: window.showQuickPick,
};
