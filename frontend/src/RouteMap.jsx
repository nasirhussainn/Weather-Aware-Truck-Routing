import { LngLatBounds, Map, Marker, NavigationControl, Popup, setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import { formatDuration, formatMiles, formatTime, LEVELS } from "./format";

setWorkerUrl(workerUrl);

const MAP_STYLE = "https://tiles.openfreemap.org/styles/positron";
const MAX_ZOOM = 11;
const COLORS = LEVELS.map((level) => level.color);
const EMPTY = { type: "FeatureCollection", features: [] };

const collection = (features) => ({ type: "FeatureCollection", features });
const feature = (type, coordinates, properties) => ({
  type: "Feature",
  geometry: { type, coordinates },
  properties,
});

// Scores run 0-5, so each risk level covers a fifth of the 0-1 heatmap density
const heatWeight = (hour) => ["/", ["get", `h${hour}`], 5];

// Radius of 1.5 grid cells at any zoom; with an intensity of 1.6, overlapping points average out
const heatRadius = (step) => {
  const base = (1.5 * step * 512) / 360;
  return ["interpolate", ["exponential", 2], ["zoom"], 0, base, MAX_ZOOM, base * 2 ** MAX_ZOOM];
};

function addLayers(map) {
  for (const id of ["heat", "routes", "checkpoints"]) map.addSource(id, { type: "geojson", data: EMPTY });
  const firstLabel = map.getStyle().layers.find((layer) => layer.type === "symbol")?.id;

  map.addLayer(
    {
      id: "heat",
      type: "heatmap",
      source: "heat",
      paint: {
        "heatmap-intensity": 1.6,
        "heatmap-opacity": 0.6,
        "heatmap-color": [
          "interpolate", ["linear"], ["heatmap-density"],
          0, "rgba(46, 158, 91, 0)",
          0.1, "rgba(46, 158, 91, 0.6)",
          ...COLORS.slice(1).flatMap((color, i) => [0.3 + i * 0.2, color]),
        ],
      },
    },
    firstLabel,
  );
  map.addLayer(
    {
      id: "routes",
      type: "line",
      source: "routes",
      layout: { "line-join": "round", "line-cap": "round" },
    },
    firstLabel,
  );
  map.addLayer({
    id: "checkpoints",
    type: "circle",
    source: "checkpoints",
    paint: {
      "circle-color": ["match", ["get", "level"], ...COLORS.flatMap((color, i) => [i, color]), "#888"],
      "circle-stroke-color": "#fff",
    },
  });
}

function addInteractions(map, onSelect) {
  const popup = new Popup({ closeButton: false, offset: 10 });
  map.on("click", "routes", (e) => onSelect(e.features[0].properties.id));
  map.on("mousemove", "checkpoints", (e) => {
    const { properties: c, geometry } = e.features[0];
    popup
      .setLngLat(geometry.coordinates)
      .setHTML(
        `<strong>Route ${c.id} · mile ${Math.round(c.mile)}</strong><br>
        <b style="color:${COLORS[c.level]}">●</b> ${LEVELS[c.level].name}<br>ETA ${formatTime(c.eta)}<br>
        Wind ${c.wind} mph<br>Rain ${c.rain} in/hr<br>Snow ${c.snow} in/hr`,
      )
      .addTo(map);
  });
  map.on("mouseleave", "checkpoints", () => popup.remove());
}

// The checkpoint farthest from the other routes, so labels sit where the routes differ
function labelPoint(route, routes) {
  const others = routes.filter((r) => r !== route).flatMap((r) => r.checkpoints);
  const gaps = route.checkpoints.map((c) =>
    Math.min(...others.map((o) => Math.hypot(o.lat - c.lat, o.lon - c.lon))),
  );
  return route.checkpoints[gaps.indexOf(Math.max(...gaps))];
}

function endpointMarker(text) {
  const element = document.createElement("div");
  element.className = "endpoint";
  element.textContent = text;
  return new Marker({ element });
}

function summaryMarker(route, onSelect) {
  const element = document.createElement("button");
  element.className = "route-label";
  element.dataset.route = route.id;
  element.innerHTML = `<strong>Route ${route.id} · ${LEVELS[route.max_level].name}</strong><br>
    ${formatDuration(route.duration_s)} · ${formatMiles(route.distance_mi)}`;
  element.addEventListener("click", () => onSelect(route.id));
  return new Marker({ element, anchor: "bottom", offset: [0, -8] });
}

export default function RouteMap({ trip, selectedId, onSelect, hour }) {
  const container = useRef(null);
  const [map, setMap] = useState(null);

  useEffect(() => {
    const instance = new Map({
      container: container.current,
      style: MAP_STYLE,
      center: [-96, 39],
      zoom: 3.5,
      maxZoom: MAX_ZOOM,
      dragRotate: false,
    });
    instance.addControl(new NavigationControl({ showCompass: false }));
    instance.on("style.load", () => {
      addLayers(instance);
      addInteractions(instance, onSelect);
      setMap(instance);
    });
    return () => instance.remove();
  }, [onSelect]);

  useEffect(() => {
    if (!map || !trip) return;
    const { routes, heatmap, origin, destination } = trip;
    const lines = routes.map((r) => r.path.map(([lat, lon]) => [lon, lat]));

    map.getSource("routes").setData(
      collection(routes.map((r, i) => feature("LineString", lines[i], { id: r.id }))),
    );
    map.getSource("checkpoints").setData(
      collection(
        routes.flatMap((r) => r.checkpoints.map((c) => feature("Point", [c.lon, c.lat], { ...c, id: r.id }))),
      ),
    );
    map.setPaintProperty("heat", "heatmap-radius", heatRadius(heatmap.step));
    map.getSource("heat").setData(
      collection(
        heatmap.points.map((p) =>
          feature("Point", [p.lon, p.lat], Object.fromEntries(p.risk.map((risk, h) => [`h${h}`, risk]))),
        ),
      ),
    );

    const markers = [
      endpointMarker("A").setLngLat(origin),
      endpointMarker("B").setLngLat(destination),
      ...routes.map((r) => summaryMarker(r, onSelect).setLngLat(labelPoint(r, routes))),
    ];
    markers.forEach((marker) => marker.addTo(map));

    const bounds = lines.flat().reduce((box, point) => box.extend(point), new LngLatBounds());
    map.fitBounds(bounds, { padding: { top: 90, bottom: 130, left: 60, right: 60 } });
    return () => markers.forEach((marker) => marker.remove());
  }, [map, trip, onSelect]);

  useEffect(() => {
    if (!map || !trip) return;
    const pick = (on, off) => ["case", ["==", ["get", "id"], selectedId], on, off];
    map.setLayoutProperty("routes", "line-sort-key", pick(1, 0));
    map.setLayoutProperty("checkpoints", "circle-sort-key", pick(1, 0));
    map.setPaintProperty("routes", "line-color", pick("#0b4f6c", "#7d8f99"));
    map.setPaintProperty("routes", "line-width", pick(5, 3));
    map.setPaintProperty("checkpoints", "circle-radius", pick(6, 4));
    map.setPaintProperty("checkpoints", "circle-stroke-width", pick(2, 1));
    container.current.querySelectorAll(".route-label").forEach((label) => {
      label.classList.toggle("selected", Number(label.dataset.route) === selectedId);
    });
  }, [map, trip, selectedId]);

  // All 49 hours are already loaded, so moving the slider only repaints
  useEffect(() => {
    if (map && trip) map.setPaintProperty("heat", "heatmap-weight", heatWeight(hour));
  }, [map, trip, hour]);

  return <div ref={container} className="map" />;
}
