import { formatDuration, formatMiles, formatTime, LEVELS } from "./format";

const NO_TRAVEL = 4;

function RiskBadge({ level }) {
  return <span className={`badge level-${level}`}>{LEVELS[level].name}</span>;
}

function RouteCard({ route, recommended, selected, onSelect }) {
  return (
    <button className={`route-card ${selected ? "selected" : ""}`} aria-pressed={selected} onClick={onSelect}>
      <span className="card-head">
        <strong>Route {route.id}</strong>
        {recommended && <span className="recommended">Recommended</span>}
        <RiskBadge level={route.max_level} />
      </span>
      <span className="via">{route.via && `via ${route.via}`}</span>
      <span className="facts">
        {formatDuration(route.duration_s)} · {formatMiles(route.distance_mi)} · avg risk {route.avg_risk.toFixed(2)}
      </span>
      <span className="risk-bar">
        {route.miles_by_level.map((miles, level) => (
          <i key={level} style={{ flexGrow: miles, background: LEVELS[level].color }} />
        ))}
      </span>
      <span className="risk-miles">
        {route.miles_by_level
          .map((miles, level) => miles > 0 && `${LEVELS[level].name} ${formatMiles(miles)}`)
          .filter(Boolean)
          .join(" · ")}
      </span>
    </button>
  );
}

export default function RouteDetails({ trip, selectedId, onSelect }) {
  const selected = trip.routes.find((route) => route.id === selectedId);
  const blocked = trip.routes.every((route) => route.max_level === NO_TRAVEL);

  return (
    <>
      {blocked && (
        <p className="error" role="alert">
          Every route crosses No Travel conditions. Choose another departure time.
        </p>
      )}
      <section>
        <h2>Routes</h2>
        {trip.routes.map((route) => (
          <RouteCard
            key={route.id}
            route={route}
            recommended={!blocked && route.id === trip.recommended_id}
            selected={route.id === selectedId}
            onSelect={() => onSelect(route.id)}
          />
        ))}
        <p className="hint">Ranked by fewest Severe miles, fewest High miles, lowest average risk, then time.</p>
      </section>
      <section>
        <h2>Route {selected.id} checkpoints</h2>
        <table>
          <thead>
            <tr><th>Mile</th><th>ETA</th><th>Risk</th></tr>
          </thead>
          <tbody>
            {selected.checkpoints.map((checkpoint) => (
              <tr key={checkpoint.mile}>
                <td>{Math.round(checkpoint.mile)}</td>
                <td>{formatTime(checkpoint.eta)}</td>
                <td><RiskBadge level={checkpoint.level} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="hint">Times are in your local time zone.</p>
      </section>
    </>
  );
}
