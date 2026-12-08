import * as vscode from 'vscode';
import type {Anchor} from './format';
import {absolutePath, anchorText, contextText, lineLabel, lineRange} from './format';

const classes = new Set([vscode.SymbolKind.Class, vscode.SymbolKind.Interface, vscode.SymbolKind.Struct, vscode.SymbolKind.Enum]);
const methods = new Set([vscode.SymbolKind.Function, vscode.SymbolKind.Method, vscode.SymbolKind.Constructor]);
const symbolKinds = new Set([...classes, ...methods, vscode.SymbolKind.Property, vscode.SymbolKind.Field]);

type Symbols = Array<vscode.DocumentSymbol | vscode.SymbolInformation>;
type Match = { name: string; kind: vscode.SymbolKind; range: vscode.Range; container?: string };
export type Action = 'anchor' | 'context' | 'path' | 'wsl';

function findSymbol(symbols: Symbols, span: vscode.Range, uri: vscode.Uri): Match | undefined {
    const results: Match[] = [];

    function visit(items: Symbols, parents: string[]): void {
        for (const item of items) {
            if ('location' in item && item.location.uri.toString() !== uri.toString()) {
                continue;
            }
            const range = 'range' in item ? item.range : item.location.range;
            if (!range.contains(span)) {
                continue;
            }
            if (symbolKinds.has(item.kind)) {
                results.push({
                    name: item.name, kind: item.kind, range, container:
                        parents.join('.') || ('containerName' in item ? item.containerName : undefined)
                });
            }
            if ('children' in item) {
                visit(item.children, classes.has(item.kind) ? [...parents, item.name] : parents);
            }
        }
    }

    visit(symbols, []);
    return results.sort((a, b) => b.range.start.compareTo(a.range.start) || a.range.end.compareTo(b.range.end))[0];
}

async function documentSymbols(uri: vscode.Uri): Promise<Symbols> {
    let timeout: NodeJS.Timeout | undefined;
    try {
        return await Promise.race([
            vscode.commands.executeCommand<Symbols | undefined>('vscode.executeDocumentSymbolProvider', uri).then(items => items ?? []),
            new Promise<Symbols>(resolve => {
                timeout = setTimeout(() => resolve([]), 2500);
            }),
        ]);
    } catch {
        return [];
    } finally {
        clearTimeout(timeout);
    }
}

export function filesystemUri(uri: vscode.Uri): boolean {
    return uri.scheme === 'file' || uri.scheme === 'vscode-remote';
}

export async function editorText(editor: vscode.TextEditor, action: Action, includeSelection: boolean): Promise<string> {
    const {document, selections} = editor;
    const {uri, version} = document;
    const path = absolutePath(uri.fsPath, false, action === 'wsl');
    if (action === 'path' || action === 'wsl') {
        return [...new Set(selections.map(selection => {
            if (selection.isEmpty) {
                return path;
            }
            const lines = lineRange(selection.start, selection.end);
            const text = includeSelection && lines.first === lines.last ? document.getText(selection).replace(/\r?\n$/, '') : '';
            return `${path} ${lineLabel(lines)}${text ? ` ${text}` : ''}`;
        }))].join('\n');
    }
    const symbols = await documentSymbols(uri);
    return [...new Set(selections.map(selection => {
        const start = selection.start;
        // A selection ending at column zero covers the previous line, not the new line.
        const end = selection.end.line > start.line && selection.end.character === 0
            ? document.lineAt(Math.min(selection.end.line - 1, document.lineCount - 1)).range.end : selection.end;
        const symbol = document.version === version ? findSymbol(symbols, new vscode.Range(start, end), uri) : undefined;
        const range = selection.isEmpty ? symbol?.range ?? selection : selection;
        const anchor: Anchor = {path, lines: lineRange(range.start, range.end)};
        if (symbol && classes.has(symbol.kind) && action === 'context') {
            anchor.container = [symbol.container, symbol.name].filter(Boolean).join('.');
        } else if (symbol) {
            anchor.container = symbol.container;
            anchor.symbol = symbol.name;
            anchor.method = methods.has(symbol.kind);
        }
        return action === 'context' ? contextText(anchor) : anchorText(anchor);
    }))].join(action === 'context' ? '\n\n' : '\n');
}
