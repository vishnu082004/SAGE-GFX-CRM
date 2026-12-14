import csv
import html
import io

from django.http import HttpResponse
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .services import build_performance, build_report, report_options


def _ok(data, message):
    return Response({"success": True, "message": message, "data": data}, status=status.HTTP_200_OK)


def _admin(request):
    if request.user.role.get("name", "").lower() != "admin":
        raise PermissionDenied("You do not have permission to access this resource")


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def report_options_view(request):
    _admin(request)
    return _ok(report_options(), "Report options")


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def performance_view(request):
    _admin(request)
    return _ok(build_performance(request.query_params), "Monthly employee performance")


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def my_performance_view(request):
    return _ok(build_performance(request.query_params, employee_id=request.user.id), "My monthly performance")


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def report_view(request, report_type):
    _admin(request)
    return _ok(build_report(report_type, request.query_params), "Report")


def _sections(report):
    names = {
        "employee": [("Tasks", "tasks"), ("Attendance", "attendance"), ("Clients", "clients"), ("Projects", "projects"), ("Content", "content"), ("Revisions", "revisions")],
        "client": [("Projects", "projects"), ("Tasks", "tasks"), ("Content", "content"), ("Team", "team"), ("Revisions", "revisions"), ("Communications", "communications")],
        "department": [("Employee workload", "employeeWorkload"), ("Client workload", "clientWorkload"), ("Tasks", "tasks")],
    }
    return [(label, report.get(key, [])) for label, key in names[report["type"]]]


def _cell(value):
    if isinstance(value, dict):
        text = str(value.get("name", ""))
    else:
        text = "" if value is None else str(value)
    # Neutralize CSV/Excel formula injection (DDE / CSV injection payloads).
    if text and text[0] in ("=", "+", "-", "@", "\t", "\r"):
        return f"'{text}"
    return text


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def report_export(request, report_type):
    _admin(request)
    fmt = request.query_params.get("format", "csv").lower()
    if fmt not in {"csv", "xlsx"}:
        raise ValidationError({"format": "PDF is available through Print / Save as PDF in your browser"})
    report = build_report(report_type, request.query_params)
    subject = report["subject"].get("name", "Report")
    filename = f"sage-{report_type}-{report['period']['month']}.{ 'xls' if fmt == 'xlsx' else 'csv' }"
    if fmt == "csv":
        buffer = io.StringIO()
        writer = csv.writer(buffer)
        writer.writerow([f"{report_type.title()} report", subject, report["period"]["label"]])
        for title, rows in _sections(report):
            writer.writerow([])
            writer.writerow([title])
            fields = list(dict.fromkeys(field for row in rows for field in row))
            if not fields:
                writer.writerow(["No records"])
                continue
            writer.writerow(fields)
            for row in rows:
                writer.writerow([_cell(row.get(field)) for field in fields])
        response = HttpResponse(buffer.getvalue(), content_type="text/csv; charset=utf-8")
    else:
        tables = []
        for title, rows in _sections(report):
            fields = list(dict.fromkeys(field for row in rows for field in row))
            if not fields:
                tables.append(f"<h2>{html.escape(title)}</h2><p>No records</p>")
                continue
            header = "".join(f"<th>{html.escape(field)}</th>" for field in fields)
            body = "".join("<tr>" + "".join(f"<td>{html.escape(_cell(row.get(field)))}</td>" for field in fields) + "</tr>" for row in rows)
            tables.append(f"<h2>{html.escape(title)}</h2><table border='1'><thead><tr>{header}</tr></thead><tbody>{body}</tbody></table>")
        document = f"<html><head><meta charset='utf-8'></head><body><h1>{html.escape(subject)} — {html.escape(report['period']['label'])}</h1>{''.join(tables)}</body></html>"
        response = HttpResponse(document, content_type="application/vnd.ms-excel; charset=utf-8")
    response["Content-Disposition"] = f'attachment; filename="{filename}"'
    response["Cache-Control"] = "no-store"
    return response
