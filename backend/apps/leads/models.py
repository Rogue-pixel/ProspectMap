import re
import uuid
from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models


class VerificationStatus(models.TextChoices):
    VERIFIED = "VERIFIED", "Verified"
    ESTIMATED = "ESTIMATED", "Estimated"
    UNAVAILABLE = "UNAVAILABLE", "Unavailable"


class DataSource(models.TextChoices):
    OVERPASS_API = "OVERPASS_API", "OpenStreetMap Overpass API"
    PUBLIC_WEBSITE = "PUBLIC_WEBSITE", "Public Website"
    CSV_IMPORT = "CSV_IMPORT", "CSV/Excel Import"
    PHONE_CALL = "PHONE_CALL", "Direct Phone Verification"
    FIELD_VISIT = "FIELD_VISIT", "Field Visit"
    MANUAL = "MANUAL", "Manual Entry"


class Business(models.Model):
    """Parent brand/company (e.g., Gold's Gym, Cult, or a single-location clinic)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=255)
    normalized_name = models.CharField(max_length=255, db_index=True, editable=False)
    category = models.CharField(max_length=100, db_index=True)  # e.g., gyms, clinics, cafes
    website = models.URLField(blank=True, null=True)
    instagram_handle = models.CharField(max_length=100, blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name_plural = "Businesses"
        ordering = ["name"]

    def save(self, *args, **kwargs):
        self.normalized_name = re.sub(r"[^a-z0-9]+", " ", self.name.lower()).strip()
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.name} ({self.category})"


class Location(models.Model):
    """Physical branch/outlet of a Business, with geospatial & lead-scoring data."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    business = models.ForeignKey(Business, on_delete=models.CASCADE, related_name="locations")
    branch_name = models.CharField(max_length=255, blank=True)
    osm_id = models.CharField(max_length=64, unique=True, blank=True, null=True)

    # Geography
    address = models.TextField(blank=True, null=True)
    locality = models.CharField(max_length=120, db_index=True)
    city = models.CharField(max_length=120, default="Bengaluru", db_index=True)
    latitude = models.FloatField(db_index=True)
    longitude = models.FloatField(db_index=True)

    # Contact & Web
    phone = models.CharField(max_length=50, blank=True, null=True)
    email = models.EmailField(blank=True, null=True)
    website = models.URLField(blank=True, null=True)
    opening_hours = models.CharField(max_length=255, blank=True, null=True)

    # Flexible vertical-specific attributes (e.g., annual_price_inr, has_bca, est_members)
    custom_attributes = models.JSONField(default=dict, blank=True)

    # Provenance
    data_source = models.CharField(
        max_length=30, choices=DataSource.choices, default=DataSource.MANUAL
    )
    verification_status = models.CharField(
        max_length=20, choices=VerificationStatus.choices, default=VerificationStatus.ESTIMATED
    )
    last_verified_at = models.DateTimeField(blank=True, null=True)

    # Deduplication
    is_duplicate_of = models.ForeignKey(
        "self", on_delete=models.SET_NULL, blank=True, null=True, related_name="duplicates"
    )

    # Lead Qualification Score
    lead_score = models.IntegerField(
        default=0, validators=[MinValueValidator(0), MaxValueValidator(100)], db_index=True
    )
    max_potential_score = models.IntegerField(
        default=100, validators=[MinValueValidator(0), MaxValueValidator(100)]
    )
    data_completeness_pct = models.IntegerField(
        default=0, validators=[MinValueValidator(0), MaxValueValidator(100)]
    )
    score_breakdown = models.JSONField(default=dict, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-lead_score", "business__name"]
        indexes = [
            models.Index(fields=["city", "locality"]),
            models.Index(fields=["lead_score", "locality"]),
        ]

    def __str__(self):
        label = self.branch_name or self.locality
        return f"{self.business.name} - {label}"


class Contact(models.Model):
    """Decision-maker or point of contact at a business/location."""

    class Role(models.TextChoices):
        OWNER = "OWNER", "Owner / Founder"
        MANAGER = "MANAGER", "Center / Operations Manager"
        SALES = "SALES", "Front Desk / Sales"
        OTHER = "OTHER", "Other"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    business = models.ForeignKey(Business, on_delete=models.CASCADE, related_name="contacts")
    location = models.ForeignKey(
        Location, on_delete=models.SET_NULL, blank=True, null=True, related_name="contacts"
    )
    full_name = models.CharField(max_length=255)
    role = models.CharField(max_length=20, choices=Role.choices, default=Role.MANAGER)
    phone = models.CharField(max_length=50, blank=True, null=True)
    email = models.EmailField(blank=True, null=True)
    linkedin_url = models.URLField(blank=True, null=True)
    is_decision_maker = models.BooleanField(default=False)
    verification_status = models.CharField(
        max_length=20, choices=VerificationStatus.choices, default=VerificationStatus.ESTIMATED
    )
    data_source = models.CharField(
        max_length=30, choices=DataSource.choices, default=DataSource.MANUAL
    )
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.full_name} ({self.get_role_display()})"


