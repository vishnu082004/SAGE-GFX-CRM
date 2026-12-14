from django.urls import path

from .views import (approval_finalize, approval_response, content_approvals,
                    content_detail, content_list, content_sync_status,
                    content_options, content_revision_list, content_revisions, content_workspace,
                    editor_submit, historical_workspace, production_deadline, submit_content_approval)

urlpatterns = [
    path("sync-status", content_sync_status, name="content-sync-status"),
    path("production-deadline", production_deadline, name="content-production-deadline"),
    path("options", content_options, name="content-options"),
    path("revisions", content_revision_list, name="content-revision-list"),
    path("workspace", content_workspace, name="content-workspace"),
    path("workspace/historical", historical_workspace, name="content-workspace-historical"),
    path("workspace/actions/<str:action>", content_workspace, name="content-workspace-action"),
    path("approvals", content_approvals, name="content-approvals"),
    path("approvals/<int:approval_id>/response", approval_response, name="content-approval-response"),
    path("approvals/<int:approval_id>/finalize", approval_finalize, name="content-approval-finalize"),
    path("<int:content_id>/actions/editor-submit", editor_submit, name="content-editor-submit"),
    path("<int:content_id>/approvals", content_approvals, name="content-approval-history"),
    path("<int:content_id>/approvals/submit", submit_content_approval, name="content-approval-submit"),
    path("<int:content_id>/revisions", content_revisions, name="content-revisions"),
    path("<int:content_id>/revisions/submit", content_revisions, name="content-revision-submit"),
    path("", content_list, name="content-list"),
    path("<int:content_id>", content_detail, name="content-detail"),
]
