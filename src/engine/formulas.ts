import type { DataColumn, FormulaDefinition, GridValue } from '../gridModel.js';

export type Formula = FormulaDefinition;
type Value = number | string | boolean | null;
type Read = ((id: string) => Value) & { rows?: readonly Read[] };
type Expression = (read: Read) => Value;
const finite = (n: number): number|null => Number.isFinite(n) ? n : null;
const numeric = (v: Value): v is number => typeof v === 'number';
const normalize = (v: GridValue): Value => typeof v === 'number' ? finite(v) :
    typeof v === 'string' || typeof v === 'boolean' ? v : null;
const text = (v:Value) => v == null ? '' : String(v);
const MAX_TEXT=10000;

/** Arithmetic, comparisons, literal text and whitelisted functions; no JS execution. */
export const ROW_FUNCTIONS = ['IF','COALESCE','ISNULL','NOT','AND','OR','CONCAT','CONTAINS','ABS','ROUND','MIN','MAX','SUM','AVG'] as const;
export const TOTAL_FUNCTIONS = ['SUM','AVG','MIN','MAX','COUNT','COUNTIF','SUMIF','MEDIAN','STDDEV','PERCENTILE'] as const;
const aggregateNames = new Set<string>(TOTAL_FUNCTIONS);

/** Aggregate mode forbids unaggregated column references and nested reducers. */
export function parseFormula(source: string, mode: 'row'|'total' = 'row') {
    if (source.length > 1000) throw new Error('В формуле допускается до 1000 символов.');
    let cursor = 0, aggregateDepth = 0;
    const references = new Set<string>();
    const peek = () => {
        while (cursor < source.length && /\s/.test(source[cursor])) cursor++;
        return source[cursor];
    };
    const fail = (): never => { throw new Error('Ошибка выражения в позиции ' + (cursor + 1)); };
    function fn(name:string,args:Expression[]): Expression {
        const arity=(min:number,max=min)=>{if(args.length<min||args.length>max)throw new Error('Неверное количество аргументов '+name);};
        if(mode==='total' && aggregateNames.has(name)) {
            arity(name==='SUMIF'||name==='PERCENTILE'?2:1);
            return read => {
                const rows=read.rows ?? [];
                if(name==='COUNTIF') return rows.reduce((n,r)=>n+Number(args[0](r)===true),0);
                if(name==='COUNT') return rows.reduce((n,r)=>{const v=args[0](r);return n+Number(v!==null&&v!=='');},0);
                let count=0,sum=0,min=Infinity,max=-Infinity,mean=0,m2=0;
                const ordered:number[]=[];
                for(const r of rows){
                    if(name==='SUMIF' && args[1](r)!==true) continue;
                    const v=args[0](r);
                    if(!numeric(v))continue;
                    count++;sum+=v;min=Math.min(min,v);max=Math.max(max,v);
                    if(name==='STDDEV'){const delta=v-mean;mean+=delta/count;m2+=delta*(v-mean);}
                    if(name==='MEDIAN'||name==='PERCENTILE')ordered.push(v);
                }
                if(!count)return name==='SUMIF'?0:null;
                if(name==='MIN')return min;
                if(name==='MAX')return max;
                if(name==='AVG')return finite(sum/count);
                if(name==='STDDEV')return finite(Math.sqrt(Math.max(0,m2/count)));
                if(name==='MEDIAN'||name==='PERCENTILE'){
                    const p=name==='MEDIAN'?0.5:args[1](read);
                    if(!numeric(p)||p<0||p>1)return null;
                    ordered.sort((a,b)=>a-b);
                    const i=(ordered.length-1)*p,lo=Math.floor(i),hi=Math.ceil(i);
                    return finite(ordered[lo]*(1-(i-lo))+ordered[hi]*(i-lo));
                }
                return finite(sum);
            };
        }
        if(name==='IF'){arity(3);return r=>{const c=args[0](r);return typeof c==='boolean'?(c?args[1](r):args[2](r)):null;};}
        if(name==='COALESCE'){arity(1,64);return r=>{for(const a of args){const v=a(r);if(v!==null)return v;}return null;};}
        if(name==='ISNULL'){arity(1);return r=>args[0](r)===null;}
        if(name==='NOT'){arity(1);return r=>{const v=args[0](r);return typeof v==='boolean'?!v:null;};}
        if(name==='AND'||name==='OR'){arity(1,64);return r=>{let missing=false;for(const a of args){const v=a(r);
            if(typeof v!=='boolean')missing=true;else if(v===(name==='OR'))return v;}return missing?null:name==='AND';};}
        if(name==='CONCAT'){arity(1,64);return r=>args.map(a=>text(a(r))).join('').slice(0,MAX_TEXT);}
        if(name==='CONTAINS'){arity(2);return r=>{const a=args[0](r),b=args[1](r);return typeof a==='string'&&typeof b==='string'?a.includes(b):null;};}
        if(name==='ABS'){arity(1);return r=>{const v=args[0](r);return numeric(v)?Math.abs(v):null;};}
        if(name==='ROUND'){arity(1,2);return r=>{const v=args[0](r),d=args[1]?args[1](r):0;
            if(!numeric(v)||!numeric(d)||!Number.isInteger(d)||Math.abs(d)>8)return null;
            const p=10**d;return finite(Math.round(v*p)/p);};}
        if(name==='MIN'||name==='MAX'||name==='SUM'||name==='AVG'){arity(1,64);return r=>{
            const values=args.map(a=>a(r));if(!values.every(numeric))return null;
            return finite(name==='MIN'?Math.min(...values):name==='MAX'?Math.max(...values):
                values.reduce((a,b)=>a+b,0)/(name==='AVG'?values.length:1));};}
        throw new Error('Неизвестная функция '+name);
    }
    function atom(): Expression {
        const token = peek();
        if (token === '+' || token === '-') {
            cursor++;
            const expr = atom();
            return read => { const v = expr(read); return numeric(v) ? finite(token === '-' ? -v : v) : null; };
        }
        if (token === '(') {
            cursor++;
            const expr = compare();
            if (peek() !== ')') fail();
            cursor++;
            return expr;
        }
        if (token === '[') {
            const end = source.indexOf(']', ++cursor);
            if (end <= cursor) fail();
            const id = source.slice(cursor, end);
            if(mode==='total' && !aggregateDepth)throw new Error('Ссылка ['+id+'] должна быть внутри агрегатной функции.');
            references.add(id);
            cursor = end + 1;
            return read => read(id);
        }
        if(token==='"'||token==="'"){
            cursor++;let value='';
            while(cursor<source.length){
                const c=source[cursor++];
                if(c===token){if(source[cursor]===token){value+=token;cursor++;continue;}return ()=>value;}
                value+=c;
            }
            return fail();
        }
        const identifier=/^[a-zA-Z_][a-zA-Z_0-9]*/.exec(source.slice(cursor));
        if(identifier){
            cursor+=identifier[0].length;const name=identifier[0].toUpperCase();
            if(name==='TRUE'||name==='FALSE'||name==='NULL')return ()=>name==='NULL'?null:name==='TRUE';
            if(peek()!=='(')return fail();cursor++;
            const args:Expression[]=[];
            const aggregate=mode==='total'&&aggregateNames.has(name);
            if(aggregate&&aggregateDepth)throw new Error('Вложенные агрегатные функции не поддерживаются.');
            function argument(){
                // PERCENTILE's second argument is a scalar, not a row expression.
                const rowArg=aggregate && !(name==='PERCENTILE'&&args.length===1);
                if(rowArg)aggregateDepth++;
                try {args.push(compare());} finally {if(rowArg)aggregateDepth--;}
            }
            if(peek()!==')'){argument();while(peek()===';'){cursor++;argument();}}
            if(peek()!==')')return fail();cursor++;
            return fn(name,args);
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
                if (!numeric(x) || !numeric(y) || (op === '/' && !y)) return null;
                return finite(op === '+' ? x + y : op === '-' ? x - y : op === '*' ? x * y : x / y);
            };
        }
        return left;
    }
    function product() { return chain(atom, ['*','/']); }
    function addition() { return chain(product, ['+','-']); }
    function compare():Expression {
        const a=addition();peek();
        const match=/^(>=|<=|<>|!=|==|=|>|<)/.exec(source.slice(cursor));
        if(!match)return a;
        const op=match[0];cursor+=op.length;const b=addition();
        return read=>{
            const x=a(read),y=b(read);
            if(x===null||y===null||typeof x!==typeof y)return null;
            if(op==='='||op==='==')return x===y;
            if(op==='!='||op==='<>')return x!==y;
            if(typeof x==='number'&&typeof y==='number'||typeof x==='string'&&typeof y==='string')
                return op==='>'?x>y:op==='<'?x<y:op==='>='?x>=y:x<=y;
            return null;
        };
    }
    const evaluate = compare();
    if (peek() !== undefined) fail();
    return { references: [...references], evaluate };
}

