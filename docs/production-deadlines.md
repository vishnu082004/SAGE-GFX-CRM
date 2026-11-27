# Production Deadlines — Rules

How SAGE CRM schedules production work (graphic design, video and reel editing)
when the SMM team assigns a content item.

**Single implementation:** `legacy_backup/backend/src/utils/productionDeadline.js`
(`computeProductionDeadline`). The workflow, the preview endpoint, and the
recalculation on deadline changes all call it; the frontend never re-implements
it and only displays what the server returns.

---

## The rule

> **Production deadline = final content deadline − 2 calendar days**

Example: final deadline **10 September** → production deadline **8 September**.

Then these special rules apply, in this order.

| # | Situation | What happens | Error code |
|---|---|---|---|
| 1 | No final deadline | Production **cannot be assigned**. Set the final deadline first. | `FINAL_DEADLINE_REQUIRED` |
| 2 | Not a real calendar date (`2026-02-30`, `2026-13-01`, `29 Feb` in a non-leap year, `10/09/2026`, `abc`) | **Rejected.** Never rolled over to the next month. | `INVALID_DATE` |
| 3 | Final deadline is before today | **Rejected.** There is no production window left; correct the final deadline. | `FINAL_DEADLINE_PASSED` |
| 4 | Final − 2 days lands on a **weekly off day** | Moved **earlier** to the nearest working day. | — |
| 5 | The result is before today (final deadline is today or tomorrow, or rule 4 pushed it into the past) | Production is due **today**, flagged *compressed*. | — |

Rules 4 and 5 are explained in the content history and in the production task
description, so nobody has to guess why a date differs from "final − 2".

### Why earlier and never later (rule 4)

The two days before the final deadline exist for SMM review, client review and
revisions. Moving production *later* for a weekend would eat into that time;
moving it *earlier* keeps the buffer intact.

### Why "today" and not an error (rule 5)

If the final deadline is still ahead, the work can still be delivered — it just
has less than the standard window. Refusing would block urgent work; silently
setting a past due date would make the task born overdue. Today + urgent priority
is the honest schedule.

---

## Weekly off days

- Configured by `WEEKLY_OFF_DAYS` in `legacy_backup/backend/.env` (comma-separated weekday
  numbers, `0` = Sunday … `6` = Saturday). **Default: `0` (Sunday only)** —
  Saturday is treated as a working day.
- The same setting is used by attendance (absent-day counting).
- Several consecutive off days are skipped together (e.g. Fri–Sun off → Thursday).
- Configuring all seven days as off is refused (`INVALID_CONFIG`) instead of
  looping forever.
- If today itself is an off day and the window is compressed, production is due
  today anyway (rule 5 wins — the deadline cannot move before today).

**Public holidays are not modelled.** A production deadline can land on a holiday;
adjust the final deadline if that matters.

---

## Calendar arithmetic

- Dates are **calendar days** (`YYYY-MM-DD`), not timestamps.
- "−2 days" is computed on UTC midnight instants: no server-timezone or
  daylight-saving effects.
- Month, year and leap-year boundaries fall out of real date arithmetic:

| Final deadline | Production deadline | Why |
|---|---|---|
| 1 Oct 2026 | 29 Sep 2026 | month boundary |
| 2 Mar 2026 | 28 Feb 2026 | non-leap February |
| 2 Mar 2028 | 29 Feb 2028 | leap year |
| 1 Jan 2027 | 30 Dec 2026 | year boundary |
| 2 Jun 2026 | 30 May 2026 | 31 May is a Sunday → moved to Saturday |
| 2 Jan 2029 | 30 Dec 2028 | 31 Dec 2028 is a Sunday → moved to Saturday |

- **"Today"** is today in the business timezone (`BUSINESS_TIMEZONE`, default
  `Asia/Kolkata`), not the server's UTC day — otherwise a morning in India before
  05:30 would still count as yesterday.

---

## Priority

Set on the production task from the time left until the production deadline:

| Days until production deadline | Priority |
|---|---|
| Compressed window, today, or tomorrow (0–1) | **Urgent** |
| 2–3 | **High** |
| 4 or more | **Medium** |

Recalculated whenever the final deadline changes.

---

## Tasks created

When production is first assigned, two linked tasks exist:

```
Content: <topic>                        ← PARENT
  assignee   SMM owner of the content
  department SMM owner's department
  due        final deadline
  status     In Progress

  └─ Produce <content type>: <topic>   ← CHILD (parent_task_id → parent)
       assignee    the designer / editor
       department  the assignee's department
       due         production deadline
       priority    per the table above
       client      the content's client
       content     linked (content_id), with type, platform, caption and
                   both deadlines in the description
```

- **Who can be assigned:** employees in a production department —
  `PRODUCTION_DEPARTMENTS`, default `Graphic Design, Video / Reel Editing`.
  Anyone else → `NOT_PRODUCTION_STAFF`.
- **Reassigning** (e.g. from a graphic designer to a reel editor) updates the
  **same** child task — assignee, department, history — rather than creating a
  second one.
- **Final deadline changed** while production is open: the child's due date and
  priority are recalculated, the parent's due date moves, and both changes are in
  task history. A change that breaks rules 1–3 is refused with nothing modified —
  not the content, not the tasks, not the Google Sheet.
- **Lifecycle:** the child follows the workflow (Pending Approval → In Progress /
  Revision Required → Completed on client approval). The parent completes when the
  content is published. Cancelling or deleting the content cancels both.

---

## Where to see it

- **Content form:** entering a final deadline shows the production deadline the
  server will use (`GET /api/content/production-deadline?finalDeadline=`).
- **Assign production:** shows the calculated deadline and any rule notes before
  confirming; only production staff are offered.
- **Content detail:** final and production deadlines, plus links to both tasks.
- **Tasks:** the child shows its parent; the parent lists the child as a subtask.

## Tests

- `npm run test:deadline` — 65 unit checks of the rules, including every row in the
  tables above. Calendar fixtures (e.g. "2027-01-01 is a Friday") are asserted
  before use.
- `npm run test:production` — 59 end-to-end checks through the real workflow. No
  hardcoded dates: the month- and year-boundary cases use "the 1st of the month
  after next" and "1 January next year", so they stay valid as time passes.
