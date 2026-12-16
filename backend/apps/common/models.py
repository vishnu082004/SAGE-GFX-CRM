"""Django-managed CRM models based on the original Prisma domain schema.

The initial migration creates these tables only in the isolated new database
configured by Django. Never point this managed schema at the legacy sage_crm DB.
"""
from django.db import models
from django.utils import timezone


# Enums are represented as model choices so serializers and forms share the
# exact values stored by the original Prisma application.

USER_STATUS = [("active", "active"), ("inactive", "inactive")]
REGISTRATION_STATUS = [(v, v) for v in ("pending", "approved", "rejected")]
ATTENDANCE_SESSION_STATUS = [("open", "open"), ("closed", "closed"), ("auto_closed", "auto_closed")]
CLIENT_STATUS = [(v, v) for v in ("active", "inactive", "on_hold", "completed")]
PRIORITY = [(v, v) for v in ("low", "medium", "high", "urgent")]
PROJECT_STATUS = [(v, v) for v in ("not_started", "in_progress", "pending_approval", "revision_required", "completed", "on_hold", "cancelled")]
TASK_STATUS = [(v, v) for v in ("to_do", "in_progress", "waiting", "pending_approval", "revision_required", "completed", "cancelled")]
CONTENT_STATUS = [(v, v) for v in ("planning", "plan_review", "plan_changes_requested", "plan_approved", "in_production", "smm_review", "final_review", "revision_requested", "approved", "completed", "published", "cancelled")]
CONTENT_PUBLISHING_STATUS = [(v, v) for v in ("not_scheduled", "scheduled", "publishing_failed", "published", "cancelled")]
APPROVAL_STATUS = [(v, v) for v in ("not_sent", "pending", "pending_client_response", "approved", "rejected", "changes_requested", "resubmitted", "final_approved")]
REVISION_KIND = [(v, v) for v in ("plan", "final")]
REVISION_STATUS = [(v, v) for v in ("open", "in_progress", "completed")]
COMMUNICATION_TYPE = [(v, v) for v in ("whatsapp", "phone", "email", "meeting", "other")]
NOTIFICATION_TYPE = [(v, v) for v in ("new_task", "task_assigned", "reassignment", "deadline_approaching", "overdue", "approval_update", "revision_request", "production_task", "task_completed")]
CREDENTIAL_TOKEN_PURPOSE = [(v, v) for v in ("invitation", "password_reset")]
LEAD_STATUS = [(v, v) for v in ("new", "contacted", "qualified", "proposal", "won", "lost")]
LEAD_PROPOSAL_STATUS = [(v, v) for v in ("draft", "sent", "accepted", "rejected", "expired")]
LEAD_PROPOSAL_CHANNEL = [(v, v) for v in ("email", "whatsapp", "in_person", "other")]
PROJECT_MILESTONE_STATUS = [(v, v) for v in ("pending", "in_progress", "completed", "cancelled")]


class LegacyModel(models.Model):
    """Shared ORM base for tables owned by this new Django CRM database."""

    class Meta:
        abstract = True
        managed = True


class Role(LegacyModel):
    id = models.AutoField(primary_key=True)
    name = models.CharField(max_length=50, unique=True)
    description = models.CharField(max_length=255, null=True)
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField()

    class Meta(LegacyModel.Meta):
        db_table = "roles"


class Department(LegacyModel):
    id = models.AutoField(primary_key=True)
    name = models.CharField(max_length=100, unique=True)
    description = models.CharField(max_length=255, null=True)
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField()

    class Meta(LegacyModel.Meta):
        db_table = "departments"


class User(LegacyModel):
    id = models.AutoField(primary_key=True)
    employee_code = models.CharField(max_length=20, null=True, unique=True)
    name = models.CharField(max_length=100)
    username = models.CharField(max_length=50, unique=True)
    email = models.CharField(max_length=150, unique=True)
    mobile = models.CharField(max_length=20, null=True)
    password_hash = models.CharField(max_length=255)
    role = models.ForeignKey("common.Role", db_column="role_id", on_delete=models.DO_NOTHING, db_constraint=False)
    department = models.ForeignKey("common.Department", db_column="department_id", null=True, on_delete=models.DO_NOTHING, db_constraint=False)
    designation = models.CharField(max_length=100, null=True)
    profile_image = models.CharField(max_length=255, null=True)
    joining_date = models.DateField(null=True)
    status = models.CharField(max_length=8, choices=USER_STATUS, default="active")
    registration_status = models.CharField(max_length=10, choices=REGISTRATION_STATUS, default="approved")
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField()

    class Meta(LegacyModel.Meta):
        db_table = "users"
        indexes = [models.Index(fields=["role"], name="idx_users_role"), models.Index(fields=["department"], name="idx_users_department"), models.Index(fields=["status"], name="idx_users_status"), models.Index(fields=["name"], name="idx_users_name")]


