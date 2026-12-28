from bisect import bisect_right
from datetime import datetime, time, timedelta, timezone
from math import ceil, cos, radians

from rest_framework.exceptions import ValidationError

from .providers import ProviderError, fetch_routes, fetch_weather, geocode
from .risk import rank_key, weather_risk

FORECAST_HOURS = 48
FORECAST_DAYS = 15
# Together these stay under the free weather API limit of 600 locations a minute
MAX_HEATMAP_CELLS = 150
MAX_CHECKPOINT_PLACES = 440
HEATMAP_SAMPLE_MILES = 25
MAX_PATH_POINTS = 5000


def sample_checkpoints(route, interval):
    """Position and travel seconds every `interval` miles, plus the destination."""
    miles, seconds, points = route["miles"], route["seconds"], route["points"]
    total = miles[-1]
    targets = [m * interval for m in range(int(total // interval) + 1)]
    if targets[-1] < total:
        targets.append(total)

    checkpoints = []
    for target in targets:
        i = min(bisect_right(miles, target), len(miles) - 1)
        span = miles[i] - miles[i - 1]
        share = (target - miles[i - 1]) / span if span else 0
        lat, lon, elapsed = (
            a + (b - a) * share
            for a, b in zip((*points[i - 1], seconds[i - 1]), (*points[i], seconds[i]))
        )
        checkpoints.append({"lat": lat, "lon": lon, "mile": target, "elapsed": elapsed})
    return checkpoints


def corridor_cells(positions):
    """Grid covering the routes and one cell either side, coarsened to stay under the cap."""
    # Shrinking latitude steps keeps cells square on the web map
    lat_scale = cos(radians(sum(lat for lat, _ in positions) / len(positions)))
    step = 0.25
    while True:
        rows = {
            (round(lat / (step * lat_scale)) + dy, round(lon / step) + dx)
            for lat, lon in positions
            for dy in (-1, 0, 1)
            for dx in (-1, 0, 1)
        }
        if len(rows) <= MAX_HEATMAP_CELLS:
            return step, [(round(y * step * lat_scale, 2), round(x * step, 2)) for y, x in sorted(rows)]
        step *= 1.2


def forecast_places(checkpoints, stride):
    """Where to read each checkpoint's forecast: its own position, or its nearest `stride`-th neighbour's."""
    places = [(round(c["lat"], 3), round(c["lon"], 3)) for c in checkpoints]
    last = len(places) - 1
    return [places[min(round(i / stride) * stride, last)] for i in range(len(places))]


def conditions_at(hourly, hours):
    """Wind, rain and snow at a fractional hour offset into the forecast."""
    i = int(hours)
    # Precipitation is the total of the preceding hour, so hour i is reported at i + 1
    wind = hourly["wind_speed_10m"][i : i + 2]
    rain, showers, snow = (hourly[name][i + 1] for name in ("rain", "showers", "snowfall"))
    if None in (*wind, rain, showers, snow):
        raise ProviderError("The forecast is incomplete for this trip. Try an earlier departure.")
    return max(wind), rain + showers, snow


def summarize(checkpoints):
    """Each checkpoint stands for the miles closer to it than to its neighbours."""
    miles = [c["mile"] for c in checkpoints]
    edges = [0, *((a + b) / 2 for a, b in zip(miles, miles[1:])), miles[-1]]
    by_level = [0] * 5
    for checkpoint, start, end in zip(checkpoints, edges, edges[1:]):
        by_level[checkpoint["level"]] += end - start
    return {
        "distance_mi": round(miles[-1], 1),
        "duration_s": round(checkpoints[-1]["elapsed"]),
        "miles_by_level": [round(m, 1) for m in by_level],
        "avg_risk": round(sum(level * m for level, m in enumerate(by_level)) / miles[-1], 2),
        "max_level": max(c["level"] for c in checkpoints),
    }


def plan_trip(origin, destination, departure, load_lb, interval):
    now = datetime.now(timezone.utc)
    if departure < now - timedelta(hours=1):
        raise ValidationError("Departure must be in the future.")

    start, end = geocode(origin), geocode(destination)
    if (start["lat"], start["lon"]) == (end["lat"], end["lon"]):
        raise ValidationError("Origin and destination must be different.")
    routes = fetch_routes((start["lat"], start["lon"]), (end["lat"], end["lon"]))
    sampled = [sample_checkpoints(route, interval) for route in routes]

    trip_hours = max(FORECAST_HOURS, *(c[-1]["elapsed"] / 3600 for c in sampled))
    last_date = (departure + timedelta(hours=trip_hours + 1)).date()
    if last_date > now.date() + timedelta(days=FORECAST_DAYS):
        raise ValidationError("Departure is too far ahead to forecast this trip. Choose an earlier date.")

    corridor = [c for route in routes for c in sample_checkpoints(route, HEATMAP_SAMPLE_MILES)]
    step, grid = corridor_cells([(c["lat"], c["lon"]) for c in corridor])
    stride = ceil(sum(map(len, sampled)) / MAX_CHECKPOINT_PLACES)
    places = [forecast_places(checkpoints, stride) for checkpoints in sampled]
    first_date = departure.date()
    weather = fetch_weather(set(grid).union(*places), first_date.isoformat(), last_date.isoformat())
    midnight = datetime.combine(first_date, time(), timezone.utc)
    departure_hour = (departure - midnight).total_seconds() / 3600

    results = []
    for number, (route, checkpoints, route_places) in enumerate(zip(routes, sampled, places), 1):
        for c, place in zip(checkpoints, route_places):
            wind, rain, snow = conditions_at(weather[place], departure_hour + c["elapsed"] / 3600)
            c["level"] = int(weather_risk(wind, rain, snow, load_lb))
            c["eta"] = departure + timedelta(seconds=c["elapsed"])
            c.update(wind=round(wind, 1), rain=round(rain, 2), snow=round(snow, 2))
        points = route["points"]
        results.append(
            {
                "id": number,
                "via": route["via"],
                "path": points[:: len(points) // MAX_PATH_POINTS + 1] + points[-1:],
                "checkpoints": checkpoints,
                **summarize(checkpoints),
            }
        )

    return {
        "origin": start,
        "destination": end,
        "departure": departure,
        "routes": results,
        "recommended_id": min(results, key=rank_key)["id"],
        "heatmap": {
            "step": step,
            "points": [
                {
                    "lat": lat,
                    "lon": lon,
                    "risk": [
                        round(weather_risk(*conditions_at(weather[lat, lon], departure_hour + h), load_lb), 2)
                        for h in range(FORECAST_HOURS + 1)
                    ],
                }
                for lat, lon in grid
            ],
        },
    }
