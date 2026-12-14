import django.db.models.deletion
import django.utils.timezone
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("common", "0013_daily_smm_checklists"),
    ]

    operations = [
        migrations.CreateModel(
            name="ClientEditorAssignment",
            fields=[
                ("id", models.AutoField(primary_key=True, serialize=False)),
                ("assigned_at", models.DateTimeField(default=django.utils.timezone.now)),
                (
                    "client",
                    models.ForeignKey(
                        db_column="client_id",
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="editor_assignments",
                        to="common.client",
                    ),
                ),
                (
                    "user",
                    models.ForeignKey(
                        db_column="user_id",
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="client_editor_assignments",
                        to="common.user",
                    ),
                ),
            ],
            options={
                "db_table": "client_editor_assignments",
                "managed": True,
                "unique_together": {("client", "user")},
            },
        ),
        migrations.AddIndex(
            model_name="clienteditorassignment",
            index=models.Index(fields=["user"], name="idx_client_editor_user"),
        ),
    ]