class AccountCredentialToken(LegacyModel):
    id = models.AutoField(primary_key=True)
    user = models.ForeignKey("common.User", db_column="user_id", on_delete=models.DO_NOTHING, db_constraint=False)
    token_hash = models.CharField(max_length=64, unique=True)
    purpose = models.CharField(max_length=14, choices=CREDENTIAL_TOKEN_PURPOSE)
    expires_at = models.DateTimeField()
    consumed_at = models.DateTimeField(null=True)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta(LegacyModel.Meta):
        db_table = "account_credential_tokens"
        # The original MySQL index is longer; Django's portable metadata caps
        # names at 30 characters. This does not rename the unmanaged table.
        indexes = [models.Index(fields=["user", "purpose", "expires_at"], name="idx_cred_user_purpose_exp")]


class Attendance(LegacyModel):
    id = models.AutoField(primary_key=True)
    user = models.ForeignKey("common.User", db_column="user_id", on_delete=models.DO_NOTHING, db_constraint=False)
    login_at = models.DateTimeField()
    logout_at = models.DateTimeField(null=True)
    duration_minutes = models.IntegerField(null=True)
    session_status = models.CharField(max_length=11, choices=ATTENDANCE_SESSION_STATUS, default="open")
    work_date = models.DateField()
    notes = models.TextField(null=True)
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField()

    class Meta(LegacyModel.Meta):
        db_table = "attendance"
        indexes = [models.Index(fields=["user", "work_date"], name="idx_attendance_user_date"), models.Index(fields=["work_date"], name="idx_attendance_date"), models.Index(fields=["session_status"], name="idx_attendance_session_status")]


class Client(LegacyModel):
    id = models.AutoField(primary_key=True)
    client_code = models.CharField(max_length=20, null=True, unique=True)
    name = models.CharField(max_length=150)
    contact_person = models.CharField(max_length=100, null=True)
    phone = models.CharField(max_length=20, null=True)
    email = models.CharField(max_length=150, null=True)
    address = models.TextField(null=True)
    status = models.CharField(max_length=9, choices=CLIENT_STATUS, default="active")
    start_date = models.DateField(null=True)
    notes = models.TextField(null=True)
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField()

    class Meta(LegacyModel.Meta):
        db_table = "clients"
        indexes = [models.Index(fields=["status"], name="idx_clients_status"), models.Index(fields=["name"], name="idx_clients_name")]


class ClientEditorAssignment(LegacyModel):
    id = models.AutoField(primary_key=True)
    client = models.ForeignKey("common.Client", db_column="client_id", on_delete=models.CASCADE, related_name="editor_assignments")
    user = models.ForeignKey("common.User", db_column="user_id", on_delete=models.CASCADE, related_name="client_editor_assignments")
    assigned_at = models.DateTimeField(default=timezone.now)

    class Meta(LegacyModel.Meta):
        db_table = "client_editor_assignments"
        unique_together = (("client", "user"),)
        indexes = [models.Index(fields=["user"], name="idx_client_editor_user")]


