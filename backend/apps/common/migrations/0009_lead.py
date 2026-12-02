from django.db import migrations, models
import django.db.models.deletion
import django.utils.timezone


class Migration(migrations.Migration):
    dependencies = [("common", "0008_approval_channel")]

    operations = [
        migrations.CreateModel(
            name="Lead",
            fields=[
                ("id", models.AutoField(primary_key=True, serialize=False)),
                ("name", models.CharField(max_length=150)),
                ("company", models.CharField(max_length=150, null=True)),
                ("contact_person", models.CharField(max_length=100, null=True)),
                ("email", models.CharField(max_length=150, null=True)),
                ("phone", models.CharField(max_length=20, null=True)),
                ("source", models.CharField(max_length=100, null=True)),
                ("status", models.CharField(default="new", max_length=20)),
                ("estimated_value", models.DecimalField(decimal_places=2, max_digits=12, null=True)),
                ("follow_up_date", models.DateField(null=True)),
                ("notes", models.TextField(null=True)),
                ("created_at", models.DateTimeField(default=django.utils.timezone.now)),
                ("updated_at", models.DateTimeField()),
                ("created_by", models.ForeignKey(db_column="created_by", db_constraint=False, null=True, on_delete=django.db.models.deletion.DO_NOTHING, to="common.user")),
            ],
            options={"db_table": "leads", "managed": True, "indexes": [models.Index(fields=["status"], name="idx_leads_status"), models.Index(fields=["name"], name="idx_leads_name")]},
        ),
    ]
