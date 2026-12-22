import type { DataColumn, GridState } from '../gridModel.js';

export type Formula = NonNullable<GridState['formulas']>[number];
type Read = (id: string) => number | null;
type Expression = (read: Read) => number | null;

/** Small arithmetic grammar, no JS evaluation, property access or functions. */
export function parseFormula(source: string) {
    if (source.length > 1000) throw new Error('В формуле допускается до 1000 символов.');
    let cursor = 0;
    const references = new Set<string>();
    const peek = () => {
        while (cursor < source.length && /\s/.test(source[cursor])) cursor++;
        return source[cursor];
    };
    const fail = (): never => { throw new Error('Ошибка выражения в позиции ' + (cursor + 1)); };
    function atom(): Expression {
        const token = peek();
        if (token === '+' || token === '-') {
            cursor++;
            const expr = atom();
            return read => { const v = expr(read); return v === null ? null : token === '-' ? -v : v; };
        }
        if (token === '(') {
            cursor++;
            const expr = addition();
            if (peek() !== ')') fail();
            cursor++;
            return expr;
        }
        if (token === '[') {
            const end = source.indexOf(']', ++cursor);
            if (end <= cursor) fail();
            const id = source.slice(cursor, end);
            references.add(id);
            cursor = end + 1;
            return read => read(id);
        }
        const match = /^(?:\d+(?:[.,]\d*)?|[.,]\d+)/.exec(source.slice(cursor));
        if (!match) return fail();
        cursor += match[0].length;
        const value = Number(match[0].replace(',', '.'));
        if (!Number.isFinite(value)) fail();
        return () => value;
    }
    function chain(operand: () => Expression, operators: string[]): Expression {
        let left = operand();
        while (operators.includes(peek())) {
            const op = source[cursor++], a = left, b = operand();
            left = read => {
                const x = a(read), y = b(read);
                if (x === null || y === null || (op === '/' && !y)) return null;
                const z = op === '+' ? x + y : op === '-' ? x - y : op === '*' ? x * y : x / y;
                return Number.isFinite(z) ? z : null;
            };
        }
        return left;
    }
    function product() { return chain(atom, ['*','/']); }
    function addition() { return chain(product, ['+','-']); }
    const evaluate = addition();
    if (peek() !== undefined) fail();
    return { references: [...references], evaluate };
}

export function compileFormulas<T>(columns: readonly DataColumn<T>[], formulas: readonly Formula[] = []) {
    const source = new Map(columns.map(c => [c.id, c]));
    const expressions = new Map<string, ReturnType<typeof parseFormula>>();
    const errors = new Map<string, string>();
    const labels = new Map<string, string>();
    for (const f of formulas) {
        if (source.has(f.id) || labels.has(f.id)) { errors.set(f.id, 'Повторяющийся ID колонки'); continue; }
        labels.set(f.id, f.label);
        try { expressions.set(f.id, parseFormula(f.expression)); }
        catch (error) { errors.set(f.id, (error as Error).message); }
    }
    // Memoize the depth, not just validity. A cached chain still contributes
    // its full length when another formula refers to it.
    const depths = new Map<string, number>();
    const stack = new Set<string>();
    const maxDepth = 64;
    function validate(id: string): number {
        if (source.get(id)?.getValue) return 0;
        if (errors.has(id)) throw new Error(errors.get(id));
        if (stack.has(id)) throw new Error('Циклическая зависимость формул.');
        const cached = depths.get(id);
        if (cached !== undefined) return cached;
        if (stack.size >= maxDepth) throw new Error('Слишком длинная цепочка формул.');
        const expr = expressions.get(id);
        if (!expr) throw new Error('Недоступна колонка [' + id + ']');
        stack.add(id);
        try {
            let depth = 1;
            for (const ref of expr.references) depth = Math.max(depth, 1 + validate(ref));
            if (depth > maxDepth) throw new Error('Слишком длинная цепочка формул.');
            depths.set(id, depth);
            return depth;
        } finally { stack.delete(id); }
    }

    const computed = [];
    for (const [id,label] of labels) {
        try { validate(id); }
        catch (error) { errors.set(id, (error as Error).message); continue; }
        // Evaluate dependencies first so a long expression in each column
        // does not multiply the stack depth of the arithmetic parser.
        const plan = new Map<string, Expression>();
        function schedule(key: string) {
            const expr = expressions.get(key);
            if (!expr || plan.has(key)) return;
            for (const ref of expr.references) schedule(ref);
            plan.set(key, expr.evaluate);
        }
        schedule(id);
        const getValue = (row: T) => {
            const cache = new Map<string, number | null>();
            const read: Read = key => {
                if (cache.has(key)) return cache.get(key)!;
                const raw = source.get(key)?.getValue?.(row);
                const n = typeof raw === 'number' && Number.isFinite(raw) ? raw : null;
                cache.set(key,n);
                return n;
            };
            for (const [key, evaluate] of plan) cache.set(key, evaluate(read));
            return cache.get(id)!;
        };
        computed.push({ id, label, getValue });
    }
    return { computed, errors };
}
