from getpass import getpass

import bcrypt
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from apps.common.models import ContentWorkspace, Department, Role, Service, User
from apps.content.workspace_db import ACTIVE_DEPARTMENTS, default_columns


ROLES = {
    "admin": "Full access to every module and setting",
    "employee": "Access limited to assigned work",
    "department_manager": "Department-scoped team and content management",
}
DEPARTMENTS = {
    "SEO": "Search engine optimisation",
    "SMM": "Social media management",
    "Web Development": "Websites, web apps and maintenance",
    "Videography": "Video production and cinematography",
    "Video Editing": "Video editing and post-production",
}
SERVICES = (
    ("SEO Optimization", "SEO", "Technical SEO, keyword strategy, and search performance"),
    ("Social Media Management", "SMM", "Content calendar planning, publishing, and community management"),
    ("Graphic Design & Creatives", "SMM", "Brand creatives, social posts, and visual assets"),
    ("Web Development & Maintenance", "Web Development", "Websites, landing pages, web apps, and ongoing maintenance"),
    ("Videography & Shoots", "Videography", "On-site shoots, reels capture, and cinematography"),
    ("Video & Reel Editing", "Video Editing", "Post-production editing, reels, motion graphics, and color grading"),
)


class Command(BaseCommand):
    help = "Create CRM reference roles and departments, then prompt for the first admin account."

    def add_arguments(self, parser):
        parser.add_argument(
            "--reference-data-only",
            action="store_true",
            help="Create roles and departments without prompting for an administrator.",
        )

    @transaction.atomic
    def handle(self, *args, **options):
        now = timezone.now()
        for name, description in ROLES.items():
            Role.objects.update_or_create(
                name=name,
                defaults={"description": description, "updated_at": now},
                create_defaults={"description": description, "created_at": now, "updated_at": now},
            )
        for name, description in DEPARTMENTS.items():
            Department.objects.update_or_create(
                name=name,
                defaults={"description": description, "updated_at": now},
                create_defaults={"description": description, "created_at": now, "updated_at": now},
            )
        department_map = {dept.name: dept for dept in Department.objects.all()}
        for service_name, dept_name, description in SERVICES:
            Service.objects.update_or_create(
                name=service_name,
                defaults={"department": department_map.get(dept_name), "description": description, "updated_at": now},
                create_defaults={"department": department_map.get(dept_name), "description": description, "created_at": now, "updated_at": now},
            )
        for dept_name in ACTIVE_DEPARTMENTS:
            ContentWorkspace.objects.get_or_create(
                department=dept_name,
                defaults={
                    "columns_json": default_columns(dept_name),
                    "rows_json": [],
                    "version": 1,
                    "is_historical": False,
                    "created_at": now,
                    "updated_at": now,
                },
            )

        admin_role = Role.objects.get(name="admin")
        if options["reference_data_only"]:
            self.stdout.write(self.style.SUCCESS("CRM roles and departments are ready."))
            return
        if User.objects.filter(role=admin_role).exists():
            self.stdout.write(self.style.SUCCESS("CRM roles and departments are ready; an admin account already exists."))
            return

        self.stdout.write("Create the first CRM administrator. Password input is hidden.")
        name = input("Full name: ").strip()
        username = input("Username: ").strip()
        email = input("Email: ").strip().lower()
        password = getpass("Password (minimum 12 characters): ")
        confirmation = getpass("Confirm password: ")
        if not name or not username or not email or "@" not in email:
            raise CommandError("Name, username, and a valid email address are required.")
        if len(password) < 12 or password != confirmation:
            raise CommandError("Passwords must match and contain at least 12 characters.")
        if len(password.encode("utf-8")) > 72:
            raise CommandError("Password must not exceed 72 UTF-8 bytes.")
        if User.objects.filter(username=username).exists() or User.objects.filter(email=email).exists():
            raise CommandError("That username or email is already in use; no user was created.")

        User.objects.create(
            name=name,
            username=username,
            email=email,
            password_hash=bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("ascii"),
            role=admin_role,
            designation="Administrator",
            status="active",
            created_at=now,
            updated_at=now,
        )
        self.stdout.write(self.style.SUCCESS("CRM initialized and the first administrator was created."))
