import { useState } from "react";
import ForecastSlider from "./ForecastSlider";
import { LEVELS } from "./format";
import RouteDetails from "./RouteDetails";
import RouteMap from "./RouteMap";
import TripForm from "./TripForm";

export default function App() {
  const [trip, setTrip] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [hour, setHour] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function planTrip(values) {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/plan/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(Object.values(data).flat().join(" "));
      setTrip(data);
      setSelectedId(data.recommended_id);
      setHour(0);
    } catch (err) {
      setError(err.name === "Error" ? err.message : "Could not reach the server. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <h1>Weather-Aware Truck Routing</h1>
        <TripForm onSubmit={planTrip} loading={loading} />
        {error && <p className="error" role="alert">{error}</p>}
        {trip && <RouteDetails trip={trip} selectedId={selectedId} onSelect={setSelectedId} />}
      </aside>
      <main className="map-area">
        <RouteMap trip={trip} selectedId={selectedId} onSelect={setSelectedId} hour={hour} />
        <ul className="legend">
          {LEVELS.map(({ name, color }) => (
            <li key={name}><i style={{ background: color }} />{name}</li>
          ))}
        </ul>
        {trip && <ForecastSlider departure={trip.departure} hour={hour} onChange={setHour} />}
      </main>
    </div>
  );
}
