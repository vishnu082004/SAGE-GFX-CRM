from rest_framework import serializers

from apps.common.serializers import OptionalDateField, OptionalTextField


class SafeHttpUrlField(serializers.URLField):
    default_error_messages = {"invalid": "Enter a valid http:// or https:// URL."}

    def __init__(self, **kwargs):
        super().__init__(max_length=500, **kwargs)

    def to_internal_value(self, data):
        value = super().to_internal_value(data)
        if value and not value.lower().startswith(("http://", "https://")):
            self.fail("invalid")
        return value


class ContentWriteSerializer(serializers.Serializer):
    contentDate = OptionalDateField(label="Content date", source="content_date")
    clientName = OptionalTextField(max_length=150, label="Client", source="client_name")
    clientId = serializers.IntegerField(min_value=1, required=False, allow_null=True, source="client_id")
    department = serializers.ChoiceField(choices=("SEO", "SMM", "Web Development", "Videography", "Video Editing"), required=False, allow_null=True)
    platform = OptionalTextField(max_length=50, label="Platform")
    topic = OptionalTextField(max_length=200, label="Topic", source="content_topic")
    contentType = OptionalTextField(max_length=50, label="Content type", source="content_type")
    description = OptionalTextField(max_length=10000, label="Content description", source="content_description")
    campaign = OptionalTextField(max_length=150, label="Campaign")
    hashtags = OptionalTextField(max_length=5000, label="Hashtags")
    keywords = OptionalTextField(max_length=5000, label="Keywords")
    callToAction = OptionalTextField(max_length=255, label="Call to action", source="call_to_action")
    productionInstructions = OptionalTextField(max_length=10000, label="Production instructions", source="production_instructions")
    startDate = OptionalDateField(label="Start date", source="start_date")
    dueDate = OptionalDateField(label="Due date", source="final_deadline")
    assignedToId = serializers.IntegerField(min_value=1, required=False, allow_null=True, source="assigned_to_id")
    designerId = serializers.IntegerField(min_value=1, required=False, allow_null=True, source="designer_id")
    internalReviewerId = serializers.IntegerField(min_value=1, required=False, allow_null=True, source="internal_reviewer_id")
    priority = serializers.ChoiceField(choices=("low", "medium", "high", "urgent"), required=False)
    caption = OptionalTextField(max_length=10000, label="Caption")
    notes = OptionalTextField(max_length=10000, label="Internal notes")
    assetLink = SafeHttpUrlField(required=False, allow_null=True, allow_blank=True, source="asset_link")
    draftLink = SafeHttpUrlField(required=False, allow_null=True, allow_blank=True, source="draft_link")
    finalDeliveryLink = SafeHttpUrlField(required=False, allow_null=True, allow_blank=True, source="final_delivery_link")
    publishedUrl = SafeHttpUrlField(required=False, allow_null=True, allow_blank=True, source="published_url")
    publishedDate = OptionalDateField(label="Published date", source="published_date")
    publishingStatus = serializers.ChoiceField(choices=("not_scheduled", "scheduled", "publishing_failed", "published", "cancelled"), required=False, source="publishing_status")
    publishingTime = serializers.TimeField(required=False, allow_null=True, source="publishing_time")
    approvalDeadline = OptionalDateField(label="Approval deadline", source="approval_deadline")
    internalApprovalRequired = serializers.BooleanField(required=False, source="internal_approval_required")
    clientApprovalRequired = serializers.BooleanField(required=False, source="client_approval_required")
    productionStatus = serializers.ChoiceField(choices=("planning", "plan_review", "plan_changes_requested", "plan_approved", "in_production", "smm_review", "final_review", "revision_requested", "approved", "completed", "published", "cancelled"), required=False, source="status")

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
    submissionLink = SafeHttpUrlField(required=False, allow_null=True, allow_blank=True, source="submission_link")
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
    submissionLink = SafeHttpUrlField(source="submission_link")


class EditorSubmitContentSerializer(serializers.Serializer):
    productionStatus = serializers.ChoiceField(
        choices=("in_production", "smm_review"),
        required=False,
        source="status",
    )
    status = serializers.ChoiceField(
        choices=("in_production", "smm_review"),
        required=False,
    )
    draftLink = SafeHttpUrlField(required=False, allow_null=True, allow_blank=True, source="draft_link")
    finalDeliveryLink = SafeHttpUrlField(required=False, allow_null=True, allow_blank=True, source="final_delivery_link")
    notes = OptionalTextField(max_length=10000, label="Editor notes")

    def validate(self, attrs):
        status_val = attrs.get("status")
        if not attrs:
            raise serializers.ValidationError("Provide a link, status, or note to update.")
        if status_val and status_val not in ("in_production", "smm_review"):
            raise serializers.ValidationError({"status": "Editors can move content to In Production or SMM Review."})
        return attrs
