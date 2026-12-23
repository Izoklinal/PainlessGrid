/** Declarative metadata only: no module is imported or installed implicitly. */
export interface ModuleDependencies {
    readonly id: string;
    /** Every dependency is required and runs before this module within a phase. */
    readonly requires?: readonly string[];
    /** At least one dependency is required and runs before this module. */
    readonly requiresAny?: readonly string[];
    /** Optional integrations; presence is observable via hasModule, not an ordering edge. */
    readonly optional?: readonly string[];
    /** A conflict declared by either party is enough to reject a combination. */
    readonly conflicts?: readonly string[];
    /** At least one UI host must be installed; presence only, not an ordering edge. */
    readonly requiresUI?: readonly string[];
    /** Explicitly allow programmatic operation without a UI host. */
    readonly headless?: boolean;
}

/** Validate and order a single grid's explicitly installed modules.
 * Alternatives are tried in declaration order, skipping cyclic choices. */
export function resolveModules<M extends ModuleDependencies>(modules: readonly M[]): M[] {
    const byId = new Map<string, M>();
    for (const module of modules) {
        if (!module.id.trim()) throw new Error('PainlessGrid: module ID must not be empty');
        if (byId.has(module.id)) throw new Error('PainlessGrid: duplicate module ' + module.id);
        byId.set(module.id, module);
    }
    const fail = (m:M, reason:string):never => { throw new Error('PainlessGrid: module '+m.id+' '+reason); };
    const installed = (id:string) => byId.has(id);
    for (const m of modules) {
        for(const id of m.requires??[]) if(!installed(id)) fail(m,'requires '+id);
        if(m.requiresAny?.length && !m.requiresAny.some(installed))
            fail(m,'requires at least one of: '+m.requiresAny.join(', '));
        if(!m.headless && m.requiresUI?.length && !m.requiresUI.some(installed))
            fail(m,'requires a UI host: '+m.requiresUI.join(' or ')+' (or explicit headless mode)');
        for(const id of m.conflicts??[]) if(installed(id)) fail(m,'conflicts with '+id);
    }

    const result: M[] = [];
    const visiting = new Set<string>(), visited = new Set<string>();
    function visit(module: M): boolean {
        if (visited.has(module.id)) return true;
        if (visiting.has(module.id)) return false;
        visiting.add(module.id);
        const ok = (module.requires??[]).every(id=>visit(byId.get(id)!)) &&
            (!module.requiresAny?.length || module.requiresAny.some(id=>{
                const dependency=byId.get(id);
                return dependency!==undefined && visit(dependency);
            }));
        visiting.delete(module.id);
        if(ok){visited.add(module.id);result.push(module);}
        return ok;
    }
    for(const module of modules) if(!visit(module))
        fail(module,'has a cyclic module dependency (requires/requiresAny)');
    return result;
}
