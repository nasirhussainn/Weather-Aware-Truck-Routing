import { formatDuration, formatMiles, formatTime, LEVELS, truckAt } from "./helpers";
import truck from "./truck.svg";

function Lane({ route, longest, recommended, selected, hour, onSelect, onHover }) {
  const { checkpoints } = route;
  const percent = (miles) => `${(100 * miles) / longest}%`;
  const position = percent(truckAt(route, hour).mile);
  // Each dash covers the miles closest to its checkpoint
  const dashMiles = (c, i) => ((checkpoints[i + 1] ?? c).mile - (checkpoints[i - 1] ?? c).mile) / 2;

  return (
    <button className="lane" aria-pressed={selected} onClick={onSelect}>
      <span>
        <strong>Route {route.id}</strong> {recommended && <mark>Recommended</mark>}
        <br />
        {formatDuration(route.duration_s)}, {formatMiles(route.distance_mi)}, avg risk {route.avg_risk.toFixed(2)}
      </span>
      <span className="track">
        <img src={truck} alt="" style={{ left: position, translate: `-${position}` }} />
        <span
          className="dashes"
          style={{ width: percent(route.distance_mi), gap: `${30 / checkpoints.length}%` }}
          onMouseLeave={() => onHover(null)}
        >
          {checkpoints.map((c, i) => (
            <i
              key={c.mile}
              style={{ flexGrow: dashMiles(c, i), background: LEVELS[c.level].color }}
              onMouseEnter={() => onHover({ ...c, id: route.id })}
            />
          ))}
        </span>
        <small>
          <span>
            {route.miles_by_level
              .map((miles, level) => miles > 0 && `${LEVELS[level].name} ${formatMiles(miles)}`)
              .filter(Boolean)
              .join(", ")}
          </span>
          {route.via && <span>via {route.via}</span>}
        </small>
      </span>
    </button>
  );
}

export default function Road({ trip, loading, blocked, selectedId, onSelect, onHover, hour, onHourChange }) {
  if (!trip) {
    return (
      <section className={`road empty ${loading ? "driving" : ""}`}>
        <p role="status">
          <img src={truck} alt="" />
          {loading
            ? "Checking the road ahead…"
            : "Your three routes will show up here as lanes, painted with the weather your truck would meet."}
        </p>
      </section>
    );
  }

  const longest = Math.max(...trip.routes.map((route) => route.distance_mi));
  return (
    <section className="road" aria-label="Routes">
      <div className="slider">
        <span>
          <strong>Forecast +{hour}h</strong>
          <br />
          {formatTime(new Date(trip.departure).getTime() + hour * 3_600_000)}
        </span>
        <span>
          <input
            type="range"
            aria-label="Hours after departure"
            min={0}
            max={48}
            value={hour}
            onChange={(e) => onHourChange(Number(e.target.value))}
          />
          <small><span>Departure</span><span>12h</span><span>24h</span><span>36h</span><span>48h</span></small>
        </span>
      </div>
      {trip.routes.map((route) => (
        <Lane
          key={route.id}
          route={route}
          longest={longest}
          recommended={!blocked && route.id === trip.recommended_id}
          selected={route.id === selectedId}
          hour={hour}
          onSelect={() => onSelect(route.id)}
          onHover={onHover}
        />
      ))}
    </section>
  );
}
