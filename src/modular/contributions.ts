/** Preserve installation order; IDs are local to a module. Duplicate contributions
 * are rejected instead of silently reusing React keys or the wrong tab. */
export function collectContributions<M extends {id:string},V extends {id:string}>(
    modules:readonly M[], provider:(module:M)=>readonly V[]|undefined,
):V[] {
    const seen=new Set<string>();
    return modules.flatMap(module=>(provider(module)??[]).map(item=>{
        const id=module.id+':'+item.id;
        if(seen.has(id))throw new Error('PainlessGrid: duplicate contribution '+id);
        seen.add(id);
        return {...item,id};
    }));
}
