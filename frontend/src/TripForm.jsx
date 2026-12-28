// Forecasts reach 15 days ahead, which leaves room for the trip itself
const MAX_DAYS_AHEAD = 12;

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
    <form className="trip" onSubmit={handleSubmit}>
      <div className="sentence">
        Haul{" "}
        <input name="load_lb" type="number" aria-label="Load weight in pounds" defaultValue={44000} min={0} max={80000} required />{" "}
        lb from{" "}
        <input name="origin" aria-label="Origin" placeholder="city or address" defaultValue="Cheyenne, WY" maxLength={200} required />{" "}
        to{" "}
        <input name="destination" aria-label="Destination" placeholder="city or address" defaultValue="Salt Lake City, UT" maxLength={200} required />{" "}
        leaving{" "}
        <input
          name="departure"
          type="datetime-local"
          aria-label="Departure"
          defaultValue={localInputTime(new Date(nextHour))}
          min={localInputTime(now)}
          max={localInputTime(new Date(now.getTime() + MAX_DAYS_AHEAD * 86_400_000))}
          required
        />{" "}
        with a weather check every{" "}
        <select name="interval" aria-label="Miles between weather checks" defaultValue={25}>
          {[10, 25, 50].map((miles) => <option key={miles}>{miles}</option>)}
        </select>{" "}
        miles.
      </div>
      <button disabled={loading}>{loading ? "Checking the road…" : "Plan this haul"}</button>
    </form>
  );
}
