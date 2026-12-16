from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("common", "0014_client_editor_assignments")]

    operations = [
        migrations.AddField(
            model_name="lead",
            name="whatsapp",
            field=models.CharField(max_length=20, null=True),
        ),
        migrations.AddField(
            model_name="lead",
            name="industry",
            field=models.CharField(max_length=100, null=True),
        ),
        migrations.AddField(
            model_name="leadproposal",
            name="proposal_data",
            field=models.JSONField(blank=True, default=dict),
        ),
        migrations.AddField(
            model_name="leadproposal",
            name="agreement_data",
            field=models.JSONField(blank=True, null=True),
        ),
    ]
