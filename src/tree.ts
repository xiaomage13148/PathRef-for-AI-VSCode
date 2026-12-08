export interface PathEntry {
    path: string;
    directory: boolean
}

export interface Child {
    name: string;
    directory: boolean;
    symlink?: boolean
}

interface Node extends Child {
    children: Map<string, Node>
}

interface Segmented extends PathEntry {
    root: string;
    segments: string[]
}

const omitted = '... (+more omitted)';

function order(a: Child, b: Child): number {
    return Number(b.directory) - Number(a.directory) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
}

function split(entry: PathEntry): Segmented {
    const root = entry.path.match(/^(?:[A-Z]:\/|\/\/[^/]+\/[^/]+(?:\/|$)|\/)/i)?.[0] ?? '';
    return {
        ...entry,
        root: root.endsWith('/') ? root : `${root}/`,
        segments: entry.path.slice(root.length).split('/').filter(Boolean)
    };
}

function prefixOf(prefix: string[], parts: string[]): boolean {
    return prefix.length <= parts.length && prefix.every((part, index) => part === parts[index]);
}

function render(header: string, children: Node[], limit: number): string {
    const lines = [header];
    let count = 0;

    function visit(group: Node[], indent: string): boolean {
        return group.every((node, index) => {
            if (count >= limit) {
                return false;
            }
            count++;
            const last = index === group.length - 1;
            lines.push(`${indent}${last ? '└─ ' : '├─ '}${node.name}${node.directory ? '/' : ''}`);
            return visit([...node.children.values()].sort(order), indent + (last ? '   ' : '│  '));
        });
    }

    if (!visit(children.sort(order), '')) {
        lines.push(omitted);
    }
    return lines.join('\n');
}

export function selectionTree(entries: PathEntry[], limit: number): string {
    const groups = new Map<string, Segmented[]>();
    for (const entry of new Map(entries.map(item => [item.path, item])).values()) {
        const part = split(entry);
        if (!groups.has(part.root)) {
            groups.set(part.root, []);
        }
        groups.get(part.root)!.push(part);
    }
    const blocks: string[] = [];
    let remaining = limit;
    for (const [root, group] of [...groups].sort(([a], [b]) => a.localeCompare(b))) {
        if (remaining <= 0) {
            blocks.push(omitted);
            break;
        }
        const kept: Segmented[] = [];
        for (const item of group.sort((a, b) => a.segments.length - b.segments.length)) {
            if (!kept.some(parent => parent.directory && prefixOf(parent.segments, item.segments))) {
                kept.push(item);
            }
        }
        const prefix = kept[0].segments.slice(0, kept[0].directory ? undefined : -1);
        for (const item of kept) {
            const directory = item.directory ? item.segments : item.segments.slice(0, -1);
            while (!prefixOf(prefix, directory)) {
                prefix.pop();
            }
        }
        const nodes = new Map<string, Node>();
        for (const item of kept) {
            let current = nodes;
            const relative = item.segments.slice(prefix.length);
            relative.forEach((name, i) => {
                if (!current.has(name)) {
                    current.set(name, {
                        name,
                        directory: i < relative.length - 1 || item.directory,
                        children: new Map()
                    });
                }
                current = current.get(name)!.children;
            });
        }
        const block = render(root + (prefix.length ? `${prefix.join('/')}/` : ''), [...nodes.values()], remaining);
        blocks.push(block);
        remaining -= block.split('\n').length - 1;
        if (block.endsWith(`\n${omitted}`)) {
            break;
        }
    }
    return blocks.join('\n\n');
}

export async function directoryTree<T>(
    root: T, header: string, options: { depth: number; limit: number },
    read: (dir: T) => Promise<Child[]>, join: (dir: T, name: string) => T,
): Promise<string> {
    let remaining = options.limit;
    let truncated = false;

    async function scan(dir: T, depth: number): Promise<Map<string, Node>> {
        const result = new Map<string, Node>();
        const entries = (await read(dir)).filter(item => item.name !== '.git').sort(order);
        if (depth > options.depth) {
            truncated ||= entries.length > 0;
            return result;
        }
        for (const child of entries) {
            if (remaining <= 0) {
                truncated = true;
                break;
            }
            remaining--;
            result.set(child.name, {
                ...child,
                children: child.directory && !child.symlink ? await scan(join(dir, child.name), depth + 1) : new Map(),
            });
        }
        return result;
    }

    const children = await scan(root, 1);
    return render(header, [...children.values()], options.limit) + (truncated ? `\n${omitted}` : '');
}
