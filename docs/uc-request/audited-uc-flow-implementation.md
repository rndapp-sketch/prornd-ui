# Audited UC: Approval Flow

**Status:** built and tested on the local site (15 Dec 2026). Not yet on the test server. The CA request letter still has to be added to the UC Format Library (section 8).
**Applies to:** UC Request with UC Type = **Audited UC** only
**Other UC types:** Revised, Intermediate and Final UC now have the same Registrar and Dean stages (section 9)

---

## 1. The flow

**Part 1: Permission to audit**

```
PI submits → Staff → HoS → Dean approves
```

**Part 2: Audit by the CA** (repeats until the PI finalizes)

```
Staff makes the CA request letter
   → Sent to CA
   → CA returns the audited UC
   → Staff checks    ── mistake → back to CA
   → PI checks       ── mistake → back to Staff, or back to CA
   → PI finalizes
   → CA signs the finalized UC
```

**Part 3: Final approval**

```
HoS → Sent to Registrar → back from Registrar → Dean approves
   → Staff uploads the signed scan and notifies the PI to collect → Completed
```

### What is different from before

| | Before | Now |
|---|---|---|
| PI verification | Before HoS | After the CA has prepared the UC |
| CA | One offline stage shared with Registrar, HoS and Dean signatures | Its own stages, with every correction round recorded |
| Registrar | Part of the CA stage | Its own stage |
| HoS and Dean | Approve once | Approve twice: before the audit, and on the final audited UC |
| Request letter to the CA | Made outside Pragati | Made in Pragati from the office's Word file, or uploaded as a PDF |

The CA and the Registrar do not log in. Staff records what was sent and what came back. For the CA, the PI can record it too.

## 2. Stages

