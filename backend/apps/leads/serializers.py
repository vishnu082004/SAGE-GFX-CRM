from decimal import Decimal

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
    whatsapp = serializers.CharField(max_length=20, required=False, allow_blank=True, allow_null=True)
    industry = serializers.CharField(max_length=100, required=False, allow_blank=True, allow_null=True)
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
    proposalData = serializers.JSONField(required=False, source="proposal_data")

    def validate_proposalData(self, value):
        if not isinstance(value, dict):
            raise serializers.ValidationError("Proposal details must be an object.")
        services = value.get("services", [])
        if not isinstance(services, list) or len(services) > 30:
            raise serializers.ValidationError({"services": "Choose no more than 30 services."})
        if not services or not any(isinstance(item, dict) and item.get("selected") is True for item in services):
            raise serializers.ValidationError({"services": "Select at least one service."})
        for index, item in enumerate(services):
            if not isinstance(item, dict):
                raise serializers.ValidationError({"services": f"Service {index + 1} must be an object."})
            if not isinstance(item.get("name"), str) or not item["name"].strip() or len(item["name"]) > 120:
                raise serializers.ValidationError({"services": f"Service {index + 1} needs a valid name."})
            try:
                price = Decimal(str(item.get("price", "")))
            except Exception as exc:
                raise serializers.ValidationError({"services": f"Service {index + 1} needs a valid price."}) from exc
            if not price.is_finite() or price < 0 or price > Decimal("9999999999.99"):
                raise serializers.ValidationError({"services": f"Service {index + 1} price is out of range."})
            if item.get("unit") not in ("/mo", "one-time"):
                raise serializers.ValidationError({"services": f"Service {index + 1} has an invalid billing unit."})
            if not isinstance(item.get("selected"), bool):
                raise serializers.ValidationError({"services": f"Service {index + 1} selection must be boolean."})
        selected_total = sum(
            (Decimal(str(item["price"])) for item in services if item.get("selected")),
            Decimal("0"),
        )
        if selected_total > Decimal("9999999999.99"):
            raise serializers.ValidationError({"services": "Selected service total exceeds the supported amount."})
        for field, limit in (("contactName", 100), ("company", 150), ("industry", 100), ("whatsapp", 30), ("email", 150)):
            if not isinstance(value.get(field, ""), str) or len(value.get(field, "")) > limit:
                raise serializers.ValidationError({field: f"Keep this field under {limit} characters."})
        if value.get("email"):
            serializers.EmailField(max_length=150).run_validation(value["email"])
        if isinstance(value.get("validDays", 15), bool):
            raise serializers.ValidationError({"validDays": "Enter a valid proposal validity period."})
        try:
            discount = Decimal(str(value.get("discountPercent", 0)))
        except Exception as exc:
            raise serializers.ValidationError({"discountPercent": "Enter a valid discount."}) from exc
        if not discount.is_finite() or discount < 0 or discount > 100:
            raise serializers.ValidationError({"discountPercent": "Discount must be from 0 to 100 percent."})
        try:
            valid_days = int(value.get("validDays", 15))
        except (TypeError, ValueError) as exc:
            raise serializers.ValidationError({"validDays": "Enter a valid proposal validity period."}) from exc
        if not 1 <= valid_days <= 365:
            raise serializers.ValidationError({"validDays": "Validity must be from 1 to 365 days."})
        for field, limit in (("timeline", 250), ("goals", 3000), ("extraNote", 3000), ("senderName", 100), ("senderPhone", 30)):
            if not isinstance(value.get(field, ""), str) or len(value.get(field, "")) > limit:
                raise serializers.ValidationError({field: f"Keep this field under {limit} characters."})
        return value


class LeadAgreementSerializer(serializers.Serializer):
    effectiveDate = serializers.DateField()
    customerFatherName = serializers.CharField(max_length=150, allow_blank=True)
    customerAge = serializers.IntegerField(min_value=0, max_value=120, allow_null=True, required=False)
    customerAddress = serializers.CharField(max_length=2000, allow_blank=True)
    scopeText = serializers.CharField(max_length=8000, allow_blank=True)
    lateFeePercent = serializers.DecimalField(max_digits=5, decimal_places=2, min_value=0, max_value=100, allow_null=True, required=False)
    suspensionDays = serializers.IntegerField(min_value=0, max_value=365, allow_null=True, required=False)
    indemnitySurvivalYears = serializers.IntegerField(min_value=0, max_value=100, allow_null=True, required=False)
    discussionDays = serializers.IntegerField(min_value=0, max_value=365, allow_null=True, required=False)
    arbitrationDays = serializers.IntegerField(min_value=0, max_value=365, allow_null=True, required=False)
    arbitrationInstitution = serializers.CharField(max_length=200, allow_blank=True)
    serviceProviderParagraph = serializers.CharField(max_length=2000, allow_blank=True)


class LeadProposalStatusSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=PROPOSAL_STATUSES)