class Lead(LegacyModel):
    id = models.AutoField(primary_key=True)
    name = models.CharField(max_length=150)
    company = models.CharField(max_length=150, null=True)
    contact_person = models.CharField(max_length=100, null=True)
    email = models.CharField(max_length=150, null=True)
    phone = models.CharField(max_length=20, null=True)
    whatsapp = models.CharField(max_length=20, null=True)
    industry = models.CharField(max_length=100, null=True)
    source = models.CharField(max_length=100, null=True)
    status = models.CharField(max_length=20, choices=LEAD_STATUS, default="new")
    estimated_value = models.DecimalField(max_digits=12, decimal_places=2, null=True)
    follow_up_date = models.DateField(null=True)
    notes = models.TextField(null=True)
    department = models.ForeignKey("common.Department", db_column="department_id", null=True, on_delete=models.DO_NOTHING, db_constraint=False)
    assigned_to = models.ForeignKey("common.User", db_column="assigned_to", null=True, on_delete=models.DO_NOTHING, db_constraint=False, related_name="assigned_leads")
    created_by = models.ForeignKey("common.User", db_column="created_by", null=True, on_delete=models.DO_NOTHING, db_constraint=False)
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField()

    class Meta(LegacyModel.Meta):
        db_table = "leads"
        indexes = [
            models.Index(fields=["status"], name="idx_leads_status"),
            models.Index(fields=["name"], name="idx_leads_name"),
            models.Index(fields=["department"], name="idx_leads_department"),
            models.Index(fields=["assigned_to"], name="idx_leads_assigned_to"),
            models.Index(fields=["follow_up_date"], name="idx_leads_follow_up"),
        ]


class LeadProposal(LegacyModel):
    id = models.AutoField(primary_key=True)
    lead = models.ForeignKey("common.Lead", db_column="lead_id", on_delete=models.DO_NOTHING, db_constraint=False, related_name="proposals")
    title = models.CharField(max_length=150)
    amount = models.DecimalField(max_digits=12, decimal_places=2, null=True)
    status = models.CharField(max_length=20, choices=LEAD_PROPOSAL_STATUS, default="draft")
    delivery_channel = models.CharField(max_length=20, choices=LEAD_PROPOSAL_CHANNEL, null=True)
    sent_at = models.DateTimeField(null=True)
    notes = models.TextField(null=True)
    proposal_data = models.JSONField(default=dict, blank=True)
    agreement_data = models.JSONField(null=True, blank=True)
    created_by = models.ForeignKey("common.User", db_column="created_by", null=True, on_delete=models.DO_NOTHING, db_constraint=False, related_name="created_lead_proposals")
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField()

    class Meta(LegacyModel.Meta):
        db_table = "lead_proposals"
        indexes = [models.Index(fields=["lead", "created_at"], name="idx_lead_prop_history"), models.Index(fields=["status"], name="idx_lead_prop_status")]


class Service(LegacyModel):
    id = models.AutoField(primary_key=True)
    name = models.CharField(max_length=100, unique=True)
    department = models.ForeignKey("common.Department", db_column="department_id", null=True, on_delete=models.DO_NOTHING, db_constraint=False)
    description = models.CharField(max_length=255, null=True)
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField()

    class Meta(LegacyModel.Meta):
        db_table = "services"
        indexes = [models.Index(fields=["department"], name="idx_services_department")]


class ClientService(LegacyModel):
    id = models.AutoField(primary_key=True)
    client = models.ForeignKey("common.Client", db_column="client_id", on_delete=models.DO_NOTHING, db_constraint=False)
    service = models.ForeignKey("common.Service", db_column="service_id", on_delete=models.DO_NOTHING, db_constraint=False)
    start_date = models.DateField(null=True)
    notes = models.TextField(null=True)
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField()

    class Meta(LegacyModel.Meta):
        db_table = "client_services"
        unique_together = (("client", "service"),)
        indexes = [models.Index(fields=["service"], name="idx_client_services_service")]


