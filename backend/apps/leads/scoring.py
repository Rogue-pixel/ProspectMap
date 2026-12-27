from .models import Location


DEFAULT_WEIGHTS = {
    "has_phone": 20,
    "has_website": 20,
    "has_address": 15,
    "has_opening_hours": 10,
    "multi_branch": 15,
    "has_decision_maker": 20,
}


def calculate_lead_score(location: Location, weights: dict | None = None) -> dict:
    """
    Calculates a transparent, explainable lead score for a Location.
    Missing/unknown fields earn 0 points now but add to max_potential_score.
    """
    w = weights or DEFAULT_WEIGHTS
    breakdown = {}
    earned = 0
    unknown_potential = 0
    known_criteria = 0
    total_criteria = len(w)

    # 1. Phone availability
    if location.phone:
        earned += w["has_phone"]
        known_criteria += 1
        breakdown["has_phone"] = {"status": "EARNED", "points": w["has_phone"], "reason": "Phone number available"}
    else:
        unknown_potential += w["has_phone"]
        breakdown["has_phone"] = {"status": "UNKNOWN", "points": 0, "max": w["has_phone"], "reason": "Phone not yet collected"}

    # 2. Website availability (location or parent business)
    if location.website or location.business.website:
        earned += w["has_website"]
        known_criteria += 1
        breakdown["has_website"] = {"status": "EARNED", "points": w["has_website"], "reason": "Website available"}
    else:
        unknown_potential += w["has_website"]
        breakdown["has_website"] = {"status": "UNKNOWN", "points": 0, "max": w["has_website"], "reason": "Website not yet collected"}

    # 3. Street address
    if location.address:
        earned += w["has_address"]
        known_criteria += 1
        breakdown["has_address"] = {"status": "EARNED", "points": w["has_address"], "reason": "Street address present"}
    else:
        unknown_potential += w["has_address"]
        breakdown["has_address"] = {"status": "UNKNOWN", "points": 0, "max": w["has_address"], "reason": "Address missing"}

    # 4. Opening hours (signals active, maintained listing)
    if location.opening_hours:
        earned += w["has_opening_hours"]
        known_criteria += 1
        breakdown["has_opening_hours"] = {"status": "EARNED", "points": w["has_opening_hours"], "reason": "Operating hours listed"}
    else:
        unknown_potential += w["has_opening_hours"]
        breakdown["has_opening_hours"] = {"status": "UNKNOWN", "points": 0, "max": w["has_opening_hours"], "reason": "Hours not listed"}

    # 5. Multi-branch brand (stronger B2B deal potential)
    branch_count = location.business.locations.count()
    known_criteria += 1
    if branch_count >= 2:
        earned += w["multi_branch"]
        breakdown["multi_branch"] = {"status": "EARNED", "points": w["multi_branch"], "reason": f"Multi-branch brand ({branch_count} locations)"}
    else:
        breakdown["multi_branch"] = {"status": "MISSED", "points": 0, "max": w["multi_branch"], "reason": "Single location discovered so far"}

    # 6. Decision-maker contact identified
    has_dm = location.contacts.filter(is_decision_maker=True).exists() or location.business.contacts.filter(is_decision_maker=True).exists()
    if has_dm:
        earned += w["has_decision_maker"]
        known_criteria += 1
        breakdown["has_decision_maker"] = {"status": "EARNED", "points": w["has_decision_maker"], "reason": "Decision-maker contact identified"}
    else:
        unknown_potential += w["has_decision_maker"]
        breakdown["has_decision_maker"] = {"status": "UNKNOWN", "points": 0, "max": w["has_decision_maker"], "reason": "No decision-maker logged yet"}

    completeness = round((known_criteria / total_criteria) * 100) if total_criteria else 0
    max_potential = min(100, earned + unknown_potential)

    location.lead_score = earned
    location.max_potential_score = max_potential
    location.data_completeness_pct = completeness
    location.score_breakdown = breakdown
    location.save(update_fields=["lead_score", "max_potential_score", "data_completeness_pct", "score_breakdown"])

    return {
        "lead_score": earned,
        "max_potential_score": max_potential,
        "data_completeness_pct": completeness,
        "score_breakdown": breakdown,
    }