| # | Stage | With | Buttons | Goes to |
|---|---|---|---|---|
| 1 | Draft | PI | Submit | 2 |
| 2 | Pending Staff Review | Staff | **Forward to HoS** | 3 |
| | | | Reject | Rejected |
| 3 | Pending HoS Approval | HoS | Forward | 4 |
| | | | Reject | Rejected |
| 4 | Pending Dean Approval | Dean | Approve | 5 |
| | | | Reject | Rejected |
| 5 | Pending CA Audit Dispatch | Staff | **Send to CA** (needs the CA's address and the letter) | 6 |
| 6 | **Sent to CA (Offline)** | CA; updated by Staff or PI | **Received from CA** (needs the CA's file) | 7 |
| 7 | **Pending CA Copy Check** | Staff | **Forward to PI** | 8 |
| | | | **Return to CA** | 6, next round |
| 8 | **Pending PI Check of CA Copy** | PI | **Verify & Finalize** | 9 |
| | | | **Return to Staff** | 7 |
| | | | **Return to CA** | 6, next round |
| 9 | **Sent to CA for Signature (Offline)** | CA; updated by Staff or PI | **Signed Copy Received from CA** (needs the signed file) | 10 |
| | | | **Return to Staff** | 7 |
| 10 | **Pending HoS Final Approval** | HoS | **Print & Send to Registrar** | 11 |
| | | | **Return to Staff** | 7 |
| 11 | **Sent to Registrar (Offline)** | Registrar; updated by Staff | **Received from Registrar** | 12 |
| | | | **Returned with Query** | 7 |
| 12 | **Pending Dean Final Approval** | Dean | **Approve** | 13 |
| | | | **Return to Staff** | 7 |
| 13 | Pending Send Notification | Staff | Send Notification & Complete (needs the fully signed scan) | 14 |
| 14 | Completed | | | |

Bold stages and buttons are new.

**Rules**

- Every **Return** needs a reason. A marked-up file can be attached.
- A return from stages 9 to 12 clears the PI's verification and the final approvals. The PI must verify again, so nobody approves a version the PI has not seen.
- If a query is answered without changing the UC, the CA's earlier signed copy can be used again at stage 9.
- **Reject** is offered only up to the Dean's first approval. After that, mistakes are returned for correction.
- The dates sent and received default to today and can be set earlier. They cannot be in the future, or before the previous step.

## 3. Correction rounds with the CA

Each time the request goes to the CA for audit, a new **round** starts. There is no limit, and all rounds stay visible on the request. For example:

| Round | Sent to CA | Received | Result |
|---|---|---|---|
| 1 | 16 Dec 2026 | 20 Dec 2026 | Returned to CA by Staff: "Opening balance is wrong" |
| 2 | 21 Dec 2026 | 23 Dec 2026 | Returned to CA by PI: "Consumables should include the March bill" |
| 3 | 24 Dec 2026 | 27 Dec 2026 | Finalized by PI, then signed by the CA |

- Older files are never overwritten, so it is always clear which copy was finalized.
- At stage 7, Staff can replace the file if the wrong one was uploaded. The activity log names the earlier file.
- Return to Staff does not start a round. Staff can answer and forward again, or return it to the CA.
- **Return to CA** records a new round. Pragati does not contact the CA; whoever returns it does.

## 4. Screens (UC Request page)

### Request to CA (stage 5, Staff)

1. Fill in the details used in the letter:

   | Detail | Filled in |
   |---|---|
   | CA name and address | Typed by Staff, or picked from addresses used before |
   | Ref. No. | Suggested as `R&D/07/<project no>`, can be changed |
   | Date | Today, can be changed |
   | Other references | Suggested as the project number; more lines can be added |

2. **Prepare letter** opens the office's Word file with these details filled in. Staff checks it and creates the PDF. **Upload letter (PDF)** can be used instead.
3. **Print packet for CA** makes one PDF: the letter, the UC Request form showing the Dean's approval, then the documents.
4. **Actions → Send to CA**.

If a detail is changed after the letter was made, the letter must be checked and created again.

Filling the UC format before the audit is optional. If Staff fills one, it goes in the packet.

### CA Audit (from stage 6)

Every round with its dates, result, reason and files.

### Final Approval (from stage 10)

HoS, Registrar and Dean, with dates. The HoS and the Dean are shown by their login email, as the PI's verification already is. Staff uploads the fully signed scan here at stage 13.

### Other places

| Place | Change |
|---|---|
| Progress bar | Shows the 14 stages, and the round number when there is more than one |
| Staff's Pending Tasks | Lists requests that are with the CA or the Registrar |
| PI's Pending Tasks | Lists stage 8 for that project's PI only |
| PI's email | Sent when a CA copy is ready to check, and when the UC is ready to collect |
| UC form print | Shows the HoS and Dean approvals, and the CA and Registrar dates |
| Signed PDF Upload page | Audited UCs no longer appear. They are handled on the request page |

## 5. Data

**New fields on UC Request:** `ca_address`, `ca_ref_no`, `ca_ref_date`, `ca_references`, `ca_request_letter`, `ca_rounds`, `hos_approved_by/on`, `dean_approved_by/on`, `hos_final_by/on`, `registrar_received_on`, `dean_final_by/on`.

**Reused:** `pi_verified_by/on`, `hos_printed_on` (date sent to the Registrar), `registrar_signed_uc` (the fully signed scan).

**New child table, UC CA Round:** `round_no`, `sent_on/by`, `received_on/by`, `ca_copy`, `result`, `result_by/on`, `return_reason`, `return_file`, `signed_on/by`, `signed_copy`.

**UC Filled Document** has a new `purpose` (UC or CA Request). The letter is one of these rows, so it uses the same Prepare screen as the UC formats.

Files are stored under `Project_Registration/<project no>/UC/<request>/ca/`.

## 6. Code

**Backend** (`rndopsapp`)

| File | Purpose |
|---|---|
| `patchs/create_uc_request_workflow.py` | Stages and buttons, each limited by UC type |
| `patchs/rebuild_uc_request_workflow_v4.py` | Rebuilds the workflow and moves existing requests (section 7) |
| `doctype/uc_request/audited_uc.py` | What each action checks and records |
| `doctype/uc_request/uc_request.py` | `perform_uc_request_action(docname, action, data)`, `save_ca_request`, `get_ca_addresses`, `replace_ca_copy` |
| `uc_format_library.py` | Type *CA Audit Request*, which can be filled at stage 5 only |
| `module_registry.py`, `dashboard.py` | Pending Tasks supports more than one PI stage per form |
| `put_back_action.py` | Put Back follows the UC type. Not offered from stage 6, where the Return buttons do the job |

**Frontend** (`prornd-ui`)

| File | Purpose |
|---|---|
| `src/utils/auditedUc.ts` | Stage names, and what each action asks for |
| `src/components/UCAuditCards.tsx` | The three cards in section 4 |
| `src/components/UCRequestActionButtons.tsx` | Action dialog with date, file and reason |
| `src/pages/application/UCRequestDetails.tsx` | Progress bar, cards, CA packet |
| `src/utils/ucFill/variables.ts` | The CA details as fields for the letter |
| `src/utils/docx/`, `src/utils/pdfBundle.ts`, `src/utils/ucPrint.ts` | Multi-line values in Word files, letter first in the packet, approvals on the printed form |

## 7. Existing Audited UCs

| Stage before the update | What happens |
|---|---|
| Draft, Pending Staff Review | Follows the new flow |
| Pending PI Verification, Pending Staff Approval | Finishes the old steps up to HoS, then follows the new flow |
| Pending HoS Approval, Pending Dean Approval, Pending CA Audit Dispatch | Follows the new flow from there |
| Pending CA Audit & Signatures (Offline) | Moved to *Sent to CA (Offline)* as round 1, using the date it was sent |
| Pending Send Notification, Completed, Rejected | No change |

The old offline stage covered both the CA and the Registrar, so Staff should review any request moved from it.

## 8. Going live

1. On the server: `bench --site <site> migrate`, restart, and a new frontend build.
2. In the UC Format Library, add the letter (Word file) with type **CA Audit Request**.
3. Use **Set up fields** once to mark where the CA address, Ref. No., date, other references and project details go. Every later letter then fills itself.

Until step 2 is done, Staff can use **Upload letter (PDF)**.

## 9. Revised, Intermediate and Final UC

The single stage *Pending Registrar & Dean Signature (Offline)* is now two stages, as in the Audited UC.

```
PI → Staff → PI verifies → Staff → HoS → Sent to Registrar → back from Registrar → Dean approves
   → Staff uploads the signed scan and notifies the applicant → Completed
```

| Stage | With | Buttons | Goes to |
|---|---|---|---|
| Sent to Registrar (Offline) | Registrar; updated by Staff | **Received from Registrar** (date) | Pending Dean Approval |
| | | **Returned with Query** (reason) | Pending Staff Review |
| | | Reject | Rejected |
| Pending Dean Approval | Dean | **Approve** | Pending Send Notification |
| | | **Return to Staff** (reason) | Pending Staff Review |

- After a return, the PI verifies and the HoS approves again.
- The signed scan is uploaded after the Dean approves, on the request or on the Signed PDF Upload page.
- Put Back is still offered at these stages.
- Requests in the old stage move to *Sent to Registrar (Offline)* with the date they were sent (`rebuild_uc_request_workflow_v5`). If one is already back from the Registrar, Staff records that and it goes to the Dean.
- Requests already past the old stage do not change.
