"""Database-backed Department Workspace storage and operations.

Mirrors the Google Apps Script WorkspaceService.gs JSON contract so Department
Workspaces work seamlessly in the CRM database even without Apps Script configured.
"""
from datetime import datetime
from uuid import uuid4

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import APIException, NotFound, ValidationError

from apps.common.models import ContentWorkspace

ACTIVE_DEPARTMENTS = ("SEO", "SMM", "Web Development", "Videography", "Video Editing")
HISTORICAL_DEPARTMENTS = ("Graphic Design", "Video & Reel Editing")
VALID_COLUMN_TYPES = {"text", "number", "date", "time", "dropdown", "url"}


class VersionConflict(APIException):
    status_code = 409
    default_code = "CONFLICT"
    default_detail = "Workspace has been modified by another user. Refresh and try again."


def default_columns(department):
    columns_by_dept = {
        "SEO": [
            ("clientName", "Client Name", "text", None),
            ("targetKeyword", "Target Keyword", "text", None),
            ("searchIntent", "Search Intent", "text", None),
            ("targetUrl", "Target URL", "url", None),
            ("activity", "SEO Activity", "text", None),
            ("contentTopic", "Content Topic", "text", None),
            ("keywordStatus", "Keyword Status", "text", None),
            ("onPageStatus", "On-Page SEO Status", "text", None),
            ("technicalStatus", "Technical SEO Status", "text", None),
            ("backlinkStatus", "Backlink Status", "text", None),
            ("assignedEmployee", "Assigned Employee", "text", None),
            ("priority", "Priority", "dropdown", ["Low", "Medium", "High", "Urgent"]),
            ("startDate", "Start Date", "date", None),
            ("deadline", "Deadline", "date", None),
            ("reportLink", "SEO Report Link", "url", None),
            ("taskStatus", "Task Status", "text", None),
            ("remarks", "Remarks", "text", None),
        ],
        "SMM": [
            ("clientName", "Client Name", "text", None),
            ("platform", "Social Platform", "text", None),
            ("contentType", "Content Type", "text", None),
            ("topic", "Content Topic", "text", None),
            ("caption", "Caption", "text", None),
            ("creativeLink", "Creative Link", "url", None),
            ("publishingDate", "Publishing Date", "date", None),
            ("publishingTime", "Publishing Time", "time", None),
            ("assignedEmployee", "Assigned Employee", "text", None),
            ("approvalStatus", "Client Approval Status", "text", None),
            ("clientFeedback", "Client Feedback", "text", None),
            ("revisionStatus", "Revision Status", "text", None),
            ("publishingStatus", "Publishing Status", "text", None),
            ("publishedUrl", "Published URL", "url", None),
            ("remarks", "Remarks", "text", None),
        ],
        "Web Development": [
            ("clientName", "Client Name", "text", None),
            ("projectName", "Project Name", "text", None),
            ("websiteName", "Website Name", "text", None),
            ("websitePage", "Website Page", "text", None),
            ("module", "Module", "text", None),
            ("developmentTask", "Development Task", "text", None),
            ("taskDescription", "Task Description", "text", None),
            ("assignedDeveloper", "Assigned Developer", "text", None),
            ("priority", "Priority", "dropdown", ["Low", "Medium", "High", "Urgent"]),
            ("startDate", "Start Date", "date", None),
            ("deadline", "Deadline", "date", None),
            ("gitLink", "Git Repository Link", "url", None),
            ("previewUrl", "Preview URL", "url", None),
            ("testingStatus", "Testing Status", "text", None),
            ("clientCorrection", "Client Correction", "text", None),
            ("deliveryStatus", "Delivery Status", "text", None),
            ("remarks", "Remarks", "text", None),
        ],
        "Videography": [
            ("clientName", "Client Name", "text", None),
            ("shootTitle", "Shoot Title", "text", None),
            ("shootType", "Shoot Type", "text", None),
            ("location", "Shoot Location", "text", None),
            ("shootDate", "Shoot Date", "date", None),
            ("shootTime", "Shoot Time", "time", None),
            ("requirements", "Shoot Requirements", "text", None),
            ("videographer", "Assigned Videographer", "text", None),
            ("equipmentNotes", "Camera or Equipment Notes", "text", None),
            ("rawFootageLink", "Raw Footage Link", "url", None),
            ("shootStatus", "Shoot Status", "text", None),
            ("deliveryToEditor", "Delivery to Editor", "text", None),
            ("remarks", "Remarks", "text", None),
        ],
        "Video Editing": [
            ("clientName", "Client Name", "text", None),
            ("videoTitle", "Video Title", "text", None),
            ("videoType", "Video Type", "text", None),
            ("platform", "Platform", "text", None),
            ("assignedEditor", "Assigned Editor", "text", None),
            ("rawFootageLink", "Raw Footage Link", "url", None),
            ("editingStartDate", "Editing Start Date", "date", None),
            ("deadline", "Deadline", "date", None),
            ("draftVideoLink", "Draft Video Link", "url", None),
            ("clientFeedback", "Client Feedback", "text", None),
            ("revisionNumber", "Revision Number", "number", None),
            ("editingStatus", "Editing Status", "text", None),
            ("finalVideoLink", "Final Video Link", "url", None),
            ("deliveryStatus", "Delivery Status", "text", None),
            ("remarks", "Remarks", "text", None),
        ],
    }
    specs = columns_by_dept.get(department, [])
    result = []
    for col_id, name, col_type, options in specs:
        col = {"id": col_id, "name": name, "type": col_type}
        if options:
            col["options"] = options
        result.append(col)
    return result


