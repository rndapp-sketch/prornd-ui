

// ============================================sumit


import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useFrappePostCall, useFrappeGetCall, useFrappeAuth } from 'frappe-react-sdk';
import { cn } from '@/lib/utils';
// import { ArrowLeftIcon } from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { DynamicFormRenderer, type FormField, type LinkOption } from '@/components/forms/DynamicFormRenderer';
import { isFieldVisible } from '@/utils/evalExpression';
import { prepareFormDataForApi, directPurchaseAPI } from '@/services/apiService';
import { ErrorModal } from '@/components/ErrorModal';
import { useIsOverheadProject } from '@/hooks/useIsOverheadProject';
import { useProjectStaffApplicant } from '@/hooks/useProjectStaffApplicant';
import { ProjectStaffPiNotice } from '@/components/ProjectStaffPiNotice';

// --- TYPE DEFINITIONS ---
interface FormDataResponse {
    message: {
        fields: FormField[];
        link_options: Record<string, LinkOption[]>;
        prefill_data: Record<string, any>;
        child_table_fields?: Record<string, any[]>;
    };
}

// --- STYLES & REUSABLE UI COMPONENTS ---
const FrappeCard = ({ children, className }: { children: React.ReactNode; className?: string }) => (
    <div className={cn("bg-white dark:bg-zinc-900 p-6 md:p-8 border border-zinc-200 dark:border-zinc-800 rounded-xl shadow-sm", className)}>
        {children}
    </div>
);

const FrappeButton = ({ children, onClick, disabled, className, type = "button" }: {
    children: React.ReactNode;
    onClick?: () => void;
    disabled?: boolean;
    className?: string;
    type?: "button" | "submit";
}) => (
    <button
        type={type}
        onClick={onClick}
        disabled={disabled}
        className={cn(
            "inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full font-medium text-sm transition-all duration-150",
            "focus:outline-none focus:ring-2 focus:ring-[#D97757]/20",
            "disabled:opacity-50 disabled:cursor-not-allowed",
            className
        )}
    >
        {children}
    </button>
);

// Maps Frappe mandatory-error field names to readable labels using the loaded fields list.
// Frappe error format: "[DocType, docname]: field1, field2"
const parseFrappeError = (errMsg: string, fieldsList: FormField[]): string => {
    const mandatoryMatch = errMsg.match(/\[.*?\]:\s*(.+)$/s);
    if (mandatoryMatch) {
        const rawFields = mandatoryMatch[1].split(',').map((f) => f.trim()).filter(Boolean);
        const labels = rawFields.map((fn) => {
            const found = fieldsList.find((f) => f.fieldname === fn);
            return found?.label || fn.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
        });
        return `The following required fields are missing or incomplete:\n• ${labels.join('\n• ')}`;
    }
    return errMsg;
};

// --- MAIN REIMBURSEMENT COMPONENT ---
const AUTOCOMPLETE_FIELDS = ['applicant_webmail', 'reimbursement_for_id', 'reimb_applying_for_mail'];

