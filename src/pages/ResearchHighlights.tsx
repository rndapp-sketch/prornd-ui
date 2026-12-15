import React, { useMemo, useState } from "react";
import { useFrappeGetCall, useFrappePostCall } from "frappe-react-sdk";
import { useDebounce } from "use-debounce";
import { ChevronDown, ChevronUp, Download, Highlighter, Loader2, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { researchHighlightAPI } from "@/services/apiService";
import { DEFAULT_HIGHLIGHT_COLOR, highlightProjectNo, normalizeProjectNo, useResearchHighlights, type ResearchHighlight } from "@/hooks/useResearchHighlights";
import { CONSULTANCY_TO_RESEARCH_PROJECTS } from "@/constants/consultancyToResearchProjects";

const DEFAULT_COLOR = DEFAULT_HIGHLIGHT_COLOR;
const PROJECT_CATEGORIES = ["Research", "Consultancy"];
const PAGE_SIZES = [10, 25, 50];

type SortColumn = "select_color_to_highlight" | "project_no" | "project_title" | "title" | "project_category" | "description";
const COLUMNS: { key: SortColumn; label: string }[] = [
    { key: "select_color_to_highlight", label: "Color" },
    { key: "project_no", label: "Project No." },
    { key: "project_title", label: "Project Title" },
    { key: "title", label: "Title" },
    { key: "project_category", label: "Category" },
    { key: "description", label: "Description" },
];
const SWATCHES = ["#28a745", "#007bff", "#ffc107", "#fd7e14", "#dc3545", "#6f42c1", "#20c997"];

const emptyForm = {
    /** Project Registration document id (the doctype field is a Link) */
    project_number: "",
    title: "",
    select_color_to_highlight: DEFAULT_COLOR,
    project_category: "Research",
    description: "",
};
type Form = typeof emptyForm;

const toForm = (h: ResearchHighlight): Form => ({
    project_number: h.project_number || highlightProjectNo(h),
    title: h.title || "",
    select_color_to_highlight: h.select_color_to_highlight || DEFAULT_COLOR,
    project_category: PROJECT_CATEGORIES.includes(h.project_category || "") ? h.project_category! : PROJECT_CATEGORIES[0],
    description: h.description || "",
});

const inputCls =
    "h-10 w-full rounded-[0.4375rem] border-[1.5px] border-[#E4E4E7] dark:border-[#3F3F46] bg-white dark:bg-[#27272A] px-3 text-[13px] font-semibold text-[#27272A] dark:text-[#F4F4F5] focus:outline-none focus:border-[#4A6CF7] focus:ring-[3px] focus:ring-[#4A6CF7]/10";
const thCls =
    "px-3 py-2 text-left text-[10px] font-extrabold uppercase tracking-wider text-[#1E3A8A] dark:text-[#C7D2FE] border-r last:border-r-0 border-[#C7D2FE]/70 dark:border-[#4A6CF7]/25";
const hintCls = "-mt-1 mb-1.5 text-xs text-zinc-500 dark:text-zinc-400";
const tdCls = "px-3 py-1 text-xs text-zinc-700 dark:text-zinc-300";

const errorText = (e: any): string => {
    try {
        const server = JSON.parse(JSON.parse(e?._server_messages)[0])?.message;
        if (server) return server.replace(/<[^>]+>/g, "");
    } catch { /* no server message */ }
    return e?.message || e?.exception || "Request failed";
};

/** The endpoints may report failure inside a 200 response. */
const assertOk = (res: any) => {
    if (res?.message?.status === "error") throw new Error(res.message.message || "Request failed");
};

function ProjectPicker({ label, onType, onPick }: {
    label: string;
    onType: (text: string) => void;
    onPick: (project: { name: string; project_no: string; project_title?: string }) => void;
}) {
    const [open, setOpen] = useState(false);
    const [query] = useDebounce(label.trim(), 300);
    const { data } = useFrappeGetCall<{ message: { name: string; project_no?: string; project_title?: string }[] }>(
        "frappe.client.get_list",
        {
            doctype: "Project Registration",
            fields: '["name","project_no","project_title"]',
            filters: JSON.stringify([["Project Registration", "project_no", "like", `%${query}%`]]),
            order_by: "creation desc",
            limit_page_length: 10,
        },
        open && query ? undefined : null,
    );
    const options = (data?.message ?? []).filter((p) => p.project_no);

    return (
        <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-zinc-400" />
            <input
                value={label}
                onChange={(e) => { onType(e.target.value); setOpen(true); }}
                onFocus={() => setOpen(true)}
                onBlur={() => setTimeout(() => setOpen(false), 150)}
                placeholder="Type to search project number"
                className={`${inputCls} pl-9`}
            />
            {open && options.length > 0 && (
                <ul className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-lg">
                    {options.map((p) => (
                        <li key={p.name}>
                            <button
                                type="button"
                                onMouseDown={() => { onPick({ ...p, project_no: p.project_no! }); setOpen(false); }}
                                className="block w-full px-3 py-2 text-left hover:bg-[#EEF2FF] dark:hover:bg-zinc-800"
                            >
                                <span className="block font-mono text-xs font-bold text-zinc-900 dark:text-zinc-100">{p.project_no}</span>
                                <span className="block truncate text-xs text-zinc-500">{p.project_title}</span>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}

export default function ResearchHighlights() {
    const { highlights, highlightOf, error, isLoading, mutate } = useResearchHighlights();

    // null = form closed, "" = creating, otherwise the record name being edited
    const [editing, setEditing] = useState<string | null>(null);
    const [form, setForm] = useState<Form>(emptyForm);
    const [original, setOriginal] = useState<Form>(emptyForm);
    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState("");
    // What the project box shows (project number); form.project_number holds the document id.
    const [projectLabel, setProjectLabel] = useState("");
    const [projectTitle, setProjectTitle] = useState("");
    const [search, setSearch] = useState("");

    // null = the order the server returned
    const [sort, setSort] = useState<{ key: SortColumn; asc: boolean } | null>(null);
    const toggleSort = (key: SortColumn) => {
        setSort((s) => ({ key, asc: s?.key === key ? !s.asc : true }));
        setPage(1);
    };

    const rows = useMemo(() => {
        const q = search.trim().toLowerCase();
        const matches = !q ? highlights : highlights.filter((h) =>
            [highlightProjectNo(h), h.project_title, h.title, h.project_category, h.description]
                .some((v) => v?.toLowerCase().includes(q)),
        );
        if (!sort) return matches;
        const value = (h: ResearchHighlight) => (sort.key === "project_no" ? highlightProjectNo(h) : h[sort.key]) || "";
        return [...matches].sort((a, b) => value(a).localeCompare(value(b), undefined, { numeric: true }) * (sort.asc ? 1 : -1));
    }, [highlights, search, sort]);

    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);
    const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
    // Clamp, so deleting the last row of the last page does not leave an empty page.
    const currentPage = Math.min(page, pageCount);
    const pageStart = (currentPage - 1) * pageSize;
    const pageRows = rows.slice(pageStart, pageStart + pageSize);

    const { call: createCall } = useFrappePostCall(researchHighlightAPI.create);
    const { call: updateCall } = useFrappePostCall(researchHighlightAPI.update);
    const { call: deleteCall } = useFrappePostCall(researchHighlightAPI.remove);

    const set = (key: keyof Form, value: string) => setForm((f) => ({ ...f, [key]: value }));

    // One-time import of the projects that used to be hard-coded in the Salary Module.
    const { call: getList } = useFrappePostCall<{ message: { name: string; project_no: string }[] }>("frappe.client.get_list");
    const [importing, setImporting] = useState(false);
    const notImported = CONSULTANCY_TO_RESEARCH_PROJECTS.filter((p) => !highlightOf(p.newNo));

    const importConverted = async () => {
        if (!window.confirm(`Create highlights for the Consultancy → Research projects that are not in the list yet (${notImported.length})?`)) return;
        setImporting(true);
        try {
            // Staff records may still carry the old project number, so import both where they exist.
            const numbers = CONSULTANCY_TO_RESEARCH_PROJECTS.flatMap((p) => [p.newNo, p.oldNo]).filter(Boolean);
            const found = (await getList({
                doctype: "Project Registration",
                filters: [["project_no", "in", numbers]],
                fields: ["name", "project_no"],
                limit_page_length: 0,
            }))?.message ?? [];
            const idByNo = new Map(found.map((p) => [normalizeProjectNo(p.project_no), p.name]));

            let created = 0;
            const problems: string[] = [];
            for (const p of CONSULTANCY_TO_RESEARCH_PROJECTS) {
                if (!idByNo.has(normalizeProjectNo(p.newNo)) && !idByNo.has(normalizeProjectNo(p.oldNo))) {
                    problems.push(`${p.newNo}: not found in Project Registration`);
                    continue;
                }
                for (const no of [p.newNo, p.oldNo]) {
                    const id = idByNo.get(normalizeProjectNo(no));
                    if (!id || highlightOf(no)) continue;
                    // If one of the two numbers is already highlighted by hand, copy its settings to the other.
                    const existing = highlightOf(p.newNo) || highlightOf(p.oldNo);
                    try {
                        assertOk(await createCall({
                            project_number: id,
                            title: existing?.title || "Consultancy → Research",
                            project_category: existing?.project_category || "Research",
                            select_color_to_highlight: existing?.select_color_to_highlight || DEFAULT_HIGHLIGHT_COLOR,
                            description: existing?.description || (p.oldNo ? `Converted from consultancy project ${p.oldNo}` : "Converted from consultancy to research"),
                        }));
                        created++;
                    } catch (err) {
                        problems.push(`${no}: ${errorText(err)}`);
                    }
                }
            }
            await mutate();
            window.alert([`${created} highlight(s) created.`, ...problems].join("\n"));
        } catch (err) {
            window.alert(errorText(err));
        } finally {
            setImporting(false);
        }
    };

    const openForm = (h?: ResearchHighlight) => {
        const next = h ? toForm(h) : emptyForm;
        setForm(next);
        setOriginal(next);
        setFormError("");
        setProjectLabel(h ? highlightProjectNo(h) : "");
        setProjectTitle(h?.project_title || "");
        setEditing(h ? h.name : "");
        window.scrollTo({ top: 0, behavior: "smooth" });
    };

    const save = async (e: React.FormEvent) => {
        e.preventDefault();
        const projectId = form.project_number.trim();
        if (!projectId) { setFormError("Select a project number from the list."); return; }
        if (highlights.some((h) => h.name !== editing && highlightProjectNo(h) === projectLabel.trim())) {
            setFormError("This project already has a highlight. Edit that one instead.");
            return;
        }
        setSaving(true);
        setFormError("");
        try {
            const values: Form = { ...form, project_number: projectId };
            if (editing) {
                const changed = Object.fromEntries(
                    Object.entries(values).filter(([k, v]) => v !== original[k as keyof Form]),
                );
                if (Object.keys(changed).length > 0) assertOk(await updateCall({ name: editing, ...changed }));
            } else {
                assertOk(await createCall(values));
            }
            await mutate();
            setEditing(null);
        } catch (err) {
            setFormError(errorText(err));
        } finally {
            setSaving(false);
        }
    };

    const remove = async (h: ResearchHighlight) => {
        if (!window.confirm(`Delete the highlight for ${highlightProjectNo(h) || h.name}?`)) return;
        try {
            assertOk(await deleteCall({ name: h.name }));
            await mutate();
        } catch (err) {
            window.alert(errorText(err));
        }
    };

    return (
        <div className="min-h-screen bg-[#FAFAF9] dark:bg-[#18181B] p-3 space-y-3">
            <PageHeader title="Research Highlights">
                {!isLoading && !error && notImported.length > 0 && (
                    <button onClick={importConverted} disabled={importing} className="inline-flex h-9 items-center gap-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-4 text-xs font-bold uppercase tracking-wide text-zinc-700 dark:text-zinc-200 shadow-sm hover:bg-zinc-50 disabled:opacity-50">
                        {importing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                        {importing ? "Importing..." : `Import Consultancy → Research (${notImported.length})`}
                    </button>
                )}
                {editing === null && (
                    <button onClick={() => openForm()} className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#D97757] px-4 text-xs font-bold uppercase tracking-wide text-white shadow-sm hover:bg-opacity-90">
                        <Plus className="h-4 w-4" /> Add highlight
                    </button>
                )}
            </PageHeader>

            {editing !== null && (
                <form onSubmit={save} className="form-section-card">
                    <div className="form-section-header rounded-t-2xl">
                        <div className="form-section-header-accent" />
                        <div>
                            <h2 className="form-section-title">{editing ? "Edit payroll highlight" : "New payroll highlight"}</h2>
                            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">Mark a project so its staff stand out in the Salary Module.</p>
                        </div>
                        <button type="button" onClick={() => setEditing(null)} aria-label="Close" className="ml-auto text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200">
                            <X className="h-4 w-4" />
                        </button>
                    </div>
                    <div className="form-section-body space-y-4">
                        <div className="grid gap-4 md:grid-cols-3">
                            <div>
                                <label className="field-label">Project Number <span className="text-red-500">*</span></label>
                                <p className={hintCls}>Search and select the project whose staff you want to highlight.</p>
                                <ProjectPicker
                                    label={projectLabel}
                                    onType={(text) => { setProjectLabel(text); setProjectTitle(""); set("project_number", ""); }}
                                    onPick={(p) => { setProjectLabel(p.project_no); setProjectTitle(p.project_title || ""); set("project_number", p.name); }}
                                />
                                {projectTitle && <p className="mt-1 truncate text-xs text-zinc-500" title={projectTitle}>{projectTitle}</p>}
                            </div>
                            <div>
                                <label className="field-label">Title</label>
                                <p className={hintCls}>A short name, shown in the Salary Module colour legend.</p>
                                <input value={form.title} maxLength={140} onChange={(e) => set("title", e.target.value)} placeholder="Short title" className={inputCls} />
                            </div>
                            <div>
                                <label className="field-label">Project Category</label>
                                <p className={hintCls}>Whether this is a Research or Consultancy project.</p>
                                <select value={form.project_category} onChange={(e) => set("project_category", e.target.value)} className={inputCls}>
                                    {PROJECT_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                                </select>
                            </div>
                        </div>

                        <div className="grid gap-4 md:grid-cols-3">
                            <div className="md:col-span-2">
                                <label className="field-label">Description</label>
                                <p className={hintCls}>Notes for staff. Appears when hovering over a highlighted salary row.</p>
                                <textarea rows={3} value={form.description} onChange={(e) => set("description", e.target.value)} className={`${inputCls} !h-auto resize-none py-2`} />
                            </div>
                            <div>
                                <label className="field-label">Highlight Color</label>
                                <p className={hintCls}>Row colour in the salary register. Pick a preset or a custom colour.</p>
                                <div className="flex flex-wrap items-center gap-2">
                                    {SWATCHES.map((c) => (
                                        <button
                                            key={c}
                                            type="button"
                                            onClick={() => set("select_color_to_highlight", c)}
                                            aria-label={`Use colour ${c}`}
                                            className={`h-7 w-7 rounded-full border-2 border-white dark:border-zinc-900 ${form.select_color_to_highlight.toLowerCase() === c ? "ring-2 ring-[#4A6CF7]" : "ring-1 ring-black/10"}`}
                                            style={{ backgroundColor: c }}
                                        />
                                    ))}
                                    <input type="color" value={form.select_color_to_highlight} onChange={(e) => set("select_color_to_highlight", e.target.value)} className="h-8 w-12 cursor-pointer rounded border border-zinc-300 bg-transparent" aria-label="Custom colour" />
                                </div>
                                {/* How the row will look in the salary register */}
                                <div
                                    className="mt-3 rounded-md px-3 py-2 text-xs font-semibold text-zinc-900"
                                    style={{
                                        backgroundColor: `color-mix(in srgb, ${form.select_color_to_highlight} 28%, white)`,
                                        boxShadow: `inset 6px 0 0 0 ${form.select_color_to_highlight}`,
                                    }}
                                >
                                    <span className="ml-1.5">Salary row preview · {projectLabel || "Project number"}</span>
                                </div>
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-zinc-100 dark:border-zinc-700 pt-4">
                            {formError && <p className="mr-auto text-sm font-semibold text-red-600">{formError}</p>}
                            <button type="button" onClick={() => setEditing(null)} className="h-9 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-4 text-xs font-bold uppercase tracking-wide text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50">Cancel</button>
                            <button type="submit" disabled={saving} className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#D97757] px-5 text-xs font-bold uppercase tracking-wide text-white shadow-sm disabled:opacity-50">
                                {saving && <Loader2 className="h-4 w-4 animate-spin" />} {saving ? "Saving..." : "Save"}
                            </button>
                        </div>
                    </div>
                </form>
            )}

            <div className="form-section-card">
                <div className="form-section-header flex-wrap rounded-t-2xl">
                    <div className="form-section-header-accent" />
                    <h2 className="form-section-title">Highlighted projects</h2>
                    <span className="rounded-full bg-[#4A6CF7]/10 px-2 py-0.5 text-[10px] font-extrabold text-[#1E3A8A] dark:text-[#C7D2FE]">{highlights.length}</span>
                    {(sort || search) && (
                        <button
                            type="button"
                            onClick={() => { setSort(null); setSearch(""); setPage(1); }}
                            className="ml-auto h-9 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 text-xs font-bold text-zinc-700 dark:text-zinc-200 hover:border-[#D97757] hover:text-[#D97757]"
                        >
                            Reset
                        </button>
                    )}
                    <div className={`relative w-full sm:w-64 ${sort || search ? "" : "ml-auto"}`}>
                        <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
                        <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search..." className={`${inputCls} !h-9 pl-9`} />
                    </div>
                </div>
                <div className="form-section-body">
                    <p className="mb-3 text-xs text-zinc-500 dark:text-zinc-400">
                        Staff on these projects are shown in the chosen colour in the Salary Module payroll.
                    </p>
                    {isLoading ? (
                        <div className="flex h-40 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-[#D97757]" /></div>
                    ) : error ? (
                        <p className="text-sm text-red-600">Could not load highlights: {errorText(error)}</p>
                    ) : rows.length === 0 ? (
                        <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-zinc-200 dark:border-zinc-700 p-10 text-zinc-500">
                            <Highlighter className="h-8 w-8 text-zinc-300" />
                            <p className="text-sm">{highlights.length === 0 ? "No highlights yet." : "No highlights match your search."}</p>
                        </div>
                    ) : (
                        <div className="overflow-x-auto rounded-lg border border-[#E4E4E7] dark:border-[#3F3F46]">
                            <table className="w-full">
                                <thead className="bg-[#EEF2FF] dark:bg-[#1E3A8A]/20">
                                    <tr>
                                        {COLUMNS.map((c) => (
                                            <th key={c.key} className={thCls} aria-sort={sort?.key === c.key ? (sort.asc ? "ascending" : "descending") : undefined}>
                                                <button type="button" onClick={() => toggleSort(c.key)} className="inline-flex items-center gap-1 uppercase hover:text-[#D97757]">
                                                    {c.label}
                                                    {sort?.key === c.key && (sort.asc ? <ChevronUp className="h-3 w-3 text-[#D97757]" /> : <ChevronDown className="h-3 w-3 text-[#D97757]" />)}
                                                </button>
                                            </th>
                                        ))}
                                        <th className={thCls}>Action</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-zinc-200 dark:divide-zinc-700">
                                    {pageRows.map((h) => (
                                        <tr key={h.name} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/50">
                                            <td className={tdCls}>
                                                <span
                                                    className="block h-3.5 w-8 rounded border border-black/10"
                                                    style={{ backgroundColor: h.select_color_to_highlight || "transparent" }}
                                                    title={h.select_color_to_highlight}
                                                />
                                            </td>
                                            <td className={`${tdCls} font-mono font-bold whitespace-nowrap`}>{highlightProjectNo(h) || "—"}</td>
                                            <td className={tdCls}><div className="max-w-[340px] truncate" title={h.project_title}>{h.project_title || "—"}</div></td>
                                            <td className={`${tdCls} font-semibold`}><div className="max-w-[200px] truncate" title={h.title}>{h.title || "—"}</div></td>
                                            <td className={tdCls}>
                                                {h.project_category ? (
                                                    <span className="rounded-full bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 text-[11px] font-bold">{h.project_category}</span>
                                                ) : "—"}
                                            </td>
                                            <td className={tdCls}><div className="max-w-[260px] truncate" title={h.description}>{h.description || "—"}</div></td>
                                            <td className={`${tdCls} whitespace-nowrap`}>
                                                <button onClick={() => openForm(h)} className="p-1 align-middle text-zinc-500 hover:text-[#D97757]" aria-label="Edit"><Pencil className="h-3.5 w-3.5" /></button>
                                                <button onClick={() => remove(h)} className="p-1 align-middle text-zinc-500 hover:text-red-600" aria-label="Delete"><Trash2 className="h-3.5 w-3.5" /></button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                    {!isLoading && !error && rows.length > 0 && (
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-600 dark:text-zinc-400">
                            <span>Showing {pageStart + 1}–{pageStart + pageRows.length} of {rows.length}</span>
                            <div className="flex items-center gap-2">
                                <label className="flex items-center gap-1.5">
                                    Rows per page
                                    <select
                                        value={pageSize}
                                        onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}
                                        className="h-8 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-1.5 font-semibold"
                                    >
                                        {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
                                    </select>
                                </label>
                                <button type="button" onClick={() => setPage(currentPage - 1)} disabled={currentPage === 1} className="h-8 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 font-bold disabled:opacity-40">Previous</button>
                                <span className="font-semibold">Page {currentPage} of {pageCount}</span>
                                <button type="button" onClick={() => setPage(currentPage + 1)} disabled={currentPage === pageCount} className="h-8 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 font-bold disabled:opacity-40">Next</button>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
