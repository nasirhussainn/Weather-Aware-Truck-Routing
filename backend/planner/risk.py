from bisect import bisect_right
from math import inf, nextafter

LOW, MODERATE, HIGH, SEVERE, NO_TRAVEL = range(5)

# Lower bounds of Moderate, High, Severe, No Travel. Shared boundaries take the higher
# risk, but rain and snow are No Travel only when strictly above the last value.
WIND_MPH = (25, 35, 45, 55)
RAIN_IN_HR = (0.10, 0.25, 0.50, nextafter(1.0, inf))
SNOW_IN_HR = (0.5, 1.0, 2.0, nextafter(3.0, inf))


def score(value, bounds):
    """Risk level plus how far the value sits inside that level's band (0 to <5)."""
    level = bisect_right(bounds, value)
    if level == NO_TRAVEL:
        return level + 0.5
    low = bounds[level - 1] if level else 0
    return level + min((value - low) / (bounds[level] - low), 0.99)


def weather_risk(wind, rain, snow, load_lb):
    """Worst score of the three conditions; int(score) is the risk level."""
    wind_score = score(wind, WIND_MPH)
    level = int(wind_score)
    if (level == SEVERE and load_lb > 30_000) or (level == HIGH and load_lb > 40_000):
        wind_score += 1
    return max(wind_score, score(rain, RAIN_IN_HR), score(snow, SNOW_IN_HR))


def rank_key(summary):
    """Lower is better: No Travel, Severe and High miles, then average risk, then time."""
    miles = summary["miles_by_level"]
    return miles[NO_TRAVEL], miles[SEVERE], miles[HIGH], summary["avg_risk"], summary["duration_s"]
