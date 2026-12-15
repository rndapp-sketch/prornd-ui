import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import { cn } from '@/lib/utils';
import { useUcFillStore } from './ucFillStore';

/** One field in the Prepare UC editor: its value, coloured by where it came from. */
export const FieldChip = ({ node }: NodeViewProps) => {
    const fid = node.attrs.fid as string;
    const chip = useUcFillStore((s) => s.chips[fid]);
    const selected = useUcFillStore((s) => s.selected === fid);
    const select = useUcFillStore((s) => s.select);
    const openQuick = useUcFillStore((s) => s.openQuick);
    const state = chip?.state ?? 'empty';
    return (
        <NodeViewWrapper
            as="span"
            data-fid={fid}
            title={chip?.title}
            onMouseDown={(e: React.MouseEvent) => { e.preventDefault(); select(fid); }}
            onDoubleClick={(e: React.MouseEvent) => { e.preventDefault(); e.stopPropagation(); openQuick({ fid, x: e.clientX, y: e.clientY, context: '' }); }}
            className={cn(
                'uc-field inline-flex items-center gap-0.5 mx-px px-1 rounded border cursor-pointer align-baseline text-[0.95em] leading-snug',
                state === 'auto' && 'bg-emerald-50 border-emerald-300 text-emerald-900',
                state === 'override' && 'bg-amber-50 border-amber-400 text-amber-900',
                state === 'manual' && 'bg-sky-50 border-sky-300 text-sky-900',
                state === 'error' && 'bg-red-50 border-red-400 text-red-700',
                state === 'empty' && 'bg-zinc-100 border-dashed border-zinc-400 text-zinc-500',
                state === 'deleted' && 'bg-red-50 border-red-300 text-red-500 line-through',
                chip?.changed && 'ring-2 ring-amber-400',
                selected && 'ring-2 ring-[#D97757] ring-offset-1',
            )}
        >
            {chip?.checked && <span className="text-emerald-600 font-bold">✓</span>}
            {chip?.text ? <span className="whitespace-pre-line">{chip.text}</span> : <span className="italic">{state === 'error' ? 'error' : state === 'deleted' ? 'deleted' : 'value'}</span>}
        </NodeViewWrapper>
    );
};
