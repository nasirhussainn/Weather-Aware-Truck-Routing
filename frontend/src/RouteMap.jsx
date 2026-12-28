import { LngLatBounds, Map, Marker, NavigationControl, Popup, setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import { formatDuration, formatMiles, formatTime, LEVELS, truckAt } from "./helpers";
import truck from "./truck.svg";

setWorkerUrl(workerUrl);

const MAP_STYLE = "https://tiles.openfreemap.org/styles/dark";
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

// Repaint the dark basemap as asphalt with readable place names
function paintBasemap(map) {
  const paint = {
    background: ["background-color", "#26282b"],
    fill: ["fill-color", "#2b2e31"],
    line: ["line-color", "#3b3f44"],
    symbol: ["text-color", "#b4b9bf"],
  };
  for (const { id, type } of map.getStyle().layers) {
    if (paint[type]) map.setPaintProperty(id, ...paint[type]);
    // The style asks for city dots that its icon set lacks
    if (type === "symbol") map.setLayoutProperty(id, "icon-image", "");
  }
  map.setPaintProperty("water", "fill-color", "#16181a");
  map.setPaintProperty("waterway", "line-color", "#16181a");
}

function addLayers(map) {
  for (const id of ["heat", "routes", "checkpoints"]) map.addSource(id, { type: "geojson", data: EMPTY });
  // Heat goes under the roads; routes go over roads and borders but under the place names
  const { layers } = map.getStyle();
  const belowRoads = layers.find((layer) => layer.type === "symbol")?.id;
  const belowNames = layers[layers.findLastIndex((layer) => layer.type === "line") + 1]?.id;

  map.addLayer(
    {
      id: "heat",
      type: "heatmap",
      source: "heat",
      paint: {
        "heatmap-intensity": 1.6,
        "heatmap-opacity": 0.7,
        "heatmap-color": [
          "interpolate", ["linear"], ["heatmap-density"],
          0, "rgba(91, 184, 255, 0)",
          0.1, "rgba(91, 184, 255, 0.5)",
          ...COLORS.slice(1).flatMap((color, i) => [0.3 + i * 0.2, color]),
        ],
      },
    },
    belowRoads,
  );
  map.addLayer(
    {
      id: "routes",
      type: "line",
      source: "routes",
      layout: { "line-join": "round", "line-cap": "round" },
    },
    belowNames,
  );
  map.addLayer({
    id: "checkpoints",
    type: "circle",
    source: "checkpoints",
    paint: {
      "circle-color": ["match", ["get", "level"], ...COLORS.flatMap((color, i) => [i, color]), "#888"],
      "circle-stroke-color": "#15171a",
    },
  });
}

function addInteractions(map, onSelect, onHover) {
  map.on("click", "routes", (e) => onSelect(e.features[0].properties.id));
  map.on("mousemove", "checkpoints", (e) => {
    const c = e.features[0].properties;
    onHover((last) => (last?.id === c.id && last.mile === c.mile ? last : c));
  });
  map.on("mouseleave", "checkpoints", () => onHover(null));
}

const checkpointPopup = (c) =>
  new Popup({ closeButton: false, offset: 12 }).setLngLat(c).setHTML(
    `<strong>Route ${c.id}, mile ${Math.round(c.mile)}</strong><br>
    <i style="background:${COLORS[c.level]}"></i>${LEVELS[c.level].name}<br>${formatTime(c.eta)}<br>
    Wind ${c.wind} mph<br>Rain ${c.rain} in/hr<br>Snow ${c.snow} in/hr`,
  );

// The checkpoint farthest from the other routes, so labels sit where the routes differ
function labelPoint(route, routes) {
  const others = routes.filter((r) => r !== route).flatMap((r) => r.checkpoints);
  const gaps = route.checkpoints.map((c) =>
    Math.min(...others.map((o) => Math.hypot(o.lat - c.lat, o.lon - c.lon))),
  );
  return route.checkpoints[gaps.indexOf(Math.max(...gaps))];
}

// City signs point away from the trip, or hang below it on narrow maps
function endpointMarker(place, other, wide) {
  const element = document.createElement("div");
  element.className = "endpoint";
  element.textContent = place.name.split(",")[0];
  const [side, x] = place.lon < other.lon ? ["right", -28] : ["left", 28];
  const position = wide ? { anchor: side, offset: [x, 0] } : { anchor: "top", offset: [0, 12] };
  return new Marker({ element, ...position }).setLngLat(place);
}

const LABEL_OFFSETS = { bottom: [0, -30], left: [16, 0], right: [-16, 0] };

function summaryMarker(route, anchor, onSelect) {
  const element = document.createElement("button");
  element.className = "route-label";
  element.dataset.route = route.id;
  element.innerHTML = `<strong>Route ${route.id}: ${LEVELS[route.max_level].name}</strong><br>
    ${formatDuration(route.duration_s)}, ${formatMiles(route.distance_mi)}`;
  element.addEventListener("click", () => onSelect(route.id));
  return new Marker({ element, anchor, offset: LABEL_OFFSETS[anchor] });
}

export default function RouteMap({ trip, selectedId, onSelect, hovered, onHover, hour }) {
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
      paintBasemap(instance);
      addLayers(instance);
      addInteractions(instance, onSelect, onHover);
      setMap(instance);
    });
    return () => instance.remove();
  }, [onSelect, onHover]);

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

    const wide = container.current.clientWidth > 860;
    // Labels stand above the road, but north-south routes run side by side, so the outer two go outside
    const northSouth = Math.abs(destination.lat - origin.lat) > 2 * Math.abs(destination.lon - origin.lon);
    const labels = routes
      .map((route) => ({ route, point: labelPoint(route, routes) }))
      .sort((a, b) => a.point.lon - b.point.lon)
      .map(({ route, point }, i) => {
        const anchor = northSouth ? ["right", "bottom", "left"][i] : "bottom";
        return summaryMarker(route, anchor, onSelect).setLngLat(point);
      });
    const markers = [
      endpointMarker(origin, destination, wide),
      endpointMarker(destination, origin, wide),
      ...labels,
    ];
    markers.forEach((marker) => marker.addTo(map));

    const bounds = lines.flat().reduce((box, point) => box.extend(point), new LngLatBounds());
    // Room for the labels and signs, clear of the legend and map credits
    const padding = wide
      ? { top: northSouth ? 40 : 85, bottom: 48, left: 170, right: 170 }
      : { top: 120, bottom: 90, left: 70, right: 70 };
    map.fitBounds(bounds, { padding });
    return () => markers.forEach((marker) => marker.remove());
  }, [map, trip, onSelect]);

  useEffect(() => {
    if (!map || !trip) return;
    const pick = (on, off) => ["case", ["==", ["get", "id"], selectedId], on, off];
    map.setLayoutProperty("routes", "line-sort-key", pick(1, 0));
    map.setLayoutProperty("checkpoints", "circle-sort-key", pick(1, 0));
    map.setPaintProperty("routes", "line-color", pick("#ffffff", "#7b8087"));
    // Zoomed out, checkpoints merge into a painted lane and the selected line becomes its white edges
    const byZoom = (far, near) => ["interpolate", ["linear"], ["zoom"], 4, far, 6.5, near];
    map.setPaintProperty("routes", "line-width", byZoom(pick(11, 2), pick(5, 3)));
    map.setPaintProperty("checkpoints", "circle-radius", byZoom(pick(3.5, 2.5), pick(6.5, 4.5)));
    map.setPaintProperty("checkpoints", "circle-stroke-width", byZoom(0, pick(2, 1)));
    container.current.querySelectorAll(".route-label").forEach((label) => {
      label.classList.toggle("selected", Number(label.dataset.route) === selectedId);
    });
  }, [map, trip, selectedId]);

  // All 49 hours are already loaded, so moving the slider only repaints
  useEffect(() => {
    if (map && trip) map.setPaintProperty("heat", "heatmap-weight", heatWeight(hour));
  }, [map, trip, hour]);

  useEffect(() => {
    if (!map || !trip) return;
    const element = document.createElement("div");
    const facing = trip.destination.lon < trip.origin.lon ? -1 : 1;
    element.innerHTML = `<img src="${truck}" alt="" width="50" style="scale:${facing} 1">`;
    const position = truckAt(trip.routes.find((route) => route.id === selectedId), hour);
    const marker = new Marker({ element, anchor: "bottom" }).setLngLat(position).addTo(map);
    return () => marker.remove();
  }, [map, trip, selectedId, hour]);

  useEffect(() => {
    if (!map || !hovered) return;
    const popup = checkpointPopup(hovered).addTo(map);
    return () => popup.remove();
  }, [map, hovered]);

  return <div ref={container} className="map" />;
}
