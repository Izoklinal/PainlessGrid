import { useEffect, useState } from 'react';

/** Keep slider draft local; commit only at the end of the gesture, not each pixel. */
export function SizeField({ label, value, fallback, min, max, disabled = false, allowDefault = false, onCommit }: {
    label: string;
    value: number | null;
    fallback: number;
    min: number;
    max: number;
    disabled?: boolean;
    allowDefault?: boolean;
    onCommit: (value: number | null) => void;
}) {
    const [draft, setDraft] = useState(value === null ? '' : String(value));
    useEffect(() => setDraft(value === null ? '' : String(value)), [value]);

    const normalize = (raw: string) => {
        if (allowDefault && raw.trim() === '') return null;
        const parsed = Number(raw);
        return Math.max(min, Math.min(max, Math.round(Number.isFinite(parsed) && raw.trim() ? parsed : fallback)));
    };
    const sliderValue = normalize(draft) ?? Math.max(min, Math.min(max, fallback));
    function commit(raw: string) {
        const next = normalize(raw);
        setDraft(next === null ? '' : String(next));
        if (next !== value) onCommit(next);
    }
    return (
        <div className="dg__field dg__size-field">
            <div className="dg__size-heading">
                <span>{label}</span>
                {allowDefault && <button type="button" className="dg__size-reset" disabled={disabled || value === null}
                    onClick={() => commit('')}>Авто</button>}
            </div>
            <div className="dg__size-controls">
                <input type="range" min={min} max={max} step={1} value={sliderValue} disabled={disabled}
                    aria-label={label + ' (ползунок)'} onChange={event => setDraft(event.currentTarget.value)}
                    onPointerUp={event => commit(event.currentTarget.value)}
                    onKeyUp={event => commit(event.currentTarget.value)}
                    onBlur={event => { if (draft !== '' && Number(draft) !== value) commit(event.currentTarget.value); }} />
                <input type="number" min={min} max={max} step={1} value={draft} disabled={disabled}
                    aria-label={label} placeholder={String(fallback)}
                    onChange={event => setDraft(event.currentTarget.value)}
                    onBlur={event => commit(event.currentTarget.value)}
                    onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); } }} />
            </div>
        </div>
    );
}
