import re
import httpx
from .models import Business, DataSource, Location, VerificationStatus
from .scoring import calculate_lead_score

OVERPASS_ENDPOINTS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
]

# (south, west, north, east)
BENGALURU_LOCALITIES = {
    "Indiranagar": (12.9600, 77.6250, 12.9850, 77.6550),
    "Koramangala": (12.9200, 77.6050, 12.9480, 77.6400),
    "HSR Layout": (12.9000, 77.6250, 12.9250, 77.6600),
    "Whitefield": (12.9550, 77.7200, 12.9950, 77.7650),
    "Jayanagar": (12.9150, 77.5750, 12.9450, 77.6000),
    "Hebbal": (13.0200, 77.5800, 13.0550, 77.6150),
    "Malleshwaram": (12.9880, 77.5580, 13.0150, 77.5840),
    "BTM Layout": (12.9030, 77.5960, 12.9260, 77.6240),
    "JP Nagar": (12.8850, 77.5700, 12.9150, 77.6020),
    "MG Road / CBD": (12.9630, 77.5900, 12.9860, 77.6200),
    "Marathahalli": (12.9450, 77.6800, 12.9730, 77.7160),
    "Bellandur": (12.9120, 77.6580, 12.9420, 77.6950),
    "Rajajinagar": (12.9800, 77.5400, 13.0100, 77.5650),
    "Yelahanka": (13.0800, 77.5750, 13.1200, 77.6200),
}

CATEGORY_TAGS = {
    "gyms": ['"leisure"="fitness_centre"', '"sport"="fitness"'],
    "clinics": ['"amenity"="clinic"', '"amenity"="doctors"'],
    "dentists": ['"amenity"="dentist"'],
    "cafes": ['"amenity"="cafe"'],
    "salons": ['"shop"="beauty"', '"shop"="hairdresser"'],
    "pharmacies": ['"amenity"="pharmacy"'],
    "restaurants": ['"amenity"="restaurant"'],
}


class OverpassError(Exception):
    """Raised when Overpass fails, times out, or returns an incomplete remark."""


def build_query(bbox: tuple[float, float, float, float], category: str) -> str:
    south, west, north, east = bbox
    lines = []
    for tag in CATEGORY_TAGS[category]:
        lines.append(f"      node[{tag}]({south},{west},{north},{east});")
        lines.append(f"      way[{tag}]({south},{west},{north},{east});")
    query_body = "\n".join(lines)
    return f"[out:json][timeout:25];\n(\n{query_body}\n);\nout center tags;"


def build_radius_query(lat: float, lng: float, radius_km: float, category: str) -> str:
    radius_meters = max(100, min(int(round(radius_km * 1000)), 10000))
    lines = []
    for tag in CATEGORY_TAGS[category]:
        lines.append(f"      node[{tag}](around:{radius_meters},{lat:.6f},{lng:.6f});")
        lines.append(f"      way[{tag}](around:{radius_meters},{lat:.6f},{lng:.6f});")
    query_body = "\n".join(lines)
    return f"[out:json][timeout:30];\n(\n{query_body}\n);\nout center tags;"


def build_address(tags: dict) -> str | None:
    if tags.get("addr:full"):
        return tags["addr:full"]
    parts = [
        tags.get("addr:housenumber"),
        tags.get("addr:street"),
        tags.get("addr:suburb"),
    ]
    joined = ", ".join(p.strip() for p in parts if p and p.strip())
    return joined or None


def find_locality_for_point(lat: float, lng: float) -> str | None:
    for name, (south, west, north, east) in BENGALURU_LOCALITIES.items():
        if south <= lat <= north and west <= lng <= east:
            return name
    return None


def run_overpass_query(query: str) -> list[dict]:
    headers = {
        "User-Agent": "ProspectMap/1.0 (bengaluru-lead-crm)",
        "Accept": "application/json",
    }
    last_exc = None

    with httpx.Client(timeout=35.0, headers=headers) as client:
        for url in OVERPASS_ENDPOINTS:
            try:
                response = client.post(url, data={"data": query})
                response.raise_for_status()
                payload = response.json()
                remark = str(payload.get("remark") or "")
                if remark and any(
                    term in remark.lower()
                    for term in ("error", "timed out", "out of memory")
                ):
                    raise OverpassError(f"Overpass returned an error remark: {remark}")
                return payload.get("elements", [])
            except (httpx.HTTPError, ValueError, OverpassError) as exc:
                last_exc = exc

    raise OverpassError(str(last_exc) or "Overpass API request failed.")


