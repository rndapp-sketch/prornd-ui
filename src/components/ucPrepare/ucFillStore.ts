import { create } from 'zustand';

export type ChipState = 'auto' | 'override' | 'manual' | 'error' | 'empty' | 'deleted';

export interface ChipView {
    text: string;
    state: ChipState;
    checked: boolean;
    /** Changed since it was last checked (e.g. after a Put Back or a ledger refresh). */
    changed: boolean;
    title: string;
}

export interface QuickBox {
    fid: string;
    x: number;
    y: number;
    context: string;
}

interface UcFillStore {
    chips: Record<string, ChipView>;
    selected: string | null;
    /** Double-click "What goes here?" box (only while fields can be edited). */
    quick: QuickBox | null;
    quickEnabled: boolean;
    setChips: (chips: Record<string, ChipView>) => void;
    select: (fid: string | null) => void;
    openQuick: (box: QuickBox) => void;
    closeQuick: () => void;
    setQuickEnabled: (on: boolean) => void;
}

/** What each field chip in the Prepare UC editor shows, and which field is selected. */
export const useUcFillStore = create<UcFillStore>((set) => ({
    chips: {},
    selected: null,
    quick: null,
    quickEnabled: false,
    setChips: (chips) => set({ chips }),
    select: (fid) => set({ selected: fid }),
    openQuick: (box) => set((s) => (s.quickEnabled ? { quick: box, selected: box.fid } : {})),
    closeQuick: () => set({ quick: null }),
    setQuickEnabled: (on) => set({ quickEnabled: on }),
}));
