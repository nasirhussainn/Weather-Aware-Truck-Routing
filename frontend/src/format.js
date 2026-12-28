export const LEVELS = [
  { name: "Low", color: "#2e9e5b" },
  { name: "Moderate", color: "#f2c230" },
  { name: "High", color: "#f08a24" },
  { name: "Severe", color: "#d9342b" },
  { name: "No Travel", color: "#6b21a8" },
];

const timeFormat = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

export const formatTime = (value) => timeFormat.format(new Date(value));

export const formatMiles = (miles) => `${Math.round(miles).toLocaleString()} mi`;

export const formatDuration = (seconds) => {
  const minutes = Math.round(seconds / 60);
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
};
