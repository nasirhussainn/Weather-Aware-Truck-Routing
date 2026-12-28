const INTERVALS = [10, 25, 50];

// datetime-local inputs expect local time without a zone
function localInputTime(date) {
  return new Date(date - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export default function TripForm({ onSubmit, loading }) {
  function handleSubmit(event) {
    event.preventDefault();
    const { departure, ...values } = Object.fromEntries(new FormData(event.target));
    onSubmit({ ...values, departure: new Date(departure).toISOString() });
  }

  const now = new Date();
  const nextHour = new Date(now).setHours(now.getHours() + 1, 0, 0, 0);

  return (
    <form className="trip-form" onSubmit={handleSubmit}>
      <label>
        Origin
        <input name="origin" defaultValue="Chicago, IL" maxLength={200} required />
      </label>
      <label>
        Destination
        <input name="destination" defaultValue="Denver, CO" maxLength={200} required />
      </label>
      <label>
        Departure
        <input
          name="departure"
          type="datetime-local"
          defaultValue={localInputTime(new Date(nextHour))}
          min={localInputTime(now)}
          required
        />
      </label>
      <label>
        Load weight (lb)
        <input name="load_lb" type="number" defaultValue={42000} min={0} max={80000} required />
      </label>
      <fieldset>
        <legend>Check weather every</legend>
        {INTERVALS.map((miles) => (
          <label key={miles}>
            <input type="radio" name="interval" value={miles} defaultChecked={miles === 25} />
            <span>{miles} mi</span>
          </label>
        ))}
      </fieldset>
      <button disabled={loading}>{loading ? "Checking routes and weather…" : "Find safest route"}</button>
    </form>
  );
}
