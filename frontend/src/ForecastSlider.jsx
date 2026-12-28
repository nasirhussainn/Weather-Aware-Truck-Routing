import { formatTime } from "./format";

export default function ForecastSlider({ departure, hour, onChange }) {
  const time = new Date(departure).getTime() + hour * 3_600_000;
  return (
    <label className="slider">
      <span>
        Forecast <strong>+{hour}h</strong> after departure · {formatTime(time)}
      </span>
      <input type="range" min={0} max={48} value={hour} onChange={(e) => onChange(Number(e.target.value))} />
      <span className="ticks"><i>0h</i><i>12h</i><i>24h</i><i>36h</i><i>48h</i></span>
    </label>
  );
}
