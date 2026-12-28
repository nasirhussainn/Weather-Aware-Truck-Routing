from django.test import SimpleTestCase

from .risk import HIGH, LOW, MODERATE, NO_TRAVEL, SEVERE, rank_key, weather_risk
from .services import conditions_at, forecast_places, sample_checkpoints, summarize


class RiskTests(SimpleTestCase):
    def assert_levels(self, cases):
        for args, expected in cases:
            with self.subTest(args=args):
                self.assertEqual(int(weather_risk(*args)), expected)

    def test_thresholds(self):
        wind = [(24.9, LOW), (25, MODERATE), (35, HIGH), (45, SEVERE), (55, NO_TRAVEL)]
        rain = [(0.09, LOW), (0.10, MODERATE), (0.25, HIGH), (0.50, SEVERE), (1.0, SEVERE), (1.01, NO_TRAVEL)]
        snow = [(0.49, LOW), (0.5, MODERATE), (1.0, HIGH), (2.0, SEVERE), (3.0, SEVERE), (3.01, NO_TRAVEL)]
        self.assert_levels(((v, 0, 0, 0), level) for v, level in wind)
        self.assert_levels(((0, v, 0, 0), level) for v, level in rain)
        self.assert_levels(((0, 0, v, 0), level) for v, level in snow)

    def test_load_rules(self):
        self.assert_levels(
            [
                ((50, 0, 0, 30_000), SEVERE),
                ((50, 0, 0, 30_001), NO_TRAVEL),
                ((40, 0, 0, 40_000), HIGH),
                ((40, 0, 0, 40_001), SEVERE),
                ((30, 0, 0, 80_000), MODERATE),
            ]
        )

    def test_ranking_priority(self):
        def summary(miles, avg, duration):
            return {"miles_by_level": miles, "avg_risk": avg, "duration_s": duration}

        ordered = [
            summary([100, 0, 0, 0, 0], 0, 200),
            summary([100, 0, 0, 0, 0], 0, 300),
            summary([50, 50, 0, 0, 0], 0.5, 100),
            summary([90, 0, 10, 0, 0], 0.2, 100),
            summary([95, 0, 0, 5, 0], 0.15, 100),
            summary([99, 0, 0, 0, 1], 0.04, 100),
        ]
        self.assertEqual(sorted(reversed(ordered), key=rank_key), ordered)


class SamplingTests(SimpleTestCase):
    route = {"points": [(40, -90), (41, -90), (42, -90)], "miles": [0, 40, 60], "seconds": [0, 4000, 5000]}

    def test_checkpoints_interpolate_position_and_time(self):
        checkpoints = sample_checkpoints(self.route, 25)
        self.assertEqual([c["mile"] for c in checkpoints], [0, 25, 50, 60])
        self.assertEqual([c["elapsed"] for c in checkpoints], [0, 2500, 4500, 5000])
        self.assertEqual(checkpoints[2]["lat"], 41.5)

    def test_long_trips_share_a_neighbours_forecast(self):
        checkpoints = [{"lat": i, "lon": -90} for i in range(6)]
        self.assertEqual([lat for lat, _ in forecast_places(checkpoints, 1)], [0, 1, 2, 3, 4, 5])
        self.assertEqual([lat for lat, _ in forecast_places(checkpoints, 3)], [0, 0, 3, 3, 3, 5])

    def test_summary_splits_miles_between_checkpoints(self):
        checkpoints = sample_checkpoints(self.route, 25)
        for checkpoint, level in zip(checkpoints, (0, 2, 3, 0)):
            checkpoint["level"] = level
        summary = summarize(checkpoints)
        self.assertEqual(summary["miles_by_level"], [17.5, 0, 25, 17.5, 0])
        self.assertEqual(summary["avg_risk"], 1.71)

    def test_conditions_use_the_hour_containing_the_eta(self):
        hourly = {"wind_speed_10m": [10, 30, 5], "rain": [9, 0.2, 9], "showers": [9, 0.1, 9], "snowfall": [9, 1, 9]}
        wind, rain, snow = conditions_at(hourly, 0.5)
        self.assertEqual((wind, round(rain, 2), snow), (30, 0.3, 1))
