from rest_framework import serializers

STATUSES = ("new", "contacted", "qualified", "proposal", "won", "lost")
PROPOSAL_STATUSES = ("draft", "sent", "accepted", "rejected", "expired")
DELIVERY_CHANNELS = ("email", "whatsapp", "in_person", "other")


class LeadSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=150, trim_whitespace=True)
    company = serializers.CharField(max_length=150, required=False, allow_blank=True, allow_null=True)
    contactPerson = serializers.CharField(max_length=100, required=False, allow_blank=True, allow_null=True)
    email = serializers.EmailField(max_length=150, required=False, allow_blank=True, allow_null=True)
    phone = serializers.CharField(max_length=20, required=False, allow_blank=True, allow_null=True)
    source = serializers.CharField(max_length=100, required=False, allow_blank=True, allow_null=True)
    status = serializers.ChoiceField(choices=STATUSES, required=False)
    estimatedValue = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=0, required=False, allow_null=True)
    followUpDate = serializers.DateField(required=False, allow_null=True)
    notes = serializers.CharField(required=False, allow_blank=True, allow_null=True)
    departmentId = serializers.IntegerField(required=False, allow_null=True, min_value=1)
    assignedToId = serializers.IntegerField(required=False, allow_null=True, min_value=1)

    def validate(self, attrs):
        if not attrs.get("name", "").strip():
            raise serializers.ValidationError({"name": "Lead name is required."})
        return attrs


class LeadProposalSerializer(serializers.Serializer):
    title = serializers.CharField(max_length=150, trim_whitespace=True)
    amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=0, required=False, allow_null=True)
    status = serializers.ChoiceField(choices=PROPOSAL_STATUSES, required=False)
    deliveryChannel = serializers.ChoiceField(
        choices=DELIVERY_CHANNELS, required=False, allow_null=True, source="delivery_channel"
    )
    notes = serializers.CharField(required=False, allow_blank=True, allow_null=True)


class LeadProposalStatusSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=PROPOSAL_STATUSES)
