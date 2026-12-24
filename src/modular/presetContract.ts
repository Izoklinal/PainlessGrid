/** A module opts in explicitly. The UI never serializes arbitrary Grid state. */
export interface PresetAdapter {
    readonly version: number;
    readonly label?:string;
    readonly snapshot: unknown;
    readonly readOnly?: boolean;
    /** Validate/normalize without effects; return a commit for the application phase. */
    prepare(data: unknown): () => void;
}
/** Mini's three compact state encodings are implemented only in the optional preset entrypoint. */
export type PresetCodec = 'sort-rules' | 'text-map' | 'width-map';

export function versionedPreset<S>(
    snapshot:S, parse:(raw:unknown)=>S, commit:(next:S)=>void, readOnly=false,
):PresetAdapter {
    return {version:1,snapshot,readOnly,prepare(raw){
        if(!raw||typeof raw!=='object'||Array.isArray(raw)||(raw as {version?:unknown}).version!==1)
            throw new Error('Несовместимая версия конфигурации модуля.');
        const next=parse(raw);
        if(next==null)throw new Error('Некорректная конфигурация модуля.');
        return ()=>commit(next);
    }};
}