class Project(LegacyModel):
    id = models.AutoField(primary_key=True)
    project_code = models.CharField(max_length=20, null=True, unique=True)
    client = models.ForeignKey("common.Client", db_column="client_id", on_delete=models.DO_NOTHING, db_constraint=False)
    name = models.CharField(max_length=150)
    department = models.ForeignKey("common.Department", db_column="department_id", null=True, on_delete=models.DO_NOTHING, db_constraint=False)
    start_date = models.DateField(null=True)
    end_date = models.DateField(null=True)
    priority = models.CharField(max_length=6, choices=PRIORITY, default="medium")
    status = models.CharField(max_length=17, choices=PROJECT_STATUS, default="not_started")
    description = models.TextField(null=True)
    notes = models.TextField(null=True)
    created_by = models.ForeignKey("common.User", db_column="created_by", null=True, on_delete=models.DO_NOTHING, db_constraint=False, related_name="created_projects")
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField()
    completed_at = models.DateTimeField(null=True)
    project_manager = models.ForeignKey("common.User", db_column="project_manager_id", null=True, on_delete=models.DO_NOTHING, db_constraint=False, related_name="managed_projects")

    class Meta(LegacyModel.Meta):
        db_table = "projects"
        indexes = [models.Index(fields=["client"], name="idx_projects_client"), models.Index(fields=["status"], name="idx_projects_status"), models.Index(fields=["department"], name="idx_projects_department"), models.Index(fields=["created_by"], name="idx_projects_created_by"), models.Index(fields=["end_date"], name="idx_projects_end_date"), models.Index(fields=["created_at"], name="idx_projects_created_at"), models.Index(fields=["updated_at"], name="idx_projects_updated_at")]


class ProjectMember(LegacyModel):
    id = models.AutoField(primary_key=True)
    project = models.ForeignKey("common.Project", db_column="project_id", on_delete=models.DO_NOTHING, db_constraint=False, related_name="members")
    user = models.ForeignKey("common.User", db_column="user_id", on_delete=models.DO_NOTHING, db_constraint=False)
    role_in_project = models.CharField(max_length=100, null=True)
    assigned_at = models.DateTimeField(default=timezone.now)

    class Meta(LegacyModel.Meta):
        db_table = "project_members"
        unique_together = (("project", "user"),)
        indexes = [models.Index(fields=["user"], name="idx_project_members_user")]


class ProjectMilestone(LegacyModel):
    id = models.AutoField(primary_key=True)
    project = models.ForeignKey("common.Project", db_column="project_id", on_delete=models.DO_NOTHING, db_constraint=False, related_name="milestones")
    title = models.CharField(max_length=150)
    due_date = models.DateField(null=True)
    status = models.CharField(max_length=12, choices=PROJECT_MILESTONE_STATUS, default="pending")
    notes = models.TextField(null=True)
    position = models.IntegerField(default=0)
    completed_at = models.DateTimeField(null=True)
    created_by = models.ForeignKey("common.User", db_column="created_by", null=True, on_delete=models.DO_NOTHING, db_constraint=False, related_name="created_project_milestones")
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField()

    class Meta(LegacyModel.Meta):
        db_table = "project_milestones"
        indexes = [models.Index(fields=["project", "position"], name="idx_project_milestone_order")]


class Content(LegacyModel):
    id = models.AutoField(primary_key=True)
    sheet_row_id = models.IntegerField(unique=True)
    client = models.ForeignKey("common.Client", db_column="client_id", null=True, on_delete=models.DO_NOTHING, db_constraint=False)
    client_name = models.CharField(max_length=150, null=True)
    department = models.CharField(max_length=50, null=True)
    content_date = models.DateField(null=True)
    start_date = models.DateField(null=True)
    content_type = models.CharField(max_length=50, null=True)
    content_topic = models.CharField(max_length=200, null=True)
    content_description = models.TextField(null=True)
    caption = models.TextField(null=True)
    campaign = models.CharField(max_length=150, null=True)
    hashtags = models.TextField(null=True)
    keywords = models.TextField(null=True)
    call_to_action = models.CharField(max_length=255, null=True)
    production_instructions = models.TextField(null=True)
    platform = models.CharField(max_length=50, null=True)
    priority = models.CharField(max_length=6, choices=PRIORITY, default="medium")
    assigned_to = models.ForeignKey("common.User", db_column="assigned_to", null=True, on_delete=models.DO_NOTHING, db_constraint=False, related_name="assigned_content")
    designer = models.ForeignKey("common.User", db_column="designer_id", null=True, on_delete=models.DO_NOTHING, db_constraint=False, related_name="designed_content")
    internal_reviewer = models.ForeignKey("common.User", db_column="internal_reviewer_id", null=True, on_delete=models.DO_NOTHING, db_constraint=False, related_name="reviewed_content")
    created_by = models.ForeignKey("common.User", db_column="created_by", null=True, on_delete=models.DO_NOTHING, db_constraint=False, related_name="created_content")
    updated_by = models.ForeignKey("common.User", db_column="updated_by", null=True, on_delete=models.DO_NOTHING, db_constraint=False, related_name="updated_content")
    status = models.CharField(max_length=24, choices=CONTENT_STATUS, default="planning")
    approval_status = models.CharField(max_length=24, choices=APPROVAL_STATUS, default="not_sent")
    publishing_status = models.CharField(max_length=20, choices=CONTENT_PUBLISHING_STATUS, default="not_scheduled")
    publishing_time = models.TimeField(null=True)
    internal_approval_required = models.BooleanField(default=False)
    client_approval_required = models.BooleanField(default=False)
    feedback = models.TextField(null=True)
    revision_count = models.IntegerField(default=0)
    design_deadline = models.DateField(null=True)
    final_deadline = models.DateField(null=True)
    approval_deadline = models.DateField(null=True)
    published_date = models.DateField(null=True)
    notes = models.TextField(null=True)
    asset_link = models.CharField(max_length=500, null=True)
    draft_link = models.CharField(max_length=500, null=True)
    final_delivery_link = models.CharField(max_length=500, null=True)
    published_url = models.CharField(max_length=500, null=True)
    post_link = models.CharField(max_length=500, null=True)
    last_synced_at = models.DateTimeField(null=True)
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField()

    class Meta(LegacyModel.Meta):
        db_table = "content"
        indexes = [models.Index(fields=["client"], name="idx_content_client"), models.Index(fields=["department"], name="idx_content_department"), models.Index(fields=["status"], name="idx_content_status"), models.Index(fields=["approval_status"], name="idx_content_approval_status"), models.Index(fields=["content_date"], name="idx_content_date"), models.Index(fields=["assigned_to"], name="idx_content_assigned_to"), models.Index(fields=["designer"], name="idx_content_designer"), models.Index(fields=["final_deadline"], name="idx_content_final_deadline")]


