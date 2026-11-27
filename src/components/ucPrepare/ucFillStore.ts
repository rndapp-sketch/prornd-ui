import { create } from 'zustand';

export type ChipState = 'auto' | 'override' | 'manual' | 'error' | 'empty';

export interface ChipView {
    text: string;
    state: ChipState;
    checked: boolean;
    /** Changed since it was last checked (e.g. after a Put Back or a ledger refresh). */
    changed: boolean;
    title: string;
}

interface UcFillStore {
    chips: Record<string, ChipView>;
    selected: string | null;
    setChips: (chips: Record<string, ChipView>) => void;
    select: (fid: string | null) => void;
}

/** What each field chip in the Prepare UC editor shows, and which field is selected. */
export const useUcFillStore = create<UcFillStore>((set) => ({
    chips: {},
    selected: null,
    setChips: (chips) => set({ chips }),
    select: (fid) => set({ selected: fid }),
}));
