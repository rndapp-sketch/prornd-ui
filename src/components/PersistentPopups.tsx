import { usePersistentPopups } from "@/lib/persistentPopups";
import { ProjectLedgerModal } from "@/components/ProjectLedgerModal";
import { ProjectPreviewModal } from "@/components/ViewProjectButton";
import { useIsProjectStaffViewer } from "@/hooks/useProjectStaffApplicant";

/** Renders popups that outlived the page which opened them. Mounted once, in App. */
export const PersistentPopups = () => {
    const { ledger, preview, setLedger, setPreview } = usePersistentPopups();
    // Project staff may not view project details — not even a preview kept open from before.
    const isProjectStaff = useIsProjectStaffViewer();
    return (
        <>
            {ledger && (
                <ProjectLedgerModal
                    isOpen
                    persistOnNavigate={false}
                    projectName={ledger.projectName}
                    budgetHeadList={ledger.budgetHeadList}
                    onClose={() => setLedger(null)}
                />
            )}
            {preview && !isProjectStaff && (
                <ProjectPreviewModal projectName={preview} onClose={() => setPreview(null)} />
            )}
        </>
    );
};