class Task(LegacyModel):
    id = models.AutoField(primary_key=True)
    task_code = models.CharField(max_length=20, null=True, unique=True)
    title = models.CharField(max_length=200)
    client = models.ForeignKey("common.Client", db_column="client_id", null=True, on_delete=models.DO_NOTHING, db_constraint=False)
    project = models.ForeignKey("common.Project", db_column="project_id", null=True, on_delete=models.DO_NOTHING, db_constraint=False)
    department = models.ForeignKey("common.Department", db_column="department_id", null=True, on_delete=models.DO_NOTHING, db_constraint=False)
    assignee = models.ForeignKey("common.User", db_column="assignee_id", null=True, on_delete=models.DO_NOTHING, db_constraint=False, related_name="assigned_tasks")
    created_by = models.ForeignKey("common.User", db_column="created_by", null=True, on_delete=models.DO_NOTHING, db_constraint=False, related_name="created_tasks")
    parent_task = models.ForeignKey("self", db_column="parent_task_id", null=True, on_delete=models.DO_NOTHING, db_constraint=False, related_name="subtasks")
    content = models.ForeignKey("common.Content", db_column="content_id", null=True, on_delete=models.DO_NOTHING, db_constraint=False)
    start_date = models.DateField(null=True)
    due_date = models.DateField(null=True)
    due_time = models.TimeField(null=True)
    priority = models.CharField(max_length=6, choices=PRIORITY, default="medium")
    status = models.CharField(max_length=17, choices=TASK_STATUS, default="to_do")
    description = models.TextField(null=True)
    notes = models.TextField(null=True)
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField()
    completed_at = models.DateTimeField(null=True)

    class Meta(LegacyModel.Meta):
        db_table = "tasks"
        indexes = [models.Index(fields=["assignee", "status"], name="idx_tasks_assignee_status"), models.Index(fields=["due_date"], name="idx_tasks_due"), models.Index(fields=["client"], name="idx_tasks_client"), models.Index(fields=["project"], name="idx_tasks_project"), models.Index(fields=["parent_task"], name="idx_tasks_parent"), models.Index(fields=["department"], name="idx_tasks_department"), models.Index(fields=["content"], name="idx_tasks_content"), models.Index(fields=["created_by"], name="idx_tasks_created_by"), models.Index(fields=["status"], name="idx_tasks_status"), models.Index(fields=["updated_at"], name="idx_tasks_updated_at")]


