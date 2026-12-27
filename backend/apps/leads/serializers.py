from rest_framework import serializers
from .models import (
    Business,
    Contact,
    FollowUpReminder,
    Location,
    Opportunity,
    SalesActivity,
    VerificationLog,
)


class BusinessSerializer(serializers.ModelSerializer):
    branch_count = serializers.IntegerField(source="locations.count", read_only=True)

    class Meta:
        model = Business
        fields = ["id", "name", "category", "website", "instagram_handle", "branch_count"]


class ContactSerializer(serializers.ModelSerializer):
    class Meta:
        model = Contact
        fields = [
            "id", "business", "location", "full_name", "role",
            "phone", "email", "linkedin_url", "is_decision_maker",
            "verification_status", "data_source", "created_at",
        ]
        read_only_fields = ["id", "created_at"]


class VerificationLogSerializer(serializers.ModelSerializer):
    verified_by_username = serializers.CharField(source="verified_by.username", read_only=True)

    class Meta:
        model = VerificationLog
        fields = [
            "id", "field_name", "old_value", "new_value",
            "verification_status", "data_source", "verified_by_username", "verified_at",
        ]


class LocationListSerializer(serializers.ModelSerializer):
    business_name = serializers.CharField(source="business.name", read_only=True)
    category = serializers.CharField(source="business.category", read_only=True)
    pipeline_stage = serializers.CharField(source="opportunity.stage", read_only=True, default=None)

    class Meta:
        model = Location
        fields = [
            "id", "business_name", "category", "branch_name", "locality", "city",
            "latitude", "longitude", "phone", "website",
            "lead_score", "max_potential_score", "data_completeness_pct",
            "verification_status", "data_source", "pipeline_stage",
        ]


class LocationDetailSerializer(serializers.ModelSerializer):
    business = BusinessSerializer(read_only=True)
    contacts = ContactSerializer(many=True, read_only=True)
    verification_logs = VerificationLogSerializer(many=True, read_only=True)
    pipeline_stage = serializers.CharField(source="opportunity.stage", read_only=True, default=None)
    opportunity_id = serializers.UUIDField(source="opportunity.id", read_only=True, default=None)

    class Meta:
        model = Location
        fields = [
            "id", "business", "branch_name", "osm_id", "address", "locality", "city",
            "latitude", "longitude", "phone", "email", "website", "opening_hours",
            "custom_attributes", "data_source", "verification_status", "last_verified_at",
            "lead_score", "max_potential_score", "data_completeness_pct", "score_breakdown",
            "pipeline_stage", "opportunity_id", "contacts", "verification_logs",
            "created_at", "updated_at",
        ]


class SalesActivitySerializer(serializers.ModelSerializer):
    username = serializers.CharField(source="user.username", read_only=True)

    class Meta:
        model = SalesActivity
        fields = ["id", "opportunity", "user", "username", "activity_type", "summary", "outcome", "occurred_at"]
        read_only_fields = ["id", "user", "occurred_at"]


class FollowUpReminderSerializer(serializers.ModelSerializer):
    location_name = serializers.CharField(source="opportunity.location.__str__", read_only=True)

    class Meta:
        model = FollowUpReminder
        fields = ["id", "opportunity", "location_name", "assigned_to", "title", "due_at", "is_completed", "created_at"]
        read_only_fields = ["id", "assigned_to", "created_at"]


class OpportunitySerializer(serializers.ModelSerializer):
    location_name = serializers.CharField(source="location.__str__", read_only=True)
    locality = serializers.CharField(source="location.locality", read_only=True)
    category = serializers.CharField(source="location.business.category", read_only=True)
    lead_score = serializers.IntegerField(source="location.lead_score", read_only=True)
    activities = SalesActivitySerializer(many=True, read_only=True)

    class Meta:
        model = Opportunity
        fields = [
            "id", "location", "location_name", "locality", "category", "lead_score",
            "assigned_rep", "stage", "estimated_value_inr", "lost_reason",
            "notes", "expected_close_date", "activities", "created_at", "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at"]

    def validate(self, attrs):
        stage = attrs.get("stage", getattr(self.instance, "stage", None))
        lost_reason = attrs.get("lost_reason", getattr(self.instance, "lost_reason", None))
        if stage == Opportunity.Stage.LOST and not lost_reason:
            raise serializers.ValidationError({"lost_reason": "A lost_reason is required when marking a deal as Lost."})
        return attrs