def fetch_overpass_elements(bbox: tuple[float, float, float, float], category: str) -> list[dict]:
    return run_overpass_query(build_query(bbox, category))


def _upsert_overpass_elements(
    elements: list[dict],
    category: str,
    default_locality: str,
    preserve_existing_locality: bool = False,
    match_known_locality: bool = False,
) -> tuple[int, int, int]:
    created_count = 0
    updated_count = 0
    skipped_count = 0

    for el in elements:
        tags = el.get("tags", {})
        name = (tags.get("name") or "").strip()
        lat = el.get("lat") or el.get("center", {}).get("lat")
        lng = el.get("lon") or el.get("center", {}).get("lon")
        normalized = re.sub(r"[^a-z0-9]+", " ", name.lower()).strip()

        if not name or not normalized or lat is None or lng is None:
            skipped_count += 1
            continue

        osm_id = f"{el['type']}/{el['id']}"
        business, _ = Business.objects.get_or_create(
            normalized_name=normalized,
            category=category,
            defaults={
                "name": name,
                "website": tags.get("website") or tags.get("contact:website"),
                "instagram_handle": tags.get("contact:instagram"),
            },
        )

        existing = Location.objects.filter(osm_id=osm_id).first()

        if existing and preserve_existing_locality:
            locality_value = existing.locality
        elif match_known_locality:
            locality_value = find_locality_for_point(lat, lng) or default_locality
        else:
            locality_value = default_locality

        defaults = {
            "business": business,
            "locality": locality_value,
            "city": "Bengaluru",
            "latitude": lat,
            "longitude": lng,
            "phone": tags.get("phone") or tags.get("contact:phone"),
            "website": tags.get("website") or tags.get("contact:website"),
            "address": build_address(tags),
            "opening_hours": tags.get("opening_hours"),
            "data_source": DataSource.OVERPASS_API,
            "verification_status": VerificationStatus.ESTIMATED,
        }

        if existing and existing.verification_status == VerificationStatus.VERIFIED:
            defaults["phone"] = existing.phone or defaults["phone"]
            defaults["website"] = existing.website or defaults["website"]
            defaults["address"] = existing.address or defaults["address"]
            defaults["opening_hours"] = existing.opening_hours or defaults["opening_hours"]
            defaults["verification_status"] = VerificationStatus.VERIFIED
            defaults["data_source"] = existing.data_source

        location, created = Location.objects.update_or_create(
            osm_id=osm_id,
            defaults=defaults,
        )
        calculate_lead_score(location)

        if created:
            created_count += 1
        else:
            updated_count += 1

    return created_count, updated_count, skipped_count


def ingest_locality(category: str, locality: str) -> dict:
    category = category.lower().strip()
    if category not in CATEGORY_TAGS:
        raise ValueError(f"Invalid category '{category}'.")
    if locality not in BENGALURU_LOCALITIES:
        raise ValueError(f"Invalid locality '{locality}'.")

    elements = run_overpass_query(build_query(BENGALURU_LOCALITIES[locality], category))
    created_count, updated_count, skipped_count = _upsert_overpass_elements(
        elements,
        category=category,
        default_locality=locality,
        preserve_existing_locality=False,
        match_known_locality=False,
    )

    return {
        "locality": locality,
        "category": category,
        "created": created_count,
        "updated": updated_count,
        "skipped": skipped_count,
        "total_seen": len(elements),
    }


def ingest_radius(
    category: str,
    lat: float,
    lng: float,
    radius_km: float,
    label: str = "",
) -> dict:
    category = category.lower().strip()
    if category not in CATEGORY_TAGS:
        raise ValueError(f"Invalid category '{category}'.")
    if not (-90 <= lat <= 90 and -180 <= lng <= 180):
        raise ValueError("Latitude/longitude out of valid range.")
    if not (0.1 <= radius_km <= 10.0):
        raise ValueError("radius_km must be between 0.1 and 10.0.")

    fallback_label = (label or "").strip()[:120] or f"Area ({lat:.2f}, {lng:.2f})"
    elements = run_overpass_query(build_radius_query(lat, lng, radius_km, category))
    created_count, updated_count, skipped_count = _upsert_overpass_elements(
        elements,
        category=category,
        default_locality=fallback_label,
        preserve_existing_locality=True,
        match_known_locality=True,
    )

    return {
        "lat": lat,
        "lng": lng,
        "radius_km": radius_km,
        "label": fallback_label,
        "category": category,
        "created": created_count,
        "updated": updated_count,
        "skipped": skipped_count,
        "total_seen": len(elements),
    }