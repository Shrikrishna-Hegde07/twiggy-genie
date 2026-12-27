"""Haversine distance, deterministic city-centroid fallback, ETA, and fee calculation."""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any

from app.config import CITY_CENTROID_COORDS, get_settings
from app.models import Address, Restaurant, User
from app.schemas import ETABreakdownOut

EARTH_RADIUS_KM = 6371.0


@dataclass(frozen=True)
class ResolvedDestination:
    lat: float
    lng: float
    coordinate_source: str  # "user_address" | "city_centroid_fallback"
    address_verified: bool
    address_id: str | None
    snapshot: dict[str, Any]


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Calculate great-circle distance between two coordinates in kilometers."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lng2 - lng1)
    a = (
        math.sin(d_phi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))
    return EARTH_RADIUS_KM * c


def resolve_user_destination(
    user: User,
    default_address: Address | None,
    fallback_city: str | None = None,
) -> ResolvedDestination:
    """Resolve delivery coordinates with honest fallback when no coords exist."""
    if default_address is not None and default_address.lat is not None and default_address.lng is not None:
        return ResolvedDestination(
            lat=float(default_address.lat),
            lng=float(default_address.lng),
            coordinate_source="user_address",
            address_verified=bool(default_address.is_verified),
            address_id=default_address.id,
            snapshot={
                "address_id": default_address.id,
                "label": default_address.label,
                "line1": default_address.line1,
                "area": default_address.area,
                "city": default_address.city,
                "pincode": default_address.pincode,
                "lat": float(default_address.lat),
                "lng": float(default_address.lng),
                "coordinate_source": "user_address",
                "address_verified": bool(default_address.is_verified),
            },
        )

    city = fallback_city or (default_address.city if default_address else user.city) or "Bengaluru"
    lat, lng = CITY_CENTROID_COORDS.get(city, CITY_CENTROID_COORDS["Bengaluru"])
    line1 = (
        default_address.line1
        if default_address is not None
        else f"{city} city-center fallback (no delivery address on file)"
    )
    return ResolvedDestination(
        lat=lat,
        lng=lng,
        coordinate_source="city_centroid_fallback",
        address_verified=False,
        address_id=default_address.id if default_address else None,
        snapshot={
            "address_id": default_address.id if default_address else None,
            "label": default_address.label if default_address else "City Fallback",
            "line1": line1,
            "area": default_address.area if default_address else None,
            "city": city,
            "pincode": default_address.pincode if default_address else None,
            "lat": lat,
            "lng": lng,
            "coordinate_source": "city_centroid_fallback",
            "address_verified": False,
        },
    )


def calculate_eta(
    restaurant: Restaurant,
    destination: ResolvedDestination,
    prep_minutes: int,
) -> ETABreakdownOut:
    """ETA = dish preparation time + distance-based travel time + delivery overhead."""
    settings = get_settings()
    distance_km = round(haversine_km(restaurant.lat, restaurant.lng, destination.lat, destination.lng), 2)
    speed = max(1.0, float(settings.average_delivery_speed_kmh))
    ride_minutes = math.ceil((distance_km / speed) * 60.0) if distance_km > 0 else 0
    overhead = int(settings.delivery_overhead_minutes)
    travel_minutes = ride_minutes + overhead
    total_eta = int(prep_minutes) + travel_minutes
    return ETABreakdownOut(
        distance_km=distance_km,
        prep_minutes=int(prep_minutes),
        travel_minutes=travel_minutes,
        overhead_minutes=overhead,
        total_eta_minutes=total_eta,
        coordinate_source=destination.coordinate_source,  # type: ignore[arg-type]
        address_verified=destination.address_verified,
        speed_kmh_assumption=speed,
    )


def calculate_delivery_fee(distance_km: float) -> int:
    """Documented delivery fee formula capped at MAX_DELIVERY_FEE_INR."""
    settings = get_settings()
    extra_km = max(0, math.ceil(distance_km) - int(settings.free_delivery_km))
    raw_fee = int(settings.base_delivery_fee_inr) + extra_km * int(settings.extra_km_fee_inr)
    return min(int(settings.max_delivery_fee_inr), raw_fee)


def calculate_platform_fee() -> int:
    return int(get_settings().platform_fee_inr)