export function compileFormulas<T>(columns: readonly DataColumn<T>[], formulas: readonly Formula[] = [], managedIds: ReadonlySet<string> = new Set()) {
    const source = new Map(columns.map(c => [c.id, c]));
    const expressions = new Map<string, ReturnType<typeof parseFormula>>();
    const errors = new Map<string, string>();
    const labels = new Map<string, Formula>();
    for (const f of formulas) {
        if (source.has(f.id) || labels.has(f.id)) { errors.set(f.id, 'Повторяющийся ID колонки'); continue; }
        labels.set(f.id, f);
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
            for (const ref of expr.references) {
                if (managedIds.has(id) && !source.get(ref)?.getValue && !managedIds.has(ref))
                    throw new Error('Общая формула не может ссылаться на личную или отсутствующую колонку [' + ref + ']');
                depth = Math.max(depth, 1 + validate(ref));
            }
            if (depth > maxDepth) throw new Error('Слишком длинная цепочка формул.');
            depths.set(id, depth);
            return depth;
        } finally { stack.delete(id); }
    }

    const computed = [];
    for (const [id,definition] of labels) {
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
            const cache = new Map<string, Value>();
            const read: Read = key => {
                if (cache.has(key)) return cache.get(key)!;
                const raw = source.get(key)?.getValue?.(row);
                const n = normalize(raw);
                cache.set(key,n);
                return n;
            };
            for (const [key, evaluate] of plan) {
                const v = evaluate(read), kind=labels.get(key)?.valueType ?? 'number';
                cache.set(key, kind==='auto' || kind==='number'&&typeof v==='number' ||
                    kind==='text'&&typeof v==='string' || kind==='boolean'&&typeof v==='boolean' ? v : null);
            }
            return cache.get(id)!;
        };
        computed.push({ ...definition, getValue });
    }
    // Total references are evaluated against individual rows, never against other
    // summary results. Self-reference here is safe: SUM([this column]).
    const rowColumns = new Map<string, Pick<DataColumn<T>, "getValue">>([...source, ...computed.map(c=>[c.id,c] as const)]);
    const withTotals: (typeof computed[number] & {getTotal?: (rows:readonly T[])=>GridValue})[] = computed.map(c => {
        if (!c.totalExpression?.trim()) return c;
        try {
            const total = parseFormula(c.totalExpression,'total');
            for (const ref of total.references) {
                if (!rowColumns.get(ref)?.getValue) throw new Error('Недоступна колонка ['+ref+']');
                if (managedIds.has(c.id) && !source.get(ref)?.getValue && !managedIds.has(ref))
                    throw new Error('Общая формула не может ссылаться на личную колонку ['+ref+']');
            }
            return {...c, getTotal: (rows:readonly T[]) => {
                const readers:Read[] = rows.map(row=>{
                    const cache=new Map<string,Value>();
                    return id=>{
                        if(!cache.has(id)) cache.set(id,normalize(rowColumns.get(id)?.getValue?.(row)));
                        return cache.get(id)!;
                    };
                });
                const read:Read=Object.assign(()=>null,{rows:readers});
                return total.evaluate(read);
            }};
        } catch(error) {
            errors.set(c.id,'Итог: '+(error as Error).message);
            return {...c,getTotal: (_rows:readonly T[])=>null};
        }
    });
    return { computed: withTotals, errors };
}