class TaskComment(LegacyModel):
    id = models.AutoField(primary_key=True)
    task = models.ForeignKey("common.Task", db_column="task_id", on_delete=models.DO_NOTHING, db_constraint=False)
    user = models.ForeignKey("common.User", db_column="user_id", null=True, on_delete=models.DO_NOTHING, db_constraint=False)
    comment = models.TextField()
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField()

    class Meta(LegacyModel.Meta):
        db_table = "task_comments"
        indexes = [models.Index(fields=["task"], name="idx_comments_task"), models.Index(fields=["user"], name="idx_comments_user")]


class TaskHistory(LegacyModel):
    id = models.AutoField(primary_key=True)
    task = models.ForeignKey("common.Task", db_column="task_id", on_delete=models.DO_NOTHING, db_constraint=False)
    changed_by = models.ForeignKey("common.User", db_column="changed_by", null=True, on_delete=models.DO_NOTHING, db_constraint=False)
    field_name = models.CharField(max_length=50)
    old_value = models.CharField(max_length=255, null=True)
    new_value = models.CharField(max_length=255, null=True)
    changed_at = models.DateTimeField(default=timezone.now)

    class Meta(LegacyModel.Meta):
        db_table = "task_history"
        indexes = [models.Index(fields=["task"], name="idx_history_task"), models.Index(fields=["changed_by"], name="idx_history_user"), models.Index(fields=["changed_at"], name="idx_history_changed_at")]


class ContentHistory(LegacyModel):
    id = models.AutoField(primary_key=True)
    content = models.ForeignKey("common.Content", db_column="content_id", on_delete=models.DO_NOTHING, db_constraint=False)
    changed_by = models.ForeignKey("common.User", db_column="changed_by", null=True, on_delete=models.DO_NOTHING, db_constraint=False)
    field_name = models.CharField(max_length=50)
    old_value = models.CharField(max_length=255, null=True)
    new_value = models.CharField(max_length=255, null=True)
    changed_at = models.DateTimeField(default=timezone.now)

    class Meta(LegacyModel.Meta):
        db_table = "content_history"
        indexes = [models.Index(fields=["content"], name="idx_content_history_content"), models.Index(fields=["changed_by"], name="idx_content_history_user")]


class ClientApproval(LegacyModel):
    """One client submission and its recorded response; older versions stay immutable in history."""
    id = models.AutoField(primary_key=True)
    client = models.ForeignKey("common.Client", db_column="client_id", on_delete=models.DO_NOTHING, db_constraint=False)
    content = models.ForeignKey("common.Content", db_column="content_id", on_delete=models.DO_NOTHING, db_constraint=False, related_name="client_approvals")
    submission_version = models.IntegerField()
    request_id = models.CharField(max_length=36, null=True, unique=True)
    submission_link = models.CharField(max_length=500, null=True)
    communication_channel = models.CharField(max_length=20, default="other")
    submitted_by = models.ForeignKey("common.User", db_column="submitted_by", null=True, on_delete=models.DO_NOTHING, db_constraint=False, related_name="client_approval_submissions")
    submitted_at = models.DateTimeField(default=timezone.now)
    response_status = models.CharField(max_length=24, default="pending_client_response")
    client_feedback = models.TextField(null=True)
    response_date = models.DateTimeField(null=True)
    smm_employee = models.ForeignKey("common.User", db_column="smm_employee_id", null=True, on_delete=models.DO_NOTHING, db_constraint=False, related_name="client_approval_responses")
    revision_number = models.IntegerField(default=0)
    next_follow_up_date = models.DateField(null=True)
    final_approval_date = models.DateTimeField(null=True)
    correction_task = models.ForeignKey("common.Task", db_column="correction_task_id", null=True, on_delete=models.DO_NOTHING, db_constraint=False)
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField()

    class Meta(LegacyModel.Meta):
        db_table = "client_approvals"
        unique_together = (("content", "submission_version"),)
        indexes = [models.Index(fields=["client", "response_status"], name="idx_approval_client_status"), models.Index(fields=["content", "submission_version"], name="idx_approval_content_version"), models.Index(fields=["next_follow_up_date"], name="idx_approval_follow_up")]


