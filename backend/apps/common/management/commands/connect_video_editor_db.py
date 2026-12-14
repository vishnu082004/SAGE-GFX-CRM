"""Connect existing clients, projects, SMM content, and Video Editing staff safely without modifying existing records."""
from datetime import timedelta

from django.core.management.base import BaseCommand
from django.db import transaction
from django.db.models import Max
from django.utils import timezone

from apps.common.models import (
    Client,
    ClientEditorAssignment,
    Content,
    Department,
    Project,
    Task,
    User,
)


class Command(BaseCommand):
    help = "Safely connect Video Editing employees to existing active clients and add initial linked work only when empty."

    def handle(self, *args, **options):
        now = timezone.now()
        today = timezone.localdate()

        video_dept = Department.objects.filter(name__iexact="Video Editing").first()
        smm_dept = Department.objects.filter(name__iexact="SMM").first()
        if not video_dept:
            self.stdout.write(self.style.WARNING("Video Editing department not found; skipping."))
            return

        editors = list(
            User.objects.filter(department_id=video_dept.id, status="active", registration_status="approved").order_by("id")
        )
        if not editors:
            self.stdout.write(self.style.WARNING("No active approved Video Editing users found; skipping."))
            return

        primary_editor = next((u for u in editors if u.username == "demo.videoediting"), editors[0])
        smm_owner = User.objects.filter(
            department__name__iexact="SMM", status="active", registration_status="approved"
        ).order_by("id").first()
        creator = smm_owner or User.objects.filter(role__name__iexact="admin", status="active").order_by("id").first()

        active_clients = list(Client.objects.filter(status="active").order_by("id"))
        if not active_clients:
            self.stdout.write(self.style.WARNING("No active clients in DB; nothing to connect."))
            return

        linked_clients = 0
        created_content = 0
        created_tasks = 0

        with transaction.atomic():
            if not ClientEditorAssignment.objects.exists():
                for client in active_clients:
                    _, created = ClientEditorAssignment.objects.get_or_create(
                        client_id=client.id,
                        user_id=primary_editor.id,
                        defaults={"assigned_at": now},
                    )
                    if created:
                        linked_clients += 1

            first_client = active_clients[0]
            client_project = (
                Project.objects.filter(client_id=first_client.id, department_id=smm_dept.id).first()
                if smm_dept
                else Project.objects.filter(client_id=first_client.id).first()
            )

            linked_content = Content.objects.filter(designer_id__in=[u.id for u in editors]).first()
            if not linked_content and Content.objects.count() == 0:
                next_row = (Content.objects.aggregate(value=Max("sheet_row_id"))["value"] or 0) + 1
                linked_content = Content.objects.create(
                    sheet_row_id=next_row,
                    client_id=first_client.id,
                    department="SMM",
                    content_date=today + timedelta(days=2),
                    start_date=today,
                    design_deadline=today + timedelta(days=1),
                    final_deadline=today + timedelta(days=2),
                    platform="Instagram",
                    content_type="Reel",
                    content_topic=f"{first_client.name} — Brand Reel Cut",
                    production_instructions="9:16 vertical reel edit with caption safe zones and brand intro sting.",
                    priority="high",
                    status="in_production",
                    approval_status="not_sent",
                    publishing_status="not_scheduled",
                    assigned_to_id=smm_owner.id if smm_owner else None,
                    designer_id=primary_editor.id,
                    created_by_id=creator.id if creator else None,
                    updated_by_id=creator.id if creator else None,
                    created_at=now,
                    updated_at=now,
                )
                created_content += 1

            if not Task.objects.filter(department_id=video_dept.id).exists() and creator:
                max_num = 0
                for code in Task.objects.filter(task_code__startswith="TSK").values_list("task_code", flat=True):
                    suffix = (code or "")[3:]
                    if suffix.isdigit():
                        max_num = max(max_num, int(suffix))
                Task.objects.create(
                    task_code=f"TSK{max_num + 1:04d}",
                    title=f"Edit {first_client.name} Instagram Reel",
                    description="Complete video cut, color grade, captions, and submit final render link for SMM review.",
                    client_id=first_client.id,
                    project_id=client_project.id if client_project else None,
                    department_id=video_dept.id,
                    assignee_id=primary_editor.id,
                    created_by_id=creator.id,
                    content_id=linked_content.id if linked_content else None,
                    start_date=today,
                    due_date=today + timedelta(days=1),
                    priority="high",
                    status="in_progress",
                    created_at=now,
                    updated_at=now,
                )
                created_tasks += 1

        self.stdout.write(
            self.style.SUCCESS(
                f"Video Editor DB sync complete: linked_clients={linked_clients}, "
                f"created_content={created_content}, created_tasks={created_tasks}, editor={primary_editor.username}"
            )
        )
