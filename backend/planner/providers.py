from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
from itertools import accumulate
from math import cos, radians

import polyline
import requests
from django.core.cache import cache
from rest_framework.exceptions import APIException, ValidationError

GEOCODE_URL = "https://nominatim.openstreetmap.org/search"
ROUTE_URL = "https://router.project-osrm.org/route/v1/driving/"
WEATHER_URL = "https://api.open-meteo.com/v1/forecast"
USER_AGENT = "python-app/1.0"

METERS_PER_MILE = 1609.344
ROUTE_COUNT = 3
MAX_OVERLAP = 0.85
VIA_OFFSETS = (0.1, -0.1, 0.2, -0.2)
WEATHER_BATCH = 100
WEATHER_TTL = 30 * 60


class ProviderError(APIException):
    status_code = 502


def get_json(name, url, params):
    try:
        response = requests.get(url, params, headers={"User-Agent": USER_AGENT}, timeout=30)
        if response.status_code == 400:
            raise ValidationError(f"The {name} service found no result for this trip.")
        if response.status_code == 429:
            raise ProviderError(f"The {name} service's free limit is used up. Please try again later.")
        response.raise_for_status()
        return response.json()
    except requests.RequestException as error:
        raise ProviderError(f"The {name} service is unavailable. Please try again shortly.") from error


@lru_cache(maxsize=512)
def geocode(place):
    params = {"q": place, "format": "json", "limit": 1, "countrycodes": "us,ca,mx"}
    results = get_json("geocoding", GEOCODE_URL, params)
    if not results:
        raise ValidationError(f'Could not find "{place}".')
    return {
        "name": results[0]["display_name"],
        "lat": float(results[0]["lat"]),
        "lon": float(results[0]["lon"]),
    }


def request_routes(points, alternatives="false"):
    coords = ";".join(f"{lon},{lat}" for lat, lon in points)
    params = {
        "alternatives": alternatives,
        "overview": "full",
        "annotations": "distance,duration",
        "steps": "true",
        "continue_straight": "true",
    }
    return [parse_route(route) for route in get_json("routing", ROUTE_URL + coords, params)["routes"]]


def request_detour(path):
    """An unreachable side point, such as one on an island, just yields no route."""
    try:
        return request_routes(path)
    except APIException:
        return []


def parse_route(route):
    def cumulative(field):
        return list(accumulate((v for leg in route["legs"] for v in leg["annotation"][field]), initial=0))

    roads = dict.fromkeys(road for leg in route["legs"] for road in leg["summary"].split(", ") if road)
    return {
        "via": ", ".join(roads),
        "points": polyline.decode(route["geometry"]),
        "miles": [meters / METERS_PER_MILE for meters in cumulative("distance")],
        "seconds": cumulative("duration"),
    }


def is_distinct(route, others):
    points = set(route["points"])
    return all(len(points.intersection(o["points"])) < MAX_OVERLAP * len(points) for o in others)


@lru_cache(maxsize=4)
def fetch_routes(start, end):
    """Three routes: OSRM's own alternatives, topped up with detours through side points."""
    # Offset the midpoint perpendicular to the trip by a share of its length
    mid_lat, mid_lon = (start[0] + end[0]) / 2, (start[1] + end[1]) / 2
    lon_scale = cos(radians(mid_lat))
    d_lat, d_lon = end[0] - start[0], (end[1] - start[1]) * lon_scale
    paths = [
        [start, (mid_lat + offset * d_lon, mid_lon - offset * d_lat / lon_scale), end]
        for offset in VIA_OFFSETS
    ]
    with ThreadPoolExecutor() as pool:
        direct = pool.submit(request_routes, [start, end], alternatives=ROUTE_COUNT)
        detours = [route for found in pool.map(request_detour, paths) for route in found]
        routes = direct.result()[:ROUTE_COUNT]

    detours.sort(key=lambda route: route["seconds"][-1])
    skipped = []
    for route in detours:
        (routes if len(routes) < ROUTE_COUNT and is_distinct(route, routes) else skipped).append(route)
    return (routes + skipped)[:ROUTE_COUNT]


def request_weather(cells, start_date, end_date):
    params = {
        "latitude": ",".join(str(lat) for lat, _ in cells),
        "longitude": ",".join(str(lon) for _, lon in cells),
        "hourly": "wind_speed_10m,rain,showers,snowfall",
        "wind_speed_unit": "mph",
        "precipitation_unit": "inch",
        "start_date": start_date,
        "end_date": end_date,
    }
    data = get_json("weather", WEATHER_URL, params)
    return dict(zip(cells, (place["hourly"] for place in (data if isinstance(data, list) else [data]))))


def fetch_weather(cells, start_date, end_date):
    """Hourly UTC forecast for each (lat, lon) cell, cached per cell."""
    keys = {cell: f"wx:{cell[0]}:{cell[1]}:{start_date}:{end_date}" for cell in cells}
    cached = cache.get_many(keys.values())
    weather = {cell: cached[key] for cell, key in keys.items() if key in cached}
    missing = [cell for cell in cells if cell not in weather]
    batches = [missing[i : i + WEATHER_BATCH] for i in range(0, len(missing), WEATHER_BATCH)]
    with ThreadPoolExecutor(max_workers=4) as pool:
        for batch in pool.map(lambda b: request_weather(b, start_date, end_date), batches):
            cache.set_many({keys[cell]: hourly for cell, hourly in batch.items()}, WEATHER_TTL)
            weather.update(batch)
    return weather
