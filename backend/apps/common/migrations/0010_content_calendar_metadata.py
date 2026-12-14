from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [("common", "0009_lead")]

    operations = [
        migrations.AlterField(
            "content", "status",
            models.CharField(choices=[("planning", "planning"), ("plan_review", "plan_review"),
                                      ("plan_changes_requested", "plan_changes_requested"), ("plan_approved", "plan_approved"),
                                      ("in_production", "in_production"), ("smm_review", "smm_review"),
                                      ("final_review", "final_review"), ("revision_requested", "revision_requested"),
                                      ("approved", "approved"), ("completed", "completed"),
                                      ("published", "published"), ("cancelled", "cancelled")], default="planning", max_length=24),
        ),
        migrations.AddField("content", "campaign", models.CharField(max_length=150, null=True)),
        migrations.AddField("content", "hashtags", models.TextField(null=True)),
        migrations.AddField("content", "keywords", models.TextField(null=True)),
        migrations.AddField("content", "call_to_action", models.CharField(max_length=255, null=True)),
        migrations.AddField("content", "production_instructions", models.TextField(null=True)),
        migrations.AddField(
            "content", "internal_reviewer",
            models.ForeignKey(db_column="internal_reviewer_id", db_constraint=False, null=True,
                              on_delete=django.db.models.deletion.DO_NOTHING,
                              related_name="reviewed_content", to="common.user"),
        ),
        migrations.AddField(
            "content", "publishing_status",
            models.CharField(choices=[("not_scheduled", "not_scheduled"), ("scheduled", "scheduled"),
                                      ("publishing_failed", "publishing_failed"), ("published", "published"),
                                      ("cancelled", "cancelled")], default="not_scheduled", max_length=20),
        ),
        migrations.AddField("content", "publishing_time", models.TimeField(null=True)),
        migrations.AddField("content", "internal_approval_required", models.BooleanField(default=False)),
        migrations.AddField("content", "client_approval_required", models.BooleanField(default=False)),
        migrations.AddField("content", "approval_deadline", models.DateField(null=True)),
    ]
