import json
import sys
import httpx

OVERPASS_URL = "https://overpass-api.de/api/interpreter"

# Bounding boxes: (south_lat, west_lng, north_lat, east_lng)
BENGALURU_LOCALITIES = {
    "Indiranagar": (12.9600, 77.6250, 12.9850, 77.6550),
    "Koramangala": (12.9200, 77.6050, 12.9480, 77.6400),
}

# Map friendly categories to OpenStreetMap tags
CATEGORY_TAGS = {
    "gyms": [('"leisure"="fitness_centre"'), ('"sport"="fitness"')],
    "clinics": [('"amenity"="clinic"'), ('"amenity"="doctors"')],
    "dentists": [('"amenity"="dentist"')],
    "cafes": [('"amenity"="cafe"')],
    "salons": [('"shop"="beauty"'), ('"shop"="hairdresser"')],
}


def build_query(bbox: tuple[float, float, float, float], category: str) -> str:
    south, west, north, east = bbox
    tags = CATEGORY_TAGS[category]
    lines = []
    for tag in tags:
        lines.append(f"      node[{tag}]({south},{west},{north},{east});")
        lines.append(f"      way[{tag}]({south},{west},{north},{east});")
    query_body = "\n".join(lines)
    return f"""
    [out:json][timeout:25];
    (
{query_body}
    );
    out center tags;
    """


def parse_element(element: dict, locality: str, category: str) -> dict | None:
    tags = element.get("tags", {})
    name = tags.get("name")
    if not name:
        return None

    lat = element.get("lat") or element.get("center", {}).get("lat")
    lng = element.get("lon") or element.get("center", {}).get("lon")
    if lat is None or lng is None:
        return None

    return {
        "osm_id": f"{element['type']}/{element['id']}",
        "name": name.strip(),
        "category": category,
        "locality": locality,
        "lat": lat,
        "lng": lng,
        "phone": tags.get("phone") or tags.get("contact:phone"),
        "website": tags.get("website") or tags.get("contact:website"),
        "instagram": tags.get("contact:instagram"),
        "address": tags.get("addr:full") or tags.get("addr:street"),
        "opening_hours": tags.get("opening_hours"),
    }


def fetch_leads(category: str) -> list[dict]:
    results = []
    seen_ids = set()

    headers = {
        "User-Agent": "ProspectMap/1.0 (local-dev)",
        "Accept": "application/json",
    }

    with httpx.Client(timeout=30.0, headers=headers) as client:
        for locality, bbox in BENGALURU_LOCALITIES.items():
            print(f"Fetching {category} in {locality}...")
            response = client.post(OVERPASS_URL, data={"data": build_query(bbox, category)})
            response.raise_for_status()
            elements = response.json().get("elements", [])

            for el in elements:
                parsed = parse_element(el, locality, category)
                if parsed and parsed["osm_id"] not in seen_ids:
                    seen_ids.add(parsed["osm_id"])
                    results.append(parsed)

    return results


if __name__ == "__main__":
    category = sys.argv[1].lower() if len(sys.argv) > 1 else "gyms"
    if category not in CATEGORY_TAGS:
        print(f"Unsupported category '{category}'. Choose from: {', '.join(CATEGORY_TAGS)}")
        sys.exit(1)

    leads = fetch_leads(category)
    print(f"\nDiscovered {len(leads)} real {category} leads.")
    for lead in leads[:5]:
        print(f" - {lead['name']} ({lead['locality']}) | Phone: {lead['phone']} | Web: {lead['website']}")

    output_file = f"scripts/sample_{category}_bengaluru.json"
    with open(output_file, "w", encoding="utf-8") as f:
        json.dump(leads, f, indent=2, ensure_ascii=False)
    print(f"\nSaved to backend/{output_file}")