class ClientApprovalEvent(LegacyModel):
    """Append-only client response and SMM follow-up history for a submission."""
    id = models.AutoField(primary_key=True)
    approval = models.ForeignKey("common.ClientApproval", db_column="approval_id", on_delete=models.DO_NOTHING, db_constraint=False, related_name="responses")
    response_status = models.CharField(max_length=24)
    client_feedback = models.TextField(null=True)
    response_date = models.DateTimeField(default=timezone.now)
    smm_employee = models.ForeignKey("common.User", db_column="smm_employee_id", null=True, on_delete=models.DO_NOTHING, db_constraint=False)
    next_follow_up_date = models.DateField(null=True)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta(LegacyModel.Meta):
        db_table = "client_approval_events"
        indexes = [models.Index(fields=["approval", "response_date"], name="idx_approval_event_date")]


class Revision(LegacyModel):
    id = models.AutoField(primary_key=True)
    content = models.ForeignKey("common.Content", db_column="content_id", null=True, on_delete=models.DO_NOTHING, db_constraint=False)
    task = models.ForeignKey("common.Task", db_column="task_id", null=True, on_delete=models.DO_NOTHING, db_constraint=False)
    revision_number = models.IntegerField()
    kind = models.CharField(max_length=5, choices=REVISION_KIND, default="final")
    feedback = models.TextField(null=True)
    submission_link = models.CharField(max_length=500, null=True)
    submitted_by = models.ForeignKey("common.User", db_column="submitted_by", null=True, on_delete=models.DO_NOTHING, db_constraint=False, related_name="submitted_revisions")
    assigned_to = models.ForeignKey("common.User", db_column="assigned_to", null=True, on_delete=models.DO_NOTHING, db_constraint=False, related_name="assigned_revisions")
    status = models.CharField(max_length=11, choices=REVISION_STATUS, default="open")
    created_at = models.DateTimeField(default=timezone.now, db_column="created_date")
    updated_at = models.DateTimeField()
    completion_date = models.DateTimeField(null=True)

    class Meta(LegacyModel.Meta):
        db_table = "revisions"
        unique_together = (("content", "task", "revision_number"),)
        indexes = [models.Index(fields=["content"], name="idx_revisions_content"), models.Index(fields=["task"], name="idx_revisions_task"), models.Index(fields=["assigned_to", "status"], name="idx_revisions_assignee_status"), models.Index(fields=["submitted_by"], name="idx_revisions_submitted_by")]


class Communication(LegacyModel):
    id = models.AutoField(primary_key=True)
    client = models.ForeignKey("common.Client", db_column="client_id", on_delete=models.DO_NOTHING, db_constraint=False)
    project = models.ForeignKey("common.Project", db_column="project_id", null=True, on_delete=models.DO_NOTHING, db_constraint=False)
    content = models.ForeignKey("common.Content", db_column="content_id", null=True, on_delete=models.DO_NOTHING, db_constraint=False)
    comm_type = models.CharField(max_length=8, choices=COMMUNICATION_TYPE)
    message = models.TextField(null=True)
    added_by = models.ForeignKey("common.User", db_column="added_by", null=True, on_delete=models.DO_NOTHING, db_constraint=False)
    comm_date = models.DateField()
    comm_time = models.TimeField(null=True)
    follow_up_date = models.DateField(null=True)
    notes = models.TextField(null=True)
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField()

    class Meta(LegacyModel.Meta):
        db_table = "communications"
        indexes = [models.Index(fields=["client", "comm_date"], name="idx_comm_client_date"), models.Index(fields=["project"], name="idx_comm_project"), models.Index(fields=["content"], name="idx_comm_content"), models.Index(fields=["added_by"], name="idx_comm_added_by"), models.Index(fields=["comm_date", "comm_time", "id"], name="idx_comm_date_time"), models.Index(fields=["follow_up_date"], name="idx_comm_follow_up")]


