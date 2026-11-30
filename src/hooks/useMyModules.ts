import { useMemo } from "react";
import { create } from "zustand";
import { useFrappeGetCall } from "frappe-react-sdk";

const STORAGE_KEY = "pending-task-my-modules";

// Shared between the Pending Task page and the sidebar badge so both show the same count.
// On by default; only an explicit "off" is persisted.
const readEnabled = () => {
  try { return localStorage.getItem(STORAGE_KEY) !== "off"; } catch { return true; }
};

interface MyModulesState { enabled: boolean; setEnabled: (v: boolean) => void; }
const useMyModulesStore = create<MyModulesState>((set) => ({
  enabled: readEnabled(),
  setEnabled: (enabled) => {
    try { localStorage.setItem(STORAGE_KEY, enabled ? "on" : "off"); } catch { /* ignore */ }
    set({ enabled });
  },
}));

/** The user's usual modules (primary + secondary tiers) and whether the "My Modules" filter is on. */
export function useMyModules(fetchEnabled = true) {
  const { data } = useFrappeGetCall<{ message: { module_names?: string[] } }>(
    "rndopsapp.rndopsapp.work_intelligence.get_my_work_modules",
    undefined,
    fetchEnabled ? "pending-task-my-work-modules" : null,
    { revalidateOnFocus: false, revalidateOnReconnect: false, shouldRetryOnError: false }
  );
  const myModuleNames = useMemo(() => data?.message?.module_names ?? [], [data]);
  const { enabled, setEnabled } = useMyModulesStore();
  // With no personal modules there is nothing to narrow to.
  const active = enabled && myModuleNames.length > 0;
  return { myModuleNames, enabled, active, setEnabled };
}