def _canonical_department(value):
    text = str(value or "").strip()
    for name in ACTIVE_DEPARTMENTS:
        if name.lower() == text.lower():
            return name
    raise ValidationError({"department": "Choose one of the five active content departments."})


def _validate_columns(columns):
    if not isinstance(columns, list) or not columns:
        raise ValidationError({"columns": "Workspace columns must be a non-empty list."})
    if len(columns) > 99:
        raise ValidationError({"columns": "A workspace supports at most 99 columns."})
    seen_ids = set()
    cleaned = []
    for col in columns:
        if not isinstance(col, dict):
            raise ValidationError({"columns": "Each column must be an object."})
        col_id = str(col.get("id") or "").strip()
        name = str(col.get("name") or "").strip()
        col_type = str(col.get("type") or "text").strip()
        if not col_id or not name:
            raise ValidationError({"columns": "Each column requires an id and name."})
        if col_id in seen_ids:
            raise ValidationError({"columns": f'Duplicate column id "{col_id}".'})
        if col_type not in VALID_COLUMN_TYPES:
            raise ValidationError({"columns": f'Unsupported column type "{col_type}".'})
        seen_ids.add(col_id)
        entry = {"id": col_id, "name": name[:100], "type": col_type}
        if col.get("readOnly"):
            entry["readOnly"] = True
        if col_type == "dropdown" and isinstance(col.get("options"), list):
            entry["options"] = [str(opt) for opt in col["options"]]
        cleaned.append(entry)
    return cleaned


def _validate_rows(rows, columns):
    if not isinstance(rows, list):
        raise ValidationError({"rows": "Workspace rows must be a list."})
    if len(rows) > 5000:
        raise ValidationError({"rows": "A workspace supports at most 5000 rows."})
    col_ids = [col["id"] for col in columns]
    cleaned = []
    for row in rows:
        if not isinstance(row, dict):
            raise ValidationError({"rows": "Each row must be an object."})
        row_id = str(row.get("id") or uuid4())
        cells = row.get("cells") if isinstance(row.get("cells"), dict) else {}
        cleaned.append({
            "id": row_id,
            "cells": {cid: "" if cells.get(cid) is None else str(cells.get(cid))[:5000] for cid in col_ids},
        })
    return cleaned


def _day_for_date(value):
    if not value:
        return ""
    try:
        return datetime.strptime(str(value)[:10], "%Y-%m-%d").strftime("%A")
    except ValueError:
        return ""


def _serialize(ws):
    return {
        "department": ws.department,
        "columns": ws.columns_json,
        "rows": ws.rows_json,
        "version": ws.version,
        "storage": "database",
    }


def _ensure_workspace(department):
    canonical = _canonical_department(department)
    now = timezone.now()
    ws, _ = ContentWorkspace.objects.get_or_create(
        department=canonical,
        defaults={
            "columns_json": default_columns(canonical),
            "rows_json": [],
            "version": 1,
            "is_historical": False,
            "created_at": now,
            "updated_at": now,
        },
    )
    return ws


