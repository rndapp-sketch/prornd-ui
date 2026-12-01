/** Application types that open this list first. Each maps to its Frappe doctype, the route of an
 *  existing record and the route of the blank form. */
export const APPLICATION_LIST_TYPES: Record<string, { doctype: string; open: (name: string) => string; create: string }> = {
  "Direct Purchase": { doctype: "Direct Purchase", open: (n) => `/direct-purchase/${n}`, create: "/direct-purchase" },
  "Indent General Form": { doctype: "Indent General Form", open: (n) => `/indent-general-form-details/${n}`, create: "/indent-general-form" },
  "Indent Cum Sanction Sheet": { doctype: "Indent Cum Sanction Sheet", open: (n) => `/indent-cum-sanction-sheet?edit=${n}`, create: "/indent-cum-sanction-sheet" },
  Travel: { doctype: "Travel", open: (n) => `/travel/${n}`, create: "/travel" },
  Reimbursement: { doctype: "Reimbursement", open: (n) => `/reimbursement/${n}`, create: "/reimbursement" },
};