class Notification(LegacyModel):
    id = models.AutoField(primary_key=True)
    user = models.ForeignKey("common.User", db_column="user_id", on_delete=models.DO_NOTHING, db_constraint=False)
    title = models.CharField(max_length=150, null=True)
    message = models.TextField(null=True)
    type = models.CharField(max_length=20, choices=NOTIFICATION_TYPE)
    related_task = models.ForeignKey("common.Task", db_column="related_task_id", null=True, on_delete=models.DO_NOTHING, db_constraint=False)
    related_content = models.ForeignKey("common.Content", db_column="related_content_id", null=True, on_delete=models.DO_NOTHING, db_constraint=False)
    is_read = models.BooleanField(default=False)
    read_at = models.DateTimeField(null=True)
    dedupe_key = models.CharField(max_length=120, null=True, unique=True)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta(LegacyModel.Meta):
        db_table = "notifications"
        indexes = [models.Index(fields=["user", "is_read"], name="idx_notif_user_read"), models.Index(fields=["user", "created_at"], name="idx_notif_user_created"), models.Index(fields=["related_task"], name="idx_notif_task"), models.Index(fields=["related_content"], name="idx_notif_content"), models.Index(fields=["created_at"], name="idx_notif_created_at")]


class ActivityLog(LegacyModel):
    id = models.AutoField(primary_key=True)
    user = models.ForeignKey("common.User", db_column="user_id", null=True, on_delete=models.DO_NOTHING, db_constraint=False)
    action = models.CharField(max_length=100)
    entity_type = models.CharField(max_length=50, null=True)
    entity_id = models.IntegerField(null=True)
    description = models.CharField(max_length=255, null=True)
    ip_address = models.CharField(max_length=45, null=True)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta(LegacyModel.Meta):
        db_table = "activity_logs"
        indexes = [models.Index(fields=["entity_type", "entity_id"], name="idx_activity_entity"), models.Index(fields=["user"], name="idx_activity_user"), models.Index(fields=["action"], name="idx_activity_action"), models.Index(fields=["created_at"], name="idx_activity_created_at")]


class ContentWorkspace(LegacyModel):
    """Database-backed storage for dynamic department content workspaces."""
    id = models.AutoField(primary_key=True)
    department = models.CharField(max_length=100, unique=True)
    columns_json = models.JSONField(default=list)
    rows_json = models.JSONField(default=list)
    version = models.IntegerField(default=1)
    is_historical = models.BooleanField(default=False)
    updated_by = models.ForeignKey("common.User", db_column="updated_by", null=True, on_delete=models.DO_NOTHING, db_constraint=False)
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField()

    class Meta(LegacyModel.Meta):
        db_table = "content_workspaces"
        indexes = [
            models.Index(fields=["is_historical"], name="idx_cw_historical"),
        ]


class DailyChecklist(LegacyModel):
    id = models.AutoField(primary_key=True)
    client = models.ForeignKey("common.Client", db_column="client_id", on_delete=models.CASCADE, related_name="daily_checklists")
    checklist_date = models.DateField()
    created_by = models.ForeignKey("common.User", db_column="created_by_id", null=True, on_delete=models.SET_NULL, related_name="created_daily_checklists")
    updated_by = models.ForeignKey("common.User", db_column="updated_by_id", null=True, on_delete=models.SET_NULL, related_name="updated_daily_checklists")
    updated_at = models.DateTimeField(default=timezone.now)

    class Meta(LegacyModel.Meta):
        db_table = "daily_smm_checklists"
        constraints = [models.UniqueConstraint(fields=["client", "checklist_date"], name="uniq_daily_smm_client_date")]
        indexes = [models.Index(fields=["checklist_date"], name="idx_daily_smm_date")]


class DailyChecklistItem(LegacyModel):
    id = models.AutoField(primary_key=True)
    checklist = models.ForeignKey("common.DailyChecklist", db_column="checklist_id", on_delete=models.CASCADE, related_name="items")
    activity_key = models.CharField(max_length=40)
    activity_name = models.CharField(max_length=100)
    activity_order = models.PositiveSmallIntegerField()
    item_key = models.CharField(max_length=40)
    item_name = models.CharField(max_length=150)
    item_order = models.PositiveSmallIntegerField()
    is_completed = models.BooleanField(default=False)
    completed_at = models.DateTimeField(null=True)

    class Meta(LegacyModel.Meta):
        db_table = "daily_smm_checklist_items"
        constraints = [models.UniqueConstraint(fields=["checklist", "activity_key", "item_key"], name="uniq_daily_smm_checklist_item")]
        indexes = [models.Index(fields=["checklist", "activity_order"], name="idx_daily_smm_activity_order")]
