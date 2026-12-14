import os
import secrets
import bcrypt
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from apps.common.models import Department, Role, User


def _next_employee_code():
    maximum = 0
    for val in User.objects.filter(employee_code__startswith="EMP").values_list("employee_code", flat=True):
        suffix = (val or "")[3:]
        if suffix.isdigit():
            maximum = max(maximum, int(suffix))
    return f"EMP{maximum + 1:03d}"


def _hash_password(raw_password):
    rounds = int(os.environ.get("BCRYPT_SALT_ROUNDS", "12"))
    return bcrypt.hashpw(raw_password.encode("utf-8")[:72], bcrypt.gensalt(rounds=rounds)).decode("ascii")


class Command(BaseCommand):
    help = "Verify CRM roles, departments, and ensure Super Admin, Admin, SMM Employee, and Video Editing Employee accounts exist without altering existing records."

    def add_arguments(self, parser):
        parser.add_argument("--password", type=str, default=None, help="Initial password to assign only to newly created missing accounts.")

    def handle(self, *args, **options):
        now = timezone.now()
        raw_password = options.get("password") or os.environ.get("CRM_INIT_PASSWORD") or secrets.token_urlsafe(12)
        generated_password = options.get("password") is None and not os.environ.get("CRM_INIT_PASSWORD")

        created_accounts = []
        with transaction.atomic():
            role_objs = {}
            for role_name, desc in (
                ("admin", "Organization Super Administrator"),
                ("department_manager", "Department Administrator"),
                ("employee", "Department Employee"),
            ):
                role_obj, _ = Role.objects.get_or_create(
                    name=role_name,
                    defaults={"description": desc, "created_at": now, "updated_at": now},
                )
                role_objs[role_name] = role_obj

            dept_objs = {}
            for dept_name in ("SMM", "Video Editing", "Videography", "SEO", "Web Development", "Designing", "Cinematographer"):
                dept_obj, _ = Department.objects.get_or_create(
                    name=dept_name,
                    defaults={"description": f"{dept_name} department", "created_at": now, "updated_at": now},
                )
                dept_objs[dept_name] = dept_obj

            targets = [
                {
                    "portal": "Super Admin",
                    "exists": User.objects.filter(role=role_objs["admin"], status="active", registration_status="approved").exists(),
                    "username": "superadmin",
                    "name": "Super Admin",
                    "email": "superadmin@sagegfx.local",
                    "role": role_objs["admin"],
                    "department": None,
                    "designation": "Super Administrator",
                },
                {
                    "portal": "Admin",
                    "exists": User.objects.filter(role=role_objs["department_manager"], status="active", registration_status="approved").exists(),
                    "username": "admin.manager",
                    "name": "Admin Manager",
                    "email": "admin.manager@sagegfx.local",
                    "role": role_objs["department_manager"],
                    "department": dept_objs["SMM"],
                    "designation": "Department Admin",
                },
                {
                    "portal": "SMM Employee",
                    "exists": User.objects.filter(role=role_objs["employee"], department=dept_objs["SMM"], status="active", registration_status="approved").exists(),
                    "username": "demo.smm",
                    "name": "SMM Employee",
                    "email": "demo.smm@sagegfx.local",
                    "role": role_objs["employee"],
                    "department": dept_objs["SMM"],
                    "designation": "Social Media Executive",
                },
                {
                    "portal": "Video Editing Employee",
                    "exists": User.objects.filter(role=role_objs["employee"], department=dept_objs["Video Editing"], status="active", registration_status="approved").exists(),
                    "username": "demo.videoediting",
                    "name": "Video Editor",
                    "email": "demo.videoediting@sagegfx.local",
                    "role": role_objs["employee"],
                    "department": dept_objs["Video Editing"],
                    "designation": "Video Editor",
                },
            ]

            for spec in targets:
                if spec["exists"]:
                    continue
                if User.objects.filter(username=spec["username"]).exists() or User.objects.filter(email=spec["email"]).exists():
                    continue
                user = User.objects.create(
                    employee_code=_next_employee_code(),
                    name=spec["name"],
                    username=spec["username"],
                    email=spec["email"],
                    password_hash=_hash_password(raw_password),
                    role=spec["role"],
                    department=spec["department"],
                    designation=spec["designation"],
                    status="active",
                    registration_status="approved",
                    created_at=now,
                    updated_at=now,
                )
                created_accounts.append((spec["portal"], user.username, user.email, user.employee_code))

        self.stdout.write(self.style.SUCCESS("Roles & departments verified."))
        if created_accounts:
            self.stdout.write("Created missing portal accounts:")
            for portal, uname, email, code in created_accounts:
                self.stdout.write(f"  - {portal}: username={uname}, email={email}, code={code}")
            if generated_password:
                self.stdout.write(f"Initial password for newly created accounts: {raw_password}")
        else:
            self.stdout.write("All 4 portal login categories already have active approved users in the database.")
