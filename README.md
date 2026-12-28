<img src="frontend/public/logo.svg" alt="" width="72">

# Lanecast

Weather-aware truck routing with React and Django. Lanecast compares three truck routes by forecast weather, load weight and travel time, and recommends the safest.

Each route is a lane. Its dashes are the checkpoints, painted with the weather risk at the truck's ETA. The slider moves the trucks and the heatmap through the 48-hour forecast.

## Run locally

Requires Python 3.9+ and Node 22+. No API keys are needed.

```bash
cd backend
python -m venv .venv
.venv/Scripts/activate        # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
python manage.py runserver    # API on :8000
```

```bash
cd frontend
npm install
npm run dev                   # app on :5173, proxies /api to :8000
```

Tests: `python manage.py test` in `backend`.

## Deploy

Import the repository in [Vercel](https://vercel.com/new). `vercel.json` deploys `frontend` and `backend` as two services on one domain and sends `/api` to Django. No environment variables are needed.

Nominatim asks each app to identify itself, so set `USER_AGENT` in `backend/planner/providers.py` to your app's name.

## How it works

1. **Geocode** both places with Nominatim (US, Canada, Mexico).
2. **Route** with OSRM. It often returns fewer than three alternatives, so the rest are detours through points offset 10% or 20% to either side of the trip's midpoint. Routes that share over 85% of their road are used only as a last resort, and detours that can't be routed are skipped.
3. **Sample** a checkpoint every 10, 25 or 50 miles. Its ETA comes from OSRM's per-segment durations.
4. **Forecast** from Open-Meteo for the hour containing each ETA.
5. **Score** each checkpoint by its worst condition, then apply the load rules (`backend/planner/risk.py`).
6. **Recommend** the route with the fewest No Travel miles, then the assessment's order: Severe miles, High miles, average risk, travel time.

The heatmap loads all 49 hours at once, so moving the slider only repaints the map. Hour 0 is the departure time.

## Assumptions

- Shared boundaries take the higher risk: 0.25 in/hr of rain is High. Rain above 1.00 and snow above 3.0 are No Travel, as specified.
- Wind is sustained speed, not gusts, and uses the higher reading at either end of the hour.
- Average risk is weighted by miles, from 0 (Low) to 4 (No Travel).
- If every route has No Travel miles, the app recommends none and suggests another departure time.

## Limits

- OSRM's public server uses a car profile: it ignores truck height and weight limits, and ETAs exclude rest breaks.
- Forecasts cover about 15 days ahead.
- Open-Meteo's free tier allows 600 locations a minute, 5,000 an hour and 10,000 a day. A new trip uses 150 to 600, so forecasts and finished trips are each cached for 30 minutes. Trips with over 440 checkpoints, such as coast to coast every 10 miles, reuse the forecast of a checkpoint up to 10 miles away, still read at each checkpoint's own ETA.
