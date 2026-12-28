import { useState } from "react";
import CheckpointList from "./CheckpointList";
import { LEVELS } from "./helpers";
import Road from "./Road";
import RouteMap from "./RouteMap";
import TripForm from "./TripForm";

const NO_TRAVEL = 4;

export default function App() {
  const [trip, setTrip] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [hovered, setHovered] = useState(null);
  const [hour, setHour] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function planTrip(values) {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/plan/?${new URLSearchParams(values)}`);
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

  const blocked = trip?.routes.every((route) => route.max_level === NO_TRAVEL);
  const message = error || (blocked && "Every route crosses No Travel conditions. Choose another departure time.");

  return (
    <>
      <div className="app">
        <header className="sign">
          <h1><img src="/logo.svg" alt="" />Lanecast</h1>
          <TripForm onSubmit={planTrip} loading={loading} />
          {message && <p className="error" role="alert">{message}</p>}
        </header>
        <main className="map-area">
          <RouteMap
            trip={trip}
            selectedId={selectedId}
            onSelect={setSelectedId}
            hovered={hovered}
            onHover={setHovered}
            hour={hour}
          />
          <ul className="legend" aria-label="Weather risk">
            {LEVELS.map(({ name, color }) => <li key={name} style={{ borderColor: color }}>{name}</li>)}
          </ul>
        </main>
        <Road
          trip={trip}
          loading={loading}
          blocked={blocked}
          selectedId={selectedId}
          onSelect={setSelectedId}
          onHover={setHovered}
          hour={hour}
          onHourChange={setHour}
        />
      </div>
      {trip && <CheckpointList route={trip.routes.find((route) => route.id === selectedId)} />}
    </>
  );
}
