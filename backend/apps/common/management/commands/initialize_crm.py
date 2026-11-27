from getpass import getpass

import bcrypt
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from apps.common.models import Department, Role, User


ROLES = {
    "admin": "Full access to every module and setting",
    "employee": "Access limited to assigned work",
    "department_manager": "Department-scoped team and content management",
}
DEPARTMENTS = {
    "SMM": "Social media management",
    "SEO": "Search engine optimisation",
    "Web Development": "Websites, web apps and maintenance",
    "Designing": "Visual design and creative production",
    "Cinematographer": "Video production and cinematography",
}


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
