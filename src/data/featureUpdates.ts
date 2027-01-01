export type FeatureStatus = "live" | "frontend-only" | "in-progress";

/** Colour of the entry's dot and accent bar on the timeline. Falls back to the status colour. */
export type FeatureAccent =
    | "indigo"
    | "violet"
    | "fuchsia"
    | "pink"
    | "rose"
    | "orange"
    | "amber"
    | "lime"
    | "emerald"
    | "teal"
    | "cyan"
    | "sky";

export interface FeatureUpdate {
    id: string;
    title: string;
    /** YYYY-MM-DD */
    date: string;
    /** HH:mm, 24-hour, IST. Optional: shown only when the time is known. */
    time?: string;
    status: FeatureStatus;
    accent?: FeatureAccent;
    tags: string[];
    summary: string;
    highlights: string[];
    note?: string;
}

export const featureUpdates: FeatureUpdate[] = [
    {
        id: "medical-report-hos-name",
        title: "New HoS R&D Name on the Medical Examination Letter",
        date: "2027-01-01",
        time: "15:27",
        status: "live",
        accent: "teal",
        tags: ["Medical Report", "For R&D Staff"],
        summary: "The medical examination request letter now carries the name of Mr. Manash Jyoti Pathak as Head of Section, R&D.",
        highlights: [
            "The name is updated in both Hindi and English at the top of the letter, on screen and in print",
        ],
    },
    {
        id: "festival-decorations",
        title: "PRAGATI Dresses Up for Festivals",
        date: "2026-12-30",
        status: "live",
        accent: "orange",
        tags: ["Festivals", "Republic Day", "For Everyone"],
        summary: "PRAGATI now celebrates Republic Day, Independence Day, New Year, Bihu, Holi, Diwali and Christmas with greetings, decorations and small animated scenes.",
        highlights: [
            "On Republic Day, a children's parade marches by with a drummer, balloons and a saffron, white and green flypast. It appears from 24 to 26 January",
            "A greeting card appears at the top of your home page, dashboard and profile. Close it with the cross and it stays closed for that festival",
            "The sign-in page, the top bar and your profile picture get matching decorations, which go away by themselves when the festival is over",
        ],
    },
    {
        id: "pragati-loading-screen",
        title: "New PRAGATI Loading Screen",
        date: "2026-12-26",
        status: "live",
        accent: "sky",
        tags: ["Loading Screen", "For Everyone"],
        summary: "PRAGATI now shows its animated logo as soon as you open it, instead of a blank page while the app loads.",
        highlights: [
            "The PRAGATI logo comes alive in 11 different scenes, such as a globe, a rollercoaster and a climb up the stairs. Each load starts with the next scene",
            "It plays in the middle of the screen, and the same animation appears while pages load inside the app, in your light or dark theme",
        ],
    },
    {
        id: "legacy-records",
        title: "Legacy Project Records & Excel Explorer",
        date: "2026-12-30",
        status: "live",
        accent: "amber",
        tags: ["Legacy Records", "For PIs", "For R&D Staff", "Proman", "R&D OPS", "Excel"],
        summary: "Old project workbooks from the Proman and R&D OPS systems can now be opened inside PRAGATI, next to the project they belong to. PIs can browse their own old projects, and R&D staff can manage the legacy Excel files.",
        highlights: [
            "For PIs: My Old Project Excel (in the sidebar for permanent employees) lists your own old Proman and R&D OPS projects, with a filter to show only projects that have an Excel file. Open any workbook to view it without leaving PRAGATI, or download it",
            "For PIs: on My Old Project Excel, the Proman and R&D OPS tabs now show the total sanctioned amount for all listed projects and for each category. The totals change when you tick or untick the Excel file filter, or search",
            "For PIs: open a project on My Old Project Excel to see Received, Used (paid), Committed unpaid and Balance for each budget head in the selected Excel file, above the sheet. Select a head to see its total receipts, refunds, payments and credits",
            "For PIs: a sheet that cannot be totalled reliably shows the reason instead of an amount",
            "For PIs: the Legacy Records tab on a project's details page shows the old project number, old PI, status and title, and opens the old Excel workbook sheet by sheet. The tab appears only for projects that have a legacy record",
            "For R&D staff: Legacy Excel Explorer (Tools menu) is a file-manager view of the Proman and R&D OPS Excel folders, with a breadcrumb, department pane, sortable table, right-click menu and keyboard shortcuts",
            "For R&D staff: upload updated or missing workbooks by drag and drop, with a prompt to replace or skip files that already exist, and create new department or employee folders. Folders created in the tool can be renamed; the original legacy folders cannot",
            "For R&D staff: a legacy file can be deleted from the Explorer, but it is kept in history",
            "For PIs and R&D staff: files of migrated projects show their Pragati project number and Ref, linking straight to the project, and search accepts them too",
            "For PIs and R&D staff: the Legacy Records tab now uses the full page width, and the sheet grid is taller so more rows are visible at once",
        ],
        note: "Only projects that could be matched to an old record show the Legacy Records tab. Old workbooks with no project number in the file name cannot be matched yet. Received, Used and Balance are read from the old Excel ledgers and may differ from the sanctioned amount on record.",
    },
    {
        id: "delegate-account-access",
        title: "Delegate Account Access & Switch Account",
        date: "2026-11-27",
        status: "live",
        accent: "violet",
        tags: ["Delegation", "Roles", "Switch Account"],
        summary: "Give another user access to your account's roles while you are away, and let them switch into it without sharing your password. Found in a new Delegate Account Access tab on the Delegate User page.",
        highlights: [
            "Pick a user, tick the roles to give, set the start and end time and a reason, then press Give access. The page lists the access you have given and received, and Revoke ends a grant early",
            "The person you gave access to sees your account under Switch account in the avatar menu and on their Profile page. A confirmation appears, then the app reloads with that role's menus, dashboard and pending tasks",
            "While acting, the top bar shows whose account you are using, with a Switch back button. You can switch back at any time",
            "They keep their own login. What they approve is recorded under their own name, together with the role they acted as",
            "You can only give roles you hold yourself, access you received cannot be passed on, and access stops by itself when the period ends. Giving or revoking access is not available while you are switched into someone else's account",
            "The page opens with a short collapsible description of how it works, and moving between the Delegate User and Delegate Account Access tabs is instant",
        ],
    },
    {
        id: "permanent-staff-registration",
        title: "Permanent Staff Self-Registration",
        date: "2026-11-27",
        status: "live",
        accent: "teal",
        tags: ["Registration", "Login", "Permanent Staff"],
        summary: "A permanent staff member who signs in with a valid institute email and password but has no account yet is now taken to a registration form instead of seeing an error.",
        highlights: [
            "The form opens only when the institute login is correct and no PRAGATI account exists. A wrong password still shows the usual error",
            "Fill in your name, Employee ID, department and designation. The Employee ID is checked for duplicates as you type",
            "The Head of Department is filled in automatically from the department and cannot be edited; if a department has no head recorded, the field stays empty",
            "PI Initials are suggested from your first and last name (for example HIGU) and checked as you type. If they are taken, the next option is tried automatically, and you can also type your own 4 letters. The middle name is only used to settle a clash",
            "After registering you are signed in straight away",
        ],
    },
    {
        id: "currency-converter",
        title: "Currency Rates & Converter",
        date: "2026-11-19",
        time: "14:53",
        status: "live",
        accent: "orange",
        tags: ["Currency", "Converter", "Direct Purchase"],
        summary: "Check current exchange rates and convert amounts from a movable window opened by the $₹ icon in the top bar, available to R&D staff, permanent employees, Heads, Dean and Associate Deans.",
        highlights: [
            "Convert between INR and any currency in either direction, or between two foreign currencies on the Other ⇄ Other tab",
            "Search currencies by code or full name, pick the rate date (today by default) and see the latest rates for USD, EUR, GBP, JPY, AUD, CAD, SGD, CHF and AED with country flags",
            "Rates are fetched fresh every time the window opens; Refresh shows when they were last updated in IST",
            "The window can be dragged and resized, and stays open while you work on the page behind it",
            "On the Direct Purchase form, choosing a foreign purchase or a currency other than INR shows the current rate below Quoted Price In Currency and a notice pointing to the $₹ icon",
        ],
    },
    {
        id: "reimbursement-auto-budget-head",
        title: "Reimbursement: Budget Head Pre-selected for Commitment",
        date: "2026-11-19",
        time: "14:53",
        status: "live",
        accent: "teal",
        tags: ["Reimbursement", "Commitment", "Budget Head"],
        summary: "When R&D staff make a commitment on a Reimbursement, the Budget Head chosen at approval is selected automatically.",
        highlights: [
            "The account head picked by the approver is pre-selected in the Make Commitment form",
            "The Record Payment box now appears only once a commitment exists, instead of showing a placeholder message",
        ],
    },
    {
        id: "independent-researcher-inspired-faculty-registration",
        title: "Independent Researchers & Inspired Faculty Can Now Apply for Projects",
        date: "2026-09-28",
        time: "16:32",
        status: "live",
        accent: "sky",
        tags: ["Project Registration", "Independent Researcher", "Inspired Faculty"],
        summary: "Independent Researchers and Inspired Faculty can now register projects through the portal, with a mentor assigned to review and approve on their behalf.",
        highlights: [
            "Independent Researcher gets its own dashboard to track and manage their applications",
            "A Mentor field appears on Project Registration for both roles, pre-filled from your assigned mentor and editable if it needs to change",
            "Mentor is required before the application can be sent for endorsement",
        ],
    },
    {
        id: "employee-id-card",
        title: "Employee ID Card",
        date: "2026-09-21",
        time: "10:38",
        status: "live",
        accent: "indigo",
        tags: ["ID Card", "Project Staff", "HR"],
        summary: "Project staff can request their Employee ID Card in the portal, and HR can verify it and produce the printable card.",
        highlights: [
            "Request your ID card from your dashboard, with your details pre-filled from your staff record",
            "Pick your Designation and Department from searchable lists",
            "HR verifies the request or sends it back with a comment, and you are alerted when it is returned, verified or generated",
            "HR generates the front-and-back card as PNG, PDF or a ZIP download",
        ],
    },
    {
        id: "secure-attachments",
        title: "Secure Attachment Access",
        date: "2026-09-21",
        time: "09:03",
        status: "live",
        accent: "teal",
        tags: ["Attachments", "Security"],
        summary: "Uploaded files now open through the portal instead of directly from file storage.",
        highlights: [
            "You need to be logged in to open an attachment",
            "Access follows the permissions of the document the file belongs to",
            "PDFs and images open in the browser; other file types download",
        ],
    },
    {
        id: "selection-committee-report",
        title: "Selection Committee Report",
        date: "2026-09-21",
        time: "11:10",
        status: "live",
        accent: "violet",
        tags: ["Selection Committee", "Print"],
        summary: "The report page is tidier and its printout is more reliable.",
        highlights: [
            "Download PDF is laid out so the sidebar and header no longer affect the printed pages",
            "Only one Activity Log button now, instead of two overlapping ones",
            "A comment is required for every action: Submit, Approve, Reject, Recommend and Send for Director Approval",
        ],
    },
    {
        id: "overhead-funds",
        title: "Professional & Departmental Development Funds",
        date: "2026-09-20",
        time: "19:22",
        status: "live",
        accent: "orange",
        tags: ["Projects", "Funds", "Overhead"],
        summary: "Overhead funds now appear as projects, so they can be spent from and approved like any other project.",
        highlights: [
            "Faculty see their Professional Development Fund and department heads see their Departmental Development Fund, under a new Overhead tab",
            "Applications such as Travel, Reimbursement, Indent and Direct Purchase can be raised against them, with the account head fixed to Overhead",
            "Balance, ledger and payments come from the accounts service; there are no sanction, loan or fund-received steps for these funds",
            "R&D approvers get an Overhead tab in Pending Task and Task Registry",
        ],
    },
    {
        id: "tada-advance-taken",
        title: "TA/DA Settlement: Advance Taken",
        date: "2026-09-20",
        time: "19:22",
        status: "live",
        accent: "sky",
        tags: ["Travel", "TA/DA"],
        summary: "A settlement no longer shows an advance you never took.",
        highlights: [
            "Advance Taken is now 0 unless the Travel application asked for an advance",
            "Previously the trip estimate could be filled in even when no advance was requested, making it look like you owed money back",
        ],
    },
    {
        id: "deposit-slips-fund-received",
        title: "Deposit Slips & Fund Received",
        date: "2026-09-18",
        time: "12:57",
        status: "live",
        accent: "emerald",
        tags: ["Deposit Slip", "Fund Received"],
        summary: "Deposit slips match the physical slip more closely, and Fund Received is easier to work with.",
        highlights: [
            "D Consultancy deposit slips now have IT TDS, GST TDS, Amount Actually Received and Other Deductions fields, and paise are no longer lost to rounding",
            "HoS can edit every line item on a deposit slip",
            "Research Consultancy and D Consultancy deposit slips no longer auto-calculate amounts (D Consultancy keeps two derived totals)",
            "Fund Received shows the real validation error, has a searchable Project Number in Additional Credits, and finds deposit slips with a damaged reference",
        ],
    },
    {
        id: "comments-activity-log",
        title: "Required Comments & Activity Log",
        date: "2026-09-16",
        time: "17:01",
        status: "live",
        accent: "pink",
        tags: ["Workflow", "Comments", "Activity Log"],
        summary: "Comments on workflow actions are now saved consistently and shown in the Activity Log.",
        highlights: [
            "Every action popup (submit, approve, reject, forward, put back) requires a comment before you can confirm",
            "Comments appear as normal comments in the Activity Log, not mixed into workflow updates",
            "The Activity Log has a Comments / All filter, with Comments shown first",
            "A floating Activity Log button is now on Project Staff Resignation, Project Staff Joining and Fund Received",
            "Project Staff Resignation actions no longer fail when a comment is sent",
        ],
    },
    {
        id: "pending-task-task-registry",
        title: "Pending Task & Task Registry",
        date: "2026-09-16",
        time: "00:35",
        status: "live",
        accent: "cyan",
        tags: ["Pending Task", "Task Registry"],
        summary: "Both pages load faster and are easier to navigate.",
        highlights: [
            "Tasks are sorted into Research, Consultancy and Others by the server, so the pages load faster",
            "A new module filter shows how many tasks each module has",
            "Task Registry keeps your tab, filters and search in the address, so going back keeps your place",
            "Top Up Fellowship can be printed from Task Registry using the real print format",
        ],
    },
    {
        id: "salary-module",
        title: "Salary Module Updates",
        date: "2026-09-11",
        time: "10:57",
        status: "live",
        accent: "amber",
        tags: ["Salary", "Payroll"],
        summary: "More control over payroll, and fewer ways to pay the wrong person.",
        highlights: [
            "Basic salary is editable, and the change flows through pro-rata basic, P-Tax, gross and net pay, exports and the payslip",
            "Research and Consultancy payrolls are separate tabs, so the payment register can no longer mix the two",
            "Tenure gaps and months worked are shown, and the BMR confirmation uses gross pay",
            "IFSC code and scheme number are in the exports, and a project number is highlighted once its salary is marked Paid",
            "The Processed tab keeps every detail captured at commit time, and P-Tax slabs now match the Assam rates",
        ],
    },
    {
        id: "leave-balance-for-approvers",
        title: "Leave Module: Applicant's Leave Balance",
        date: "2026-09-11",
        time: "13:14",
        status: "live",
        accent: "rose",
        tags: ["Leave", "Approvals"],
        summary: "Approvers can see the applicant's leave balance before deciding.",
        highlights: [
            "Every approver in the Leave Module chain sees the balance before, the leave applied and the balance after",
            "Project Staff Resignation cards in Pending Applications now open the resignation form",
        ],
    },
    {
        id: "printable-forms",
        title: "Printable Forms",
        date: "2026-08-30",
        time: "14:10",
        status: "live",
        accent: "fuchsia",
        tags: ["Print", "PDF"],
        summary: "More forms can be printed or saved as a PDF.",
        highlights: [
            "Loan Request, Top-Up Fellowship, Recruitment Adhoc Contractual and Advance Settlement now have print and PDF options",
        ],
    },
    {
        id: "student-profile",
        title: "Student Profile & Add Student",
        date: "2026-08-28",
        status: "live",
        accent: "lime",
        tags: ["Student", "Profile"],
        summary: "Students now have their own profile in the portal.",
        highlights: [
            "PIs can add a student to their project",
            "Students fill in their own profile details",
            "Students see their profile information on their Profile page",
            "Students can now apply for applications under their assigned project",
        ],
    },
    {
        id: "other-pi",
        title: "Other-PI",
        date: "2026-08-27",
        time: "14:15",
        status: "live",
        accent: "violet",
        tags: ["Other-PI"],
        summary: "Requests can be sent to another PI for approval instead of your own.",
        highlights: [
            "Works across Travel, Reimbursement, Indent Forms and Direct Purchase",
            "Easier search when picking the other PI",
            "The other PI can approve a request directly against one of their own projects",
            "Direct Purchase is now included in this flow",
        ],
    },
    {
        id: "cancellation-status",
        title: "Cancellation Status & Requests Tracking",
        date: "2026-08-21",
        status: "live",
        accent: "rose",
        tags: ["Cancellation", "Workflow"],
        summary: "See exactly where your cancellation requests stand, at every step.",
        highlights: [
            "Clear status: requested, cancelled, or rejected",
            "A dedicated tab listing all the cancellation requests you've raised",
            "See who a request is with, and why it was accepted or rejected",
        ],
    },
    {
        id: "track-application",
        title: "Track Application",
        date: "2026-08-27",
        time: "09:48",
        status: "live",
        accent: "indigo",
        tags: ["Applications", "Search"],
        summary: "Look up any application and see exactly where it stands.",
        highlights: [
            "Search for any application and check its current status",
            "See who it's currently pending with",
            "View its full history in one place",
        ],
    },
];
