export interface Point {
    line: number;
    character: number
}

export interface Lines {
    first: number;
    last: number
}

export interface Anchor {
    path: string;
    lines: Lines;
    container?: string;
    symbol?: string;
    method?: boolean;
}

export function absolutePath(raw: string, directory = false, wsl = false): string {
    const normalized = raw.replace(/\\/g, '/').replace(/^([a-z]):\//i, (_, d: string) => `${d.toUpperCase()}:/`);
    const converted = wsl ? normalized.replace(/^([A-Z]):\//, (_, d: string) => `/mnt/${d.toLowerCase()}/`) : normalized;
    return directory && !converted.endsWith('/') ? `${converted}/` : converted;
}

export function lineRange(start: Point, end: Point): Lines {
    return {
        first: start.line + 1,
        last: end.line + 1 - Number(end.line > start.line && end.character === 0),
    };
}

export function lineLabel({first, last}: Lines): string {
    return first === last ? `L${first}` : `L${first}-L${last}`;
}

export function anchorText(anchor: Anchor): string {
    const symbol = [anchor.container, anchor.symbol].filter(Boolean).join('.');
    return [anchor.path, symbol, lineLabel(anchor.lines)].filter(Boolean).join(' ');
}

export function contextText({path, container, symbol, method, lines}: Anchor): string {
    return [
        `path: ${path}`,
        container && `class: ${container}`,
        symbol && `${method ? 'method' : 'symbol'}: ${symbol}`,
        `lines: ${lines.first === lines.last ? lines.first : `${lines.first}-${lines.last}`}`,
    ].filter(Boolean).join('\n');
}

export function wrapOutput(text: string, start: boolean, end: boolean, wrapper: string, language: string): string {
    const token = wrapper.trim() ? wrapper.replace(/[\r\n]/g, '') : (language.toLowerCase().startsWith('zh') ? '，' : ',');
    return text.split('\n').map(line => line.trim()
        ? `${start ? token : ''}${line}${end ? token : ''}` : line).join('\n');
}