class VerificationLog(models.Model):
    """Append-only audit trail for verified/updated lead fields."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    location = models.ForeignKey(Location, on_delete=models.CASCADE, related_name="verification_logs")
    field_name = models.CharField(max_length=100)
    old_value = models.TextField(blank=True, null=True)
    new_value = models.TextField(blank=True, null=True)
    verification_status = models.CharField(max_length=20, choices=VerificationStatus.choices)
    data_source = models.CharField(max_length=30, choices=DataSource.choices)
    verified_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, blank=True, null=True
    )
    verified_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-verified_at"]


class Opportunity(models.Model):
    """9-stage B2B sales pipeline record linked to a Location."""

    class Stage(models.TextChoices):
        NEW_LEAD = "NEW_LEAD", "New Lead"
        QUALIFIED = "QUALIFIED", "Qualified"
        CONTACTED = "CONTACTED", "Contacted"
        MEETING_SCHEDULED = "MEETING_SCHEDULED", "Meeting Scheduled"
        DEMO_COMPLETED = "DEMO_COMPLETED", "Product Demonstration"
        QUOTATION_SENT = "QUOTATION_SENT", "Quotation Sent"
        NEGOTIATION = "NEGOTIATION", "Negotiation"
        WON = "WON", "Won"
        LOST = "LOST", "Lost"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    location = models.OneToOneField(Location, on_delete=models.CASCADE, related_name="opportunity")
    assigned_rep = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, blank=True, null=True, related_name="opportunities"
    )
    stage = models.CharField(max_length=30, choices=Stage.choices, default=Stage.NEW_LEAD, db_index=True)
    estimated_value_inr = models.DecimalField(max_digits=12, decimal_places=2, blank=True, null=True)
    lost_reason = models.CharField(max_length=255, blank=True, null=True)
    notes = models.TextField(blank=True, null=True)
    expected_close_date = models.DateField(blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name_plural = "Opportunities"
        ordering = ["-updated_at"]

    def __str__(self):
        return f"{self.location} [{self.get_stage_display()}]"


class SalesActivity(models.Model):
    """Chronological call, meeting, demo, and note timeline."""

    class ActivityType(models.TextChoices):
        CALL = "CALL", "Call"
        MEETING = "MEETING", "Meeting"
        DEMO = "DEMO", "Demo"
        EMAIL = "EMAIL", "Email"
        WHATSAPP = "WHATSAPP", "WhatsApp"
        NOTE = "NOTE", "Note"
        STAGE_CHANGE = "STAGE_CHANGE", "Stage Change"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    opportunity = models.ForeignKey(Opportunity, on_delete=models.CASCADE, related_name="activities")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, blank=True, null=True)
    activity_type = models.CharField(max_length=20, choices=ActivityType.choices)
    summary = models.TextField()
    outcome = models.CharField(max_length=255, blank=True, null=True)
    occurred_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name_plural = "Sales Activities"
        ordering = ["-occurred_at"]


class FollowUpReminder(models.Model):
    """Scheduled follow-up tasks for sales reps."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    opportunity = models.ForeignKey(Opportunity, on_delete=models.CASCADE, related_name="reminders")
    assigned_to = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="reminders"
    )
    title = models.CharField(max_length=255)
    due_at = models.DateTimeField(db_index=True)
    is_completed = models.BooleanField(default=False, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["is_completed", "due_at"]