import hashlib
import re
import time
import httpx
from django.core.cache import cache
from django.db import connection
from django.db.models import Count, Sum
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action, api_view
from rest_framework.response import Response

from .ingestion import (
    BENGALURU_LOCALITIES,
    CATEGORY_TAGS,
    OverpassError,
    ingest_locality,
    ingest_radius,
)
from .models import (
    Contact,
    DataSource,
    FollowUpReminder,
    Location,
    Opportunity,
    SalesActivity,
    VerificationLog,
    VerificationStatus,
)
from .scoring import calculate_lead_score
from .serializers import (
    ContactSerializer,
    FollowUpReminderSerializer,
    LocationDetailSerializer,
    LocationListSerializer,
    OpportunitySerializer,
    SalesActivitySerializer,
)

NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"
# Nominatim viewbox format: left(west), top(north), right(east), bottom(south)
BENGALURU_VIEWBOX = "77.30,13.30,77.90,12.65"
# Update with your app URL or contact email before deploying publicly
NOMINATIM_USER_AGENT = "ProspectMap/1.0 (bengaluru-lead-crm)"


class LocationViewSet(viewsets.ModelViewSet):
    queryset = (
        Location.objects.select_related("business", "opportunity")
        .prefetch_related("contacts", "verification_logs")
        .filter(is_duplicate_of__isnull=True)
    )
    filterset_fields = [
        "locality",
        "city",
        "verification_status",
        "data_source",
        "business__category",
    ]
    search_fields = ["business__name", "locality", "address", "phone"]
    ordering_fields = ["lead_score", "data_completeness_pct", "created_at"]

    def get_serializer_class(self):
        if self.action == "list":
            return LocationListSerializer
        return LocationDetailSerializer

    def get_queryset(self):
        qs = super().get_queryset()
        min_score = self.request.query_params.get("min_score")
        if min_score is not None and min_score.isdigit():
            qs = qs.filter(lead_score__gte=int(min_score))
        return qs

    @action(detail=False, methods=["get"], url_path="nearby")
    def nearby(self, request):
        """
        PostGIS spatial query: finds leads within `radius_km` of (lat, lng),
        optionally filtered by `category`.
        Example: GET /api/v1/locations/nearby/?lat=12.9716&lng=77.6412&radius_km=2&category=gyms
        """
        try:
            lat = float(request.query_params["lat"])
            lng = float(request.query_params["lng"])
            radius_km = float(request.query_params.get("radius_km", 2.0))
        except (KeyError, ValueError):
            return Response(
                {
                    "error": "Provide valid numeric 'lat', 'lng', and optional 'radius_km' query params."
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        if radius_km <= 0:
            return Response(
                {"error": "'radius_km' must be greater than 0."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        category = (request.query_params.get("category") or "").strip().lower()
        radius_meters = radius_km * 1000

        with connection.cursor() as cursor:
            if category:
                cursor.execute(
                    """
                    SELECT l.id,
                           ST_Distance(
                               ST_SetSRID(ST_MakePoint(l.longitude, l.latitude), 4326)::geography,
                               ST_SetSRID(ST_MakePoint(%s::double precision, %s::double precision), 4326)::geography
                           ) AS distance_m
                    FROM leads_location l
                    JOIN leads_business b ON l.business_id = b.id
                    WHERE l.is_duplicate_of_id IS NULL
                      AND b.category = %s
                      AND ST_DWithin(
                          ST_SetSRID(ST_MakePoint(l.longitude, l.latitude), 4326)::geography,
                          ST_SetSRID(ST_MakePoint(%s::double precision, %s::double precision), 4326)::geography,
                          %s::double precision
                      )
                    ORDER BY distance_m ASC
                    LIMIT 200;
                    """,
                    [lng, lat, category, lng, lat, radius_meters],
                )
            else:
                cursor.execute(
                    """
                    SELECT id,
                           ST_Distance(
                               ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)::geography,
                               ST_SetSRID(ST_MakePoint(%s::double precision, %s::double precision), 4326)::geography
                           ) AS distance_m
                    FROM leads_location
                    WHERE is_duplicate_of_id IS NULL
                      AND ST_DWithin(
                          ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)::geography,
                          ST_SetSRID(ST_MakePoint(%s::double precision, %s::double precision), 4326)::geography,
                          %s::double precision
                      )
                    ORDER BY distance_m ASC
                    LIMIT 200;
                    """,
                    [lng, lat, lng, lat, radius_meters],
                )
            rows = cursor.fetchall()

        distance_map = {str(row[0]): round(row[1] / 1000, 2) for row in rows}
        locations = self.get_queryset().filter(id__in=distance_map.keys())
        data = LocationListSerializer(locations, many=True).data
        for item in data:
            item["distance_km"] = distance_map.get(str(item["id"]))
        data.sort(key=lambda x: x["distance_km"] or 0)
        return Response({"count": len(data), "results": data})

    @action(detail=True, methods=["post"], url_path="verify")
    def verify_field(self, request, pk=None):
        """
        Updates a lead field, logs provenance to VerificationLog, and recalculates Lead Score.
        Body: {"field_name": "phone", "value": "+91 9876543210", "data_source": "PHONE_CALL", "verification_status": "VERIFIED"}
        """
        location = self.get_object()
        allowed_fields = {"phone", "email", "website", "address", "opening_hours"}
        field_name = request.data.get("field_name")
        new_value = request.data.get("value")
        data_source = request.data.get("data_source", DataSource.MANUAL)
        ver_status = request.data.get("verification_status", VerificationStatus.VERIFIED)

        if field_name not in allowed_fields:
            return Response(
                {
                    "error": f"field_name must be one of: {', '.join(sorted(allowed_fields))}"
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        old_value = getattr(location, field_name)
        setattr(location, field_name, new_value)
        location.verification_status = ver_status
        location.data_source = data_source
        location.last_verified_at = timezone.now()
        location.save()

        VerificationLog.objects.create(
            location=location,
            field_name=field_name,
            old_value=str(old_value) if old_value else None,
            new_value=str(new_value) if new_value else None,
            verification_status=ver_status,
            data_source=data_source,
            verified_by=request.user,
        )

        calculate_lead_score(location)
        return Response(LocationDetailSerializer(location).data)

    @action(detail=False, methods=["get"], url_path="ingestion-options")
    def ingestion_options(self, request):
        """Returns supported Bengaluru localities, bounding boxes, and categories."""
        locality_bounds = {
            name: {
                "bbox": list(bbox),  # [south, west, north, east]
                "center": [
                    round((bbox[0] + bbox[2]) / 2, 6),
                    round((bbox[1] + bbox[3]) / 2, 6),
                ],
            }
            for name, bbox in BENGALURU_LOCALITIES.items()
        }
        return Response(
            {
                "localities": list(BENGALURU_LOCALITIES.keys()),
                "locality_bounds": locality_bounds,
                "categories": list(CATEGORY_TAGS.keys()),
            }
        )

    @action(detail=False, methods=["get"], url_path="geocode")
    def geocode(self, request):
        """
        Resolves a Bengaluru area, road, or landmark to map coordinates.
        Checks BENGALURU_LOCALITIES first, then falls back to cached OSM Nominatim.
        Example: GET /api/v1/locations/geocode/?q=Electronic+City
        """
        raw_query = (request.query_params.get("q") or "").strip()
        if len(raw_query) < 2:
            return Response(
                {"error": "Provide a query 'q' with at least 2 characters."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        norm_query = " ".join(raw_query.lower().split())
        local_key = re.sub(
            r",?\s*\b(bengaluru|bangalore|karnataka|india)\b", "", norm_query
        ).strip(" ,")

        for name, bbox in BENGALURU_LOCALITIES.items():
            aliases = {name.lower(), *(p.strip() for p in name.lower().split("/"))}
            if local_key in aliases:
                south, west, north, east = bbox
                return Response(
                    {
                        "query": raw_query,
                        "results": [
                            {
                                "name": name,
                                "display_name": f"{name}, Bengaluru, Karnataka, India",
                                "lat": round((south + north) / 2, 6),
                                "lng": round((west + east) / 2, 6),
                                "bbox": [south, west, north, east],
                                "source": "local",
                            }
                        ],
                    }
                )

        cache_key = "geocode:" + hashlib.sha256(norm_query.encode("utf-8")).hexdigest()[:24]
        cached = cache.get(cache_key)
        if cached is not None:
            return Response({"query": raw_query, "results": cached})

        rate_key = "nominatim:last_request_ts"
        now = time.time()
        last_ts = cache.get(rate_key)
        if last_ts is not None and (now - last_ts) < 1.05:
            return Response(
                {"error": "Area lookup rate limit reached. Please wait a second and try again."},
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )
        cache.set(rate_key, now, timeout=10)

        search_text = raw_query
        if "bengaluru" not in norm_query and "bangalore" not in norm_query:
            search_text = f"{raw_query}, Bengaluru, Karnataka, India"

        params = {
            "q": search_text,
            "format": "json",
            "limit": 5,
            "countrycodes": "in",
            "viewbox": BENGALURU_VIEWBOX,
            "bounded": 1,
        }
        headers = {
            "User-Agent": NOMINATIM_USER_AGENT,
            "Accept-Language": "en",
        }

        try:
            with httpx.Client(timeout=10.0, headers=headers) as client:
                resp = client.get(NOMINATIM_URL, params=params)
                resp.raise_for_status()
                items = resp.json()
        except (httpx.HTTPError, ValueError) as exc:
            return Response(
                {"error": f"Geocoding lookup failed: {exc}"},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        results = []
        for item in items:
            raw_bb = item.get("boundingbox") or []
            bbox = (
                [float(raw_bb[0]), float(raw_bb[2]), float(raw_bb[1]), float(raw_bb[3])]
                if len(raw_bb) == 4
                else None
            )
            display_name = item.get("display_name") or raw_query
            results.append(
                {
                    "name": item.get("name") or display_name.split(",")[0].strip(),
                    "display_name": display_name,
                    "lat": float(item["lat"]),
                    "lng": float(item["lon"]),
                    "bbox": bbox,
                    "source": "nominatim",
                }
            )

        cache.set(cache_key, results, timeout=86400)
        return Response({"query": raw_query, "results": results})

    @action(detail=False, methods=["post"], url_path="ingest")
    def ingest(self, request):
        """
        Fetches real businesses for one locality + one category from Overpass API,
        upserts them into Neon PostgreSQL, and calculates lead scores.
        Body: {"category": "gyms", "locality": "Hebbal"}
        """
        category = (request.data.get("category") or "").strip().lower()
        locality = (request.data.get("locality") or "").strip()

        if category not in CATEGORY_TAGS:
            return Response(
                {
                    "error": f"Invalid category '{category}'. Choose from: {', '.join(CATEGORY_TAGS)}"
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        if locality not in BENGALURU_LOCALITIES:
            return Response(
                {
                    "error": f"Invalid locality '{locality}'. Choose from: {', '.join(BENGALURU_LOCALITIES)}"
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            result = ingest_locality(category, locality)
        except OverpassError as exc:
            return Response(
                {"error": f"Overpass API request failed: {exc}"},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        return Response(result, status=status.HTTP_200_OK)

    @action(detail=False, methods=["post"], url_path="ingest-radius")
    def ingest_radius_action(self, request):
        """
        Fetches real businesses inside a circle (lat, lng, radius_km) from Overpass API,
        upserts them into Neon PostgreSQL, and calculates lead scores.
        Body: {"category": "gyms", "lat": 12.8452, "lng": 77.6602, "radius_km": 2, "label": "Electronic City"}
        """
        category = (request.data.get("category") or "").strip().lower()
        label = (request.data.get("label") or "").strip()

        if category not in CATEGORY_TAGS:
            return Response(
                {
                    "error": f"Invalid category '{category}'. Choose from: {', '.join(CATEGORY_TAGS)}"
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            lat = float(request.data["lat"])
            lng = float(request.data["lng"])
            radius_km = float(request.data.get("radius_km", 2.0))
        except (KeyError, TypeError, ValueError):
            return Response(
                {"error": "Provide valid numeric 'lat', 'lng', and optional 'radius_km'."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not (-90 <= lat <= 90 and -180 <= lng <= 180):
            return Response(
                {"error": "Latitude/longitude out of valid range."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not (0.1 <= radius_km <= 10.0):
            return Response(
                {"error": "radius_km must be between 0.1 and 10.0."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            result = ingest_radius(category, lat, lng, radius_km, label=label)
        except ValueError as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        except OverpassError as exc:
            return Response(
                {"error": f"Overpass API request failed: {exc}"},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        return Response(result, status=status.HTTP_200_OK)


class ContactViewSet(viewsets.ModelViewSet):
    queryset = Contact.objects.select_related("business", "location")
    serializer_class = ContactSerializer
    filterset_fields = ["business", "location", "is_decision_maker"]

    def perform_create(self, serializer):
        contact = serializer.save()
        if contact.location:
            calculate_lead_score(contact.location)


class OpportunityViewSet(viewsets.ModelViewSet):
    queryset = Opportunity.objects.select_related(
        "location__business", "assigned_rep"
    ).prefetch_related("activities")
    serializer_class = OpportunitySerializer
    filterset_fields = ["stage", "assigned_rep", "location__locality"]

    def perform_create(self, serializer):
        serializer.save(assigned_rep=self.request.user)


class SalesActivityViewSet(viewsets.ModelViewSet):
    queryset = SalesActivity.objects.select_related("opportunity", "user")
    serializer_class = SalesActivitySerializer
    filterset_fields = ["opportunity", "activity_type"]

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)


class FollowUpReminderViewSet(viewsets.ModelViewSet):
    queryset = FollowUpReminder.objects.select_related(
        "opportunity__location__business"
    )
    serializer_class = FollowUpReminderSerializer
    filterset_fields = ["is_completed", "opportunity"]

    def get_queryset(self):
        return super().get_queryset().filter(assigned_to=self.request.user)

    def perform_create(self, serializer):
        serializer.save(assigned_to=self.request.user)


@api_view(["GET"])
def analytics_overview(request):
    total_leads = Location.objects.filter(is_duplicate_of__isnull=True).count()
    qualified_leads = Location.objects.filter(
        is_duplicate_of__isnull=True, lead_score__gte=50
    ).count()
    pipeline_value = (
        Opportunity.objects.exclude(stage=Opportunity.Stage.LOST).aggregate(
            total=Sum("estimated_value_inr")
        )["total"]
        or 0
    )

    by_stage = list(Opportunity.objects.values("stage").annotate(count=Count("id")))
    by_locality = list(
        Location.objects.filter(is_duplicate_of__isnull=True)
        .values("locality")
        .annotate(count=Count("id"))
        .order_by("-count")
    )
    by_category = list(
        Location.objects.filter(is_duplicate_of__isnull=True)
        .values("business__category")
        .annotate(count=Count("id"))
        .order_by("-count")
    )

    return Response(
        {
            "kpis": {
                "total_leads": total_leads,
                "qualified_leads": qualified_leads,
                "active_opportunities": Opportunity.objects.exclude(
                    stage__in=[Opportunity.Stage.WON, Opportunity.Stage.LOST]
                ).count(),
                "pipeline_value_inr": float(pipeline_value),
            },
            "by_stage": by_stage,
            "by_locality": by_locality,
            "by_category": by_category,
        }
    )