const Reimbursement: React.FC = () => {
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const editDocName = searchParams.get('edit');
    const projectFromUrl = searchParams.get('project');
    const projectTitleFromUrl = searchParams.get('projectTitle');
    const { currentUser } = useFrappeAuth();

    const [fields, setFields] = useState<FormField[]>([]);
    const [formData, setFormData] = useState<Record<string, any>>({});
    const [linkOptions, setLinkOptions] = useState<Record<string, LinkOption[]>>({});
    // An overhead fund (PDF / DPF / IDF / SWF / STWF) is a single pool with no head
    // dimension — every spend books to "Overhead". This fixes and locks every Budget
    // Head selector on the form. Ordinary projects are untouched.
    const isOverheadProject = useIsOverheadProject(formData.project_number || formData.project_name);

    const [loading, setLoading] = useState(true);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [isSaved, setIsSaved] = useState(false);
    const [savedDocName, setSavedDocName] = useState<string | null>(null);
    const [dataLoaded, setDataLoaded] = useState(false);
    const [projectTitle, setProjectTitle] = useState<string>('');
    // Full, unfiltered Account Head options as returned by get_reimbursement_fields.
    // Kept around so the dropdown can be restored if the project is cleared.
    const [allAccountHeadOptions, setAllAccountHeadOptions] = useState<LinkOption[]>([]);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const [errorModal, setErrorModal] = useState<{ open: boolean; title: string; message: string }>(
        { open: false, title: '', message: '' }
    );

    // --- API HOOKS ---
    const { call: fetchFormData, result: formDataResult, error: formDataError } = useFrappePostCall<FormDataResponse>('rndopsapp.rndopsapp.doctype.reimbursement.reimbursement.get_reimbursement_fields');
    const { call: fetchExistingDoc } = useFrappePostCall<{ message: any }>('frappe.client.get');
    const { call: saveForm, error: saveError } = useFrappePostCall('rndopsapp.rndopsapp.doctype.reimbursement.reimbursement.save_reimbursement_data');
    const { call: editForm, error: editError } = useFrappePostCall('rndopsapp.rndopsapp.doctype.reimbursement.reimbursement.edit_reimbursement');
    const { call: submitForm, error: submitError } = useFrappePostCall('rndopsapp.rndopsapp.doctype.reimbursement.reimbursement.submit_reimbursement');
    const { call: fetchPiDetails } = useFrappePostCall('rndopsapp.rndopsapp.doctype.project_registration.project_registration.get_user_details_for_pi');
    // Fallback for people who are not PIs: get_user_details_for_pi can come back without a
    // designation (or department), so fill the gaps from the general user record.
    const { call: fetchUserBasics } = useFrappePostCall<{ message: any }>(directPurchaseAPI.getUserDetails);
    const withBasics = useCallback(async (email: string, details: any) => {
        let designation = details?.designation || "";
        let department = details?.applicant_department || "";
        if (!designation || !department) {
            try {
                const r = await fetchUserBasics({ user_email: email });
                designation = designation || r?.message?.designation_name || "";
                department = department || r?.message?.department_name || "";
            } catch { /* keep what we have */ }
        }
        return { designation, department };
    }, [fetchUserBasics]);
    const { call: fetchProjectDetails } = useFrappePostCall<{ message: any }>('frappe.client.get');
    const { call: getListCall } = useFrappePostCall('frappe.client.get_list');

    // Budget Heads actually sanctioned/received against the selected project, used to
    // narrow the Account Head dropdown down from the global Budget Head list.
    const projectNoForHeads = formData.project_number || '';
    const { data: projectBudgetHeadsResult } = useFrappeGetCall<{
        message: { name: string; id: number | null; budget_head: string }[];
    }>(
        'rndopsapp.rndopsapp.doctype.budget_head.budget_head.get_budget_heads_by_project',
        { project_no: projectNoForHeads },
        projectNoForHeads ? `project-budget-heads-${projectNoForHeads}` : null,
    );

    // --- DATA FETCHING ---
    useEffect(() => {
        if (!dataLoaded) {
            fetchFormData({});
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        const loadFormAndDocument = async () => {
            if (formDataResult?.message && !dataLoaded) {
                const { fields: apiFields, prefill_data, link_options, child_table_fields } = formDataResult.message;

                // The backend metadata hides the project fields (field-level hidden/depends_on, a
                // "Hidden" fieldtype, or a hidden parent section). Always show them, except for
                // Other-PI applications (self_other == "Other"), where they stay hidden.
                const PROJECT_FIELDS = ['project_name', 'project_number', 'account_head'];
                const NOT_OTHER = 'eval:doc.self_other != "Other"';
                const FALLBACK_TYPE: Record<string, string> = { project_name: 'Link', project_number: 'Data', account_head: 'Link' };
                console.log('project field meta:', (apiFields || []).filter((f: FormField) => PROJECT_FIELDS.includes(f.fieldname)));

                // Section Breaks that contain a project field must not hide it
                const sectionsToShow = new Set<number>();
                let lastSection = -1;
                (apiFields || []).forEach((f: FormField, i: number) => {
                    if (f.fieldtype === 'Section Break') lastSection = i;
                    else if (PROJECT_FIELDS.includes(f.fieldname) && lastSection >= 0) sectionsToShow.add(lastSection);
                });

                const enhancedFields = (apiFields || []).map((rawField: FormField, idx: number) => {
                    let field: FormField = rawField;
                    if (PROJECT_FIELDS.includes(rawField.fieldname)) {
                        field = {
                            ...rawField,
                            hidden: 0,
                            depends_on: NOT_OTHER,
                            fieldtype: rawField.fieldtype === 'Hidden' ? FALLBACK_TYPE[rawField.fieldname] : rawField.fieldtype,
                        };
                    } else if (sectionsToShow.has(idx)) {
                        field = { ...rawField, hidden: 0, depends_on: undefined };
                    }
                    if (field.fieldtype === 'Table' && child_table_fields && child_table_fields[field.fieldname]) {
                        return { ...field, child_fields: child_table_fields[field.fieldname] };
                    }
                    return field;
                });

                setFields(enhancedFields);
                setLinkOptions(link_options || {});
                setAllAccountHeadOptions(link_options?.account_head || []);
                console.log("link_options keys:", Object.keys(link_options || {}));
                console.log("link_options:", link_options);

                // The backend only pre-packages Principal Investigator users into
                // the "PI Webmail Id" options. Merge in head_approver_1 (department
                // head), project staff, and Student users too so they also appear
                // in that dropdown.
                try {
                    const extraRoles = ['head_approver_1', 'project staff', 'Student'];
                    const extraResults = await Promise.all(
                        extraRoles.map((role) =>
                            // Query the User doctype directly with a child-table filter on its
                            // "roles" table (Has Role). Permission is checked against User (which
                            // regular applicants can list), unlike querying "Has Role" directly,
                            // which is restricted to System Manager and returns 403 for them.
                            getListCall({
                                doctype: 'User',
                                filters: [['Has Role', 'role', '=', role]],
                                fields: ['name', 'full_name'],
                                limit_page_length: 0,
                            }).catch((e) => {
                                console.error(`Failed to load "${role}" users for PI Webmail Id:`, e);
                                return null;
                            }),
                        ),
                    );
                    console.log('extra-role User results:', extraResults);

                    const extraOptions: LinkOption[] = extraResults
                        .flatMap((res: any) => res?.message || [])
                        .map((u: any) => ({
                            value: u.name,
                            label: u.full_name ? `${u.full_name} (${u.name})` : u.name,
                        }));

                    if (extraOptions.length) {
                        setLinkOptions(prev => {
                            const mergeInto = (key: string) => {
                                const existing = prev[key] || [];
                                const merged = new Map<string, LinkOption>();
                                [...existing, ...extraOptions].forEach(opt => merged.set(opt.value, opt));
                                return Array.from(merged.values());
                            };
                            return {
                                ...prev,
                                reimb_applying_for_mail: mergeInto('reimb_applying_for_mail'),
                                User: mergeInto('User'),
                            };
                        });
                    }
                } catch (e) {
                    console.error('Failed to load extra-role users for PI Webmail Id:', e);
                }

                let initialData = { ...prefill_data };

                // If editing, fetch existing document data
                if (editDocName) {
                    try {
                        const existingDoc = await fetchExistingDoc({
                            doctype: 'Reimbursement',
                            name: editDocName
                        });

                        if (existingDoc?.message) {
                            initialData = { ...initialData, ...existingDoc.message };
                        }
                    } catch (err) {
                        console.error('Error fetching existing document:', err);
                        setErrorModal({
                            open: true,
                            title: 'Could Not Load Document',
                            message: 'We could not load this reimbursement application for editing. Please try again or contact support if the issue persists.',
                        });
                    }
                }

                // Auto-fill project from URL if provided
                if (projectFromUrl && !editDocName) {
                    try {
                        const projectDoc = await fetchProjectDetails({
                            doctype: 'Project Registration',
                            name: projectFromUrl
                        });
                        if (projectDoc?.message) {
                            const pData = projectDoc.message;
                            initialData.project_number = pData.project_no || pData.name || projectFromUrl;
                            // Use doc name (ID) for the Link field so the dropdown can match it
                            initialData.project_name = pData.name || projectFromUrl;
                            const resolvedTitle = projectTitleFromUrl || pData.project_title || pData.title || '';
                            setProjectTitle(resolvedTitle);
                            // Make sure the Project Name dropdown has an option for this project,
                            // otherwise the prefilled value has no label and shows blank.
                            const optValue = initialData.project_name;
                            setLinkOptions(prev => {
                                const existing = prev['project_name'] || [];
                                if (existing.some(o => o.value === optValue)) return prev;
                                return { ...prev, project_name: [...existing, { value: optValue, label: resolvedTitle || optValue }] };
                            });
                        } else {
                            // Fallback if fetch fails or no message
                            initialData.project_name = projectFromUrl;
                            initialData.project_number = projectFromUrl;
                            if (projectTitleFromUrl) setProjectTitle(projectTitleFromUrl);
                            setErrorModal({
                                open: true,
                                title: 'Project Not Found',
                                message: `We could not find a project matching "${projectFromUrl}". Please select the project manually in the form below.`,
                            });
                        }
                    } catch (err) {
                        console.warn('Could not fetch project details for auto-fill:', err);
                        initialData.project_name = projectFromUrl;
                        initialData.project_number = projectFromUrl;
                        if (projectTitleFromUrl) setProjectTitle(projectTitleFromUrl);
                        setErrorModal({
                            open: true,
                            title: 'Project Not Found',
                            message: `We could not find a project matching "${projectFromUrl}". Please select the project manually in the form below.`,
                        });
                    }
                }

                // Normal project reimbursement: auto-select the "Self" answer on both
                // "Is this charged to another PI's project?" and "Applying for self or other?".
                if (projectFromUrl && !editDocName && searchParams.get("other_pi") !== "1") {
                    initialData.self_other = "Self";
                    const selfLike = /^(self|own|no)$/i;
                    enhancedFields.forEach((f: FormField) => {
                        const label = (f.label || '').toLowerCase();
                        const isChargedQ = label.includes('another pi');
                        const isSelfOtherQ = label.includes('self or other') || f.fieldname === 'self_other';
                        if (f.fieldtype !== 'Select' || !(isChargedQ || isSelfOtherQ)) return;
                        const opts = String(f.options || '').split('\n').map(o => o.trim()).filter(Boolean);
                        const pick = opts.find(o => selfLike.test(o)) || opts.find(o => !/other|yes/i.test(o));
                        if (pick) initialData[f.fieldname] = pick;
                    });
                }

                // If launched from Other PI tab, default self_other to "Other" and clear project fields
                if (searchParams.get("other_pi") === "1") {
                    initialData.self_other = "Other";
                    initialData.project_name = "";
                    initialData.project_number = "";
                }

                // Default applicant_webmail to current logged-in user if not already set
                if (!initialData.applicant_webmail && !editDocName && currentUser) {
                    initialData.applicant_webmail = currentUser;
                }

                // Auto-fill applicant details if webmail is prefilled
                if (initialData.applicant_webmail && !editDocName) {
                    try {
                        const result = await fetchPiDetails({ user_email: initialData.applicant_webmail });
                        if (result?.message) {
                            const details = result.message;
                            initialData.applicant_designation = details.designation || "";
                            initialData.applicant_department = details.applicant_department || "";
                        }
                    } catch (err) {
                        console.warn('Could not fetch applicant details:', err);
                    }
                }

                setFormData(initialData);
                setDataLoaded(true);
                setLoading(false);
            }
            if (formDataError) {
                console.error("Failed to load form data:", formDataError);
                setErrorModal({
                    open: true,
                    title: 'Could Not Load Form',
                    message: 'We could not load the reimbursement form. Please try again or contact support if the issue persists.',
                });
                setLoading(false);
            }
        };

        loadFormAndDocument();
    }, [formDataResult, formDataError, editDocName, fetchExistingDoc, projectFromUrl, dataLoaded, fetchProjectDetails, currentUser]);

    // Resolve project title after data is loaded
    useEffect(() => {
        if (!dataLoaded || projectTitle) return;
        const projectNameValue = formData.project_name;
        if (!projectNameValue) return;

        // First try linkOptions lookup
        const option = linkOptions['project_name']?.find(opt => opt.value === projectNameValue);
        if (option?.label) {
            setProjectTitle(option.label);
            return;
        }

        // Fallback: fetch from API
        fetchProjectDetails({
            doctype: 'Project Registration',
            name: projectNameValue
        }).then(res => {
            if (res?.message) {
                const title = res.message.project_title || res.message.title || '';
                if (title) {
                    setProjectTitle(title);
                    // Also inject it into linkOptions so the DynamicFormRenderer can use it!
                    setLinkOptions(prev => {
                        const existingOpts = prev['project_name'] || [];
                        if (!existingOpts.find(opt => opt.value === projectNameValue)) {
                            return {
                                ...prev,
                                'project_name': [...existingOpts, { value: projectNameValue, label: title }]
                            };
                        }
                        return prev;
                    });
                }
            }
        }).catch(() => { });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [dataLoaded, formData.project_name, projectTitle]);

    // Narrow the Account Head dropdown to the Budget Heads actually sanctioned/received
    // for the selected project. Falls back to the full list once the project is cleared,
    // or while the project-scoped list hasn't loaded yet.
    useEffect(() => {
        if (!dataLoaded) return;

        if (!projectNoForHeads) {
            setLinkOptions(prev => ({ ...prev, account_head: allAccountHeadOptions }));
            return;
        }

        const heads = projectBudgetHeadsResult?.message;
        if (!heads) return;

        // No project-scoped heads (e.g. an overhead fund): keep the full list rather than an empty dropdown
        if (heads.length === 0) {
            setLinkOptions(prev => ({ ...prev, account_head: allAccountHeadOptions }));
            return;
        }

        const filtered: LinkOption[] = heads.map(h => ({ value: h.name, label: h.budget_head }));
        setLinkOptions(prev => ({ ...prev, account_head: filtered }));
    }, [dataLoaded, projectNoForHeads, projectBudgetHeadsResult, allAccountHeadOptions]);

    // --- EVENT HANDLERS ---
    const handleChange = useCallback((fieldname: string, value: any) => {
        setFormData(prev => ({ ...prev, [fieldname]: value }));
    }, []);

    const handleFileChange = useCallback((fieldname: string, file: File | null) => {
        setFormData(prev => ({ ...prev, [fieldname]: file }));
    }, []);

    // Handle cascading field changes with side effects (PI details, etc.)
    // Use a ref so the callback always sees the latest linkOptions without re-creating
    const linkOptionsRef = React.useRef(linkOptions);
    linkOptionsRef.current = linkOptions;

    const handleFieldChangeWithSideEffects = useCallback(async (fieldname: string, value: any) => {
        handleChange(fieldname, value);

        try {
            if (fieldname === 'reimbursement_for_id' && value) {
                const result = await fetchPiDetails({ user_email: value });
                if (result?.message) {
                    const details = await withBasics(value, result.message);
                    setFormData(prev => ({
                        ...prev,
                        reimbursement_for_id: value,
                        reimbursement_for_designation: details.designation,
                        reimbursement_for_department: details.department
                    }));
                }
            } else if (fieldname === 'reimbursement_for_id' && !value) {
                setFormData(prev => ({ ...prev, reimbursement_for_id: "", reimbursement_for_designation: "", reimbursement_for_department: "" }));
            }

            // Applying-for beneficiary. The doctype declares fetch_from for these,
            // but that only resolves server-side on save — the form fills linked
            // details explicitly, the same way applicant_webmail does above.
            if (fieldname === 'reimb_applying_for_mail' && value) {
                const result = await fetchPiDetails({ user_email: value });
                if (result?.message) {
                    const basics = await withBasics(value, result.message);
                    setFormData(prev => ({
                        ...prev,
                        reimb_applying_for_mail: value,
                        reimb_applying_for_name: result.message.principal_investigator_name || "",
                        reimb_applying_for_designation: basics.designation,
                        reimb_applying_for_department: basics.department,
                    }));
                }
            } else if (fieldname === 'reimb_applying_for_mail' && !value) {
                setFormData(prev => ({
                    ...prev,
                    reimb_applying_for_mail: "",
                    reimb_applying_for_name: "",
                    reimb_applying_for_designation: "",
                    reimb_applying_for_department: "",
                }));
            }

            if (fieldname === 'applicant_webmail' && value) {
                const result = await fetchPiDetails({ user_email: value });
                if (result?.message) {
                    const details = await withBasics(value, result.message);
                    setFormData(prev => ({
                        ...prev,
                        applicant_webmail: value,
                        applicant_designation: details.designation,
                        applicant_department: details.department
                    }));
                }
            } else if (fieldname === 'applicant_webmail' && !value) {
                setFormData(prev => ({ ...prev, applicant_webmail: "", applicant_designation: "", applicant_department: "" }));
            }


            // When project_name is selected from dropdown → auto-fill project_number
            // project_name is a Link field (dropdown, value = Project ID)
            // project_number is a Data field (needs text value)
            if (fieldname === 'project_name') {
                // Immediately look up label from linkOptions for the header
                const selectedOption = linkOptionsRef.current['project_name']?.find(opt => opt.value === value);
                if (selectedOption?.label) {
                    setProjectTitle(selectedOption.label);
                }

                // Immediately set project_number to the selected ID (value)
                setFormData(prev => ({
                    ...prev,
                    project_name: value,
                    project_number: value
                }));

                if (value) {
                    try {
                        const projectDoc = await fetchProjectDetails({
                            doctype: 'Project Registration',
                            name: value
                        });
                        if (projectDoc?.message) {
                            const pData = projectDoc.message;
                            // If project_no is different from name/ID, update project_number
                            if (pData.project_no && pData.project_no !== value) {
                                setFormData(prev => ({
                                    ...prev,
                                    project_number: pData.project_no
                                }));
                            }
                            // Use project_title from API (overrides linkOptions label if available)
                            const apiTitle = pData.project_title || pData.title;
                            if (apiTitle) {
                                setProjectTitle(apiTitle);
                            }
                        }
                    } catch (err) {
                        console.warn('Could not fetch project details for auto-fill:', err);
                    }
                } else {
                    setProjectTitle('');
                }
            }

        } catch (error) {
            console.error(`Error handling field change for ${fieldname}:`, error);
        }
    }, [handleChange, fetchPiDetails, fetchProjectDetails]);

    // Project staff raise the reimbursement as an Other-PI one for their PI, who picks
    // the project and account head at the "Pending PI Approval" step.
    const projectStaff = useProjectStaffApplicant();
    const staffMode = projectStaff.isProjectStaff;
    const staffPrefilled = React.useRef(false);
    useEffect(() => {
        if (!staffMode || projectStaff.isLoading || !dataLoaded || editDocName || staffPrefilled.current) return;
        staffPrefilled.current = true;
        setFormData(prev => ({ ...prev, self_other: 'Other', project_name: '', project_number: '', account_head: '' }));
        // Goes through the side-effect handler so the PI's designation / department fill in.
        if (projectStaff.piEmail) handleFieldChangeWithSideEffects('reimbursement_for_id', projectStaff.piEmail);
    }, [staffMode, projectStaff.isLoading, projectStaff.piEmail, dataLoaded, editDocName, handleFieldChangeWithSideEffects]);
    const renderedFields = React.useMemo(() => {
        if (!staffMode) return fields;
        const locked = ['self_other', 'project_name', 'project_number', 'account_head',
            ...(projectStaff.piEmail ? ['reimbursement_for_id'] : [])];
        return fields.map(f => (locked.includes(f.fieldname) ? { ...f, read_only: 1, read_only_depends_on: undefined } : f));
    }, [fields, staffMode, projectStaff.piEmail]);

    const handleTableRowChange = useCallback((tableName: string, rowIndex: number, fieldname: string, value: any) => {
        setFormData(prev => {
            const table = [...(prev[tableName] || [])];
            table[rowIndex] = { ...table[rowIndex], [fieldname]: value };
            return { ...prev, [tableName]: table };
        });
    }, []);

    const handleTableFileChange = useCallback((tableName: string, rowIndex: number, fieldname: string, file: File | null) => {
        setFormData(prev => {
            const table = [...(prev[tableName] || [])];
            table[rowIndex] = { ...table[rowIndex], [fieldname]: file };
            return { ...prev, [tableName]: table };
        });
    }, []);

    const addTableRow = useCallback((tableName: string, newRow: Record<string, any>) => {
        setFormData(prev => ({
            ...prev,
            [tableName]: [...(prev[tableName] || []), newRow]
        }));
    }, []);

    const deleteTableRow = useCallback((tableName: string, rowIndex: number) => {
        setFormData(prev => ({
            ...prev,
            [tableName]: (prev[tableName] || []).filter((_: any, i: number) => i !== rowIndex)
        }));
    }, []);

    // The effective doc name: either from URL (?edit=) or from a previous save
    const effectiveDocName = editDocName || savedDocName;

    const handleSave = async () => {
        if (isSubmitting) return;
        setErrorMsg(null);

        // Validate all visible declaration checkboxes are checked before saving
        const uncheckedFields = fields.filter(f =>
            f.fieldtype === 'Check' &&
            isFieldVisible(f, formData) &&
            !(formData[f.fieldname] === 1 || formData[f.fieldname] === '1' || formData[f.fieldname] === true)
        );
        if (uncheckedFields.length > 0) {
            const names = uncheckedFields.map(f => f.label || f.fieldname).join(', ');
            setErrorMsg(`Please select all declaration checkboxes before saving: ${names}`);
            return;
        }

        setIsSubmitting(true);
        try {
            const data = await prepareFormDataForApi(formData);
            let res;

            if (effectiveDocName) {
                data.name = effectiveDocName;
                res = await editForm({ data: JSON.stringify(data) });
            } else {
                res = await saveForm({ data: JSON.stringify(data) });
            }

            if (res?.message?.status === 'success') {
                setIsSaved(true);
                const newDocName = res.message.docname || effectiveDocName;
                if (newDocName) setSavedDocName(newDocName);
                alert(effectiveDocName ? "Reimbursement updated successfully!" : "Draft saved successfully!");
                if (editDocName) {
                    navigate(`/reimbursement/${editDocName}`);
                }
            } else {
                throw new Error(res?.message?.message || "Save failed");
            }
        } catch (err: any) {
            console.error(effectiveDocName ? editError : saveError || err);
            setErrorModal({
                open: true,
                title: 'Submission Failed',
                message: parseFrappeError(err.message || "Unknown error", fields),
            });
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (isSubmitting) return;
        setErrorMsg(null);
        setIsSubmitting(true);
        try {
            const data = await prepareFormDataForApi(formData);
            let saveRes;

            if (effectiveDocName) {
                data.name = effectiveDocName;
                saveRes = await editForm({ data: JSON.stringify(data) });
            } else {
                saveRes = await saveForm({ data: JSON.stringify(data) });
            }

            if (saveRes?.message?.status !== 'success') {
                throw new Error(saveRes?.message?.message || "Save failed during submission");
            }

            const docname = saveRes.message.docname || effectiveDocName;
            if (docname) setSavedDocName(docname);

            const submitRes = await submitForm({ docname });
            if (submitRes?.message?.status === 'success') {
                alert("Reimbursement application submitted successfully!");
                navigate(-1);
            } else {
                throw new Error(submitRes?.message?.message || "Submission failed");
            }
        } catch (err: any) {
            console.error(submitError || err);
            setErrorModal({
                open: true,
                title: 'Submission Failed',
                message: parseFrappeError(err.message || "Please check the console for details.", fields),
            });
        } finally {
            setIsSubmitting(false);
        }
    };

    // --- RENDER LOGIC ---
    if (loading) {
        return (
            <div className="flex items-center justify-center min-h-screen bg-claude-bg">
                <div className="text-center">
                    <div className="animate-spin rounded-full h-12 w-12 border-4 border-[#D97757] border-t-transparent mx-auto"></div>
                    <p className="mt-4 text-lg font-medium text-zinc-700 dark:text-zinc-300">Loading form...</p>
                </div>
            </div>
        );
    }

    return (
        <div className="bg-claude-bg dark:bg-zinc-900 min-h-screen">
            <main className="flex-1 p-0 w-full overflow-hidden">
                <PageHeader
                    title={editDocName ? `Edit Reimbursement` : 'Reimbursement Application'}
                    projectName={projectTitle || linkOptions['project_name']?.find(opt => opt.value === formData.project_name)?.label || formData.project_name}
                    projectNumber={formData.project_number}
                    status={editDocName ? 'Editing' : 'New'}
                    showBack={true}
                />

                <form onSubmit={handleSubmit}>
                    {staffMode && formData.docstatus !== 1 && <ProjectStaffPiNotice piEmail={projectStaff.piEmail} />}
                    <FrappeCard className="space-y-12">
                        <DynamicFormRenderer
                            overheadFund={isOverheadProject}
                            fields={renderedFields}
                            formData={formData}
                            linkOptions={linkOptions}
                            onChange={handleChange}
                            onFileChange={handleFileChange}
                            onTableRowChange={handleTableRowChange}
                            onTableFileChange={handleTableFileChange}
                            onAddTableRow={addTableRow}
                            onDeleteTableRow={deleteTableRow}
                            onFieldChangeWithSideEffects={handleFieldChangeWithSideEffects}
                            readOnly={formData.docstatus === 1}
                            autocompleteFields={AUTOCOMPLETE_FIELDS}
                        />
                    </FrappeCard>

                    {errorMsg && (
                        <div className="mt-6 p-4 rounded-xl border border-red-200 dark:border-red-800/40 bg-red-50 dark:bg-red-950/20 text-red-800 dark:text-red-300 text-sm font-medium whitespace-pre-line">
                            {errorMsg}
                        </div>
                    )}

                    {(!editDocName || formData.docstatus === 0) && (
                        <div className="mt-8 flex justify-end gap-4">
                            <FrappeButton
                                onClick={handleSave}
                                disabled={isSubmitting}
                                className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 hover:bg-zinc-50 dark:bg-zinc-800/50"
                            >
                                {isSubmitting ? 'Saving...' : 'Save Draft'}
                            </FrappeButton>
                            <FrappeButton
                                type="submit"
                                disabled={isSubmitting || !isSaved}
                                className="bg-[#D97757] text-white hover:bg-[#D97757]"
                            >
                                {isSubmitting ? 'Submitting...' : 'Submit Application'}
                            </FrappeButton>
                        </div>
                    )}
                </form>
            </main>

            <ErrorModal
                open={errorModal.open}
                title={errorModal.title}
                message={errorModal.message}
                onClose={() => setErrorModal((prev) => ({ ...prev, open: false }))}
            />
        </div>
    );
};

export default Reimbursement;