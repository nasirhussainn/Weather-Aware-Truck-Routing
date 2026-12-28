import { formatTime, LEVELS } from "./helpers";

export default function CheckpointList({ route }) {
  return (
    <details className="log">
      <summary>Route {route.id} checkpoints</summary>
      <table>
        <thead>
          <tr><th>Mile</th><th>Arrive</th><th>Risk</th><th>Wind mph</th><th>Rain in/hr</th><th>Snow in/hr</th></tr>
        </thead>
        <tbody>
          {route.checkpoints.map((c) => (
            <tr key={c.mile}>
              <td>{Math.round(c.mile)}</td>
              <td>{formatTime(c.eta)}</td>
              <td><i style={{ background: LEVELS[c.level].color }} />{LEVELS[c.level].name}</td>
              <td>{c.wind}</td>
              <td>{c.rain}</td>
              <td>{c.snow}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
