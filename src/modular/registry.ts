/** Stable dependency ordering. Dependencies must be explicitly installed;
 * no implicit imports or global registry. */
export function resolveModules<M extends { readonly id: string; readonly requires?: readonly string[] }>(modules: readonly M[]): M[] {
    const byId = new Map<string, M>();
    for (const module of modules) {
        if (!module.id.trim()) throw new Error('PainlessGrid: module ID must not be empty');
        if (byId.has(module.id)) throw new Error('PainlessGrid: duplicate module ' + module.id);
        byId.set(module.id, module);
    }
    const result: M[] = [];
    const visiting = new Set<string>(), visited = new Set<string>();
    function visit(module: M) {
        if (visited.has(module.id)) return;
        if (visiting.has(module.id)) throw new Error('PainlessGrid: cyclic module dependency: ' + module.id);
        visiting.add(module.id);
        for (const id of module.requires ?? []) {
            const dependency = byId.get(id);
            if (!dependency) throw new Error('PainlessGrid: module ' + module.id + ' requires ' + id);
            visit(dependency);
        }
        visiting.delete(module.id);
        visited.add(module.id);
        result.push(module);
    }
    modules.forEach(visit);
    return result;
}
