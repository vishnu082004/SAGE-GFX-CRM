from rest_framework import serializers

from apps.common.serializers import OptionalDateField, OptionalTextField


class ContentWriteSerializer(serializers.Serializer):
    contentDate = OptionalDateField(label="Content date", source="content_date")
    clientName = OptionalTextField(max_length=150, label="Client", source="client_name")
    clientId = serializers.IntegerField(min_value=1, required=False, allow_null=True, source="client_id")
    department = serializers.ChoiceField(choices=("SEO", "SMM", "Web Development", "Videography", "Video Editing"), required=False, allow_null=True)
    platform = OptionalTextField(max_length=50, label="Platform")
    topic = OptionalTextField(max_length=200, label="Topic", source="content_topic")
    contentType = OptionalTextField(max_length=50, label="Content type", source="content_type")
    description = OptionalTextField(max_length=10000, label="Content description", source="content_description")
    startDate = OptionalDateField(label="Start date", source="start_date")
    dueDate = OptionalDateField(label="Due date", source="final_deadline")
    assignedToId = serializers.IntegerField(min_value=1, required=False, allow_null=True, source="assigned_to_id")
    priority = serializers.ChoiceField(choices=("low", "medium", "high", "urgent"), required=False)
    caption = OptionalTextField(max_length=10000, label="Caption")
    notes = OptionalTextField(max_length=10000, label="Internal notes")
    assetLink = serializers.URLField(max_length=500, required=False, allow_null=True, allow_blank=True, source="asset_link")
    draftLink = serializers.URLField(max_length=500, required=False, allow_null=True, allow_blank=True, source="draft_link")
    finalDeliveryLink = serializers.URLField(max_length=500, required=False, allow_null=True, allow_blank=True, source="final_delivery_link")
    publishedUrl = serializers.URLField(max_length=500, required=False, allow_null=True, allow_blank=True, source="published_url")
    publishedDate = OptionalDateField(label="Published date", source="published_date")
    productionStatus = serializers.ChoiceField(choices=("planning", "plan_review", "plan_changes_requested", "plan_approved", "in_production", "smm_review", "final_review", "revision_requested", "approved", "published", "cancelled"), required=False, source="status")

    def validate(self, attrs):
        if not self.partial and not attrs.get("content_date"):
            raise serializers.ValidationError({"contentDate": "Content date is required"})
        if not self.partial and not attrs.get("platform"):
            raise serializers.ValidationError({"platform": "Platform is required"})
        if not self.partial and (not attrs.get("content_topic") or len(attrs["content_topic"]) < 2):
            raise serializers.ValidationError({"topic": "Topic must be at least 2 characters"})
        if "content_topic" in attrs and attrs["content_topic"] and len(attrs["content_topic"]) < 2:
            raise serializers.ValidationError({"topic": "Topic must be at least 2 characters"})
        if attrs.get("start_date") and attrs.get("final_deadline") and attrs["final_deadline"] < attrs["start_date"]:
            raise serializers.ValidationError({"dueDate": "Due date cannot be before the start date."})
        return attrs


class ApprovalSubmissionSerializer(serializers.Serializer):
    submissionLink = serializers.URLField(max_length=500, required=False, allow_null=True, allow_blank=True)
    requestId = serializers.UUIDField(required=False, source="request_id")
    channel = serializers.ChoiceField(choices=("whatsapp", "email", "phone", "other"), required=False, default="other", source="communication_channel")
    nextFollowUpDate = OptionalDateField(label="Next follow-up date", source="next_follow_up_date")


class ApprovalResponseSerializer(serializers.Serializer):
    responseStatus = serializers.ChoiceField(choices=("approved", "rejected", "changes_requested", "no_response", "follow_up_required"), source="response_status")
    clientFeedback = serializers.CharField(required=False, allow_blank=True, allow_null=True, source="client_feedback")
    nextFollowUpDate = OptionalDateField(label="Next follow-up date", source="next_follow_up_date")
    assignedToId = serializers.IntegerField(required=False, allow_null=True, min_value=1, source="assigned_to_id")

    def validate(self, attrs):
        if attrs.get("response_status") in ("rejected", "changes_requested") and not (attrs.get("client_feedback") or "").strip():
            raise serializers.ValidationError({"clientFeedback": "Record the client's exact feedback for a rejection or correction request."})
        return attrs


class RevisionSubmissionSerializer(serializers.Serializer):
    submissionLink = serializers.URLField(max_length=500, source="submission_link")
