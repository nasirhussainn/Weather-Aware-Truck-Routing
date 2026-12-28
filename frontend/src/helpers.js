export const LEVELS = [
  { name: "Low", color: "#5bb8ff" },
  { name: "Moderate", color: "#ffd23f" },
  { name: "High", color: "#ff8a1f" },
  { name: "Severe", color: "#e5383b" },
  { name: "No Travel", color: "#d15cff" },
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

// The last checkpoint the truck has passed this many hours after departure
export const truckAt = (route, hour) => route.checkpoints.findLast((c) => c.elapsed <= hour * 3600);