def handle_workspace_action(action, payload, actor):
    if action in ("workspaceList", "workspaceGet"):
        ws = _ensure_workspace(payload.get("department"))
        return _serialize(ws)

    department = _canonical_department(
        payload.get("department") or (payload.get("workspace") or {}).get("department")
    )
    _ensure_workspace(department)

    with transaction.atomic():
        ws = ContentWorkspace.objects.select_for_update().get(department=department)
        expected = payload.get("expectedVersion")
        if expected is None and isinstance(payload.get("workspace"), dict):
            expected = payload["workspace"].get("expectedVersion", payload["workspace"].get("version"))
        if expected is None:
            raise ValidationError({"expectedVersion": "expectedVersion is required to save workspace changes."})
        try:
            expected_int = int(expected)
        except (TypeError, ValueError) as exc:
            raise ValidationError({"expectedVersion": "expectedVersion must be an integer."}) from exc
        if expected_int != ws.version:
            raise VersionConflict()

        columns = list(ws.columns_json or default_columns(department))
        rows = list(ws.rows_json or [])

        if action == "workspaceSave":
            body = payload.get("workspace") if isinstance(payload.get("workspace"), dict) else payload
            columns = _validate_columns(body.get("columns", columns))
            rows = _validate_rows(body.get("rows", rows), columns)
        elif action == "workspaceAddRow":
            if len(rows) >= 5000:
                raise ValidationError({"rows": "A workspace supports at most 5000 rows."})
            row = payload.get("row")
            if not isinstance(row, dict):
                raise ValidationError({"row": "A row object is required."})
            row_id = str(row.get("id") or uuid4())
            cells = row.get("cells") if isinstance(row.get("cells"), dict) else {}
            rows.append({
                "id": row_id,
                "cells": {col["id"]: "" if cells.get(col["id"]) is None else str(cells.get(col["id"]))[:5000] for col in columns},
            })
        elif action == "workspaceUpdateCell":
            row_id = str(payload.get("rowId") or "")
            col_id = str(payload.get("columnId") or "")
            target = next((r for r in rows if r.get("id") == row_id), None)
            if not target:
                raise NotFound("Workspace row was not found.")
            column = next((c for c in columns if c.get("id") == col_id), None)
            if not column:
                raise ValidationError({"columnId": "Workspace column was not found."})
            if column.get("readOnly"):
                raise ValidationError({"columnId": "This workspace cell is read-only."})
            val = payload.get("value")
            text_val = "" if val is None else str(val)[:5000]
            if text_val and column.get("type") == "url" and not text_val.strip().lower().startswith(("http://", "https://")):
                raise ValidationError({"value": "URL cell values must start with http:// or https://."})
            target.setdefault("cells", {})[col_id] = text_val
            if col_id == "date" and any(c.get("id") == "day" for c in columns):
                target["cells"]["day"] = _day_for_date(target["cells"][col_id])
        elif action == "workspaceDeleteRow":
            row_id = str(payload.get("rowId") or "")
            next_rows = [r for r in rows if r.get("id") != row_id]
            if len(next_rows) == len(rows):
                raise NotFound("Workspace row was not found.")
            rows = next_rows
        elif action == "workspaceAddColumn":
            new_col = payload.get("column")
            columns = _validate_columns([*columns, new_col])
            cid = columns[-1]["id"]
            for row in rows:
                row.setdefault("cells", {})[cid] = ""
        elif action == "workspaceUpdateHeader":
            col_id = str(payload.get("columnId") or "")
            found = False
            for col in columns:
                if col.get("id") == col_id:
                    col["name"] = str(payload.get("name") or "").strip()
                    found = True
            if not found:
                raise ValidationError({"columnId": "Workspace column was not found."})
            columns = _validate_columns(columns)
        elif action == "workspaceDeleteColumn":
            col_id = str(payload.get("columnId") or "")
            next_cols = [c for c in columns if c.get("id") != col_id]
            if len(next_cols) == len(columns):
                raise ValidationError({"columnId": "Workspace column was not found."})
            if not next_cols:
                raise ValidationError({"columnId": "A workspace must keep at least one column."})
            columns = next_cols
            for row in rows:
                row.get("cells", {}).pop(col_id, None)
        else:
            raise NotFound("Workspace action not found")

        ws.columns_json = columns
        ws.rows_json = rows
        ws.version += 1
        ws.updated_by_id = getattr(actor, "id", None)
        ws.updated_at = timezone.now()
        ws.save(update_fields=["columns_json", "rows_json", "version", "updated_by_id", "updated_at"])
        return _serialize(ws)


def list_historical_workspace(department):
    value = str(department or "").strip()
    if value not in HISTORICAL_DEPARTMENTS:
        raise ValidationError({"department": "Choose Graphic Design or Video & Reel Editing."})
    ws = ContentWorkspace.objects.filter(department=value, is_historical=True).first()
    if not ws:
        return {"department": value, "historical": True, "readOnly": True, "exists": False, "headers": [], "rows": []}
    headers = [col.get("name", "") for col in (ws.columns_json or [])]
    col_ids = [col.get("id", "") for col in (ws.columns_json or [])]
    rows = [[str((row.get("cells") or {}).get(cid, "")) for cid in col_ids] for row in (ws.rows_json or [])[:5000]]
    return {
        "department": value,
        "historical": True,
        "readOnly": True,
        "exists": True,
        "headers": headers,
        "rows": rows,
        "truncated": len(ws.rows_json or []) > 5000,
    }
