import { initSlideshow } from "./process-page.js?v=3";

const LEAFLET_CSS_URL = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
const LEAFLET_JS_URL = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
const MAPLIBRE_BASE_URL = "https://unpkg.com/maplibre-gl@5.24.0/dist";
const MAPLIBRE_LEAFLET_URL =
  "https://unpkg.com/@maplibre/maplibre-gl-leaflet@0.1.4/dist/leaflet-maplibre-gl.js";
const DARK_STREET_STYLE_URL = "https://tiles.openfreemap.org/styles/fiord";
const STREET_ATTRIBUTION =
  '<a href="https://openfreemap.org/">OpenFreeMap</a> · © <a href="https://openmaptiles.org/">OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>';
const DARK_STREET_COLORS = {
  background: ["background-color", "#192733"],
  water: ["fill-color", "#194663"],
  landcover_wood: ["fill-color", "#24463b"],
  landuse_residential: ["fill-color", "#242f39"],
  park: ["fill-color", "#29493d"],
  park_outline: ["line-color", "#395b4c"],
  highway_minor: [
    "line-color",
    ["interpolate", ["linear"], ["zoom"], 12, "#485565", 16, "#697478", 19, "#78837e"],
  ],
  highway_major_casing: ["line-color", "#485565"],
  highway_major_inner: ["line-color", "#566273"],
  highway_motorway_casing: ["line-color", "#625542"],
  highway_motorway_inner: ["line-color", "#78684f"],
};
const DARK_STREET_LABEL_COLORS = {
  highway_name_other: "#f2ebdb",
  place_other: "#d9e6df",
  place_suburb: "#d9e6df",
  place_village: "#d9e6df",
  place_town: "#e4eaf1",
};
const ADDRESS_SEARCH_URL = "https://nominatim.openstreetmap.org/search";
const DEFAULT_CENTER = [38.627, -90.1994];
const DEFAULT_ZOOM = 11;
const DRAW_ZOOM = 19;
const SKETCH_EMAIL = "anthony@hoganpools.com";
const SKETCH_SUBJECT = "Pool sketch inquiry";
const SKETCH_FILENAME = "hogan-pools-sketch.png";
const PRESET_MIN_ZOOM = 18;
const FEET_TO_METERS = 0.3048;
const RADIANS_PER_DEGREE = Math.PI / 180;
const PRESETS = {
  rectangle: { label: "Rectangle", length: 32, width: 16 },
  oval: { label: "Oval", length: 30, width: 15 },
  kidney: { label: "Kidney", length: 32, width: 18 },
};

const rectangle = [
  [-0.5, -0.5],
  [0.5, -0.5],
  [0.5, 0.5],
  [-0.5, 0.5],
];
const oval = Array.from({ length: 48 }, (_, i) => {
  const angle = (2 * Math.PI * i) / 48;
  return [Math.cos(angle) / 2, Math.sin(angle) / 2];
});
const kidney = oval.map(([x, y]) => [
  x - 0.32 * Math.exp(-((y / 0.19) ** 2)) * Math.max(0, 2 * x),
  y,
]);
const kidneyEdge = Math.max(...kidney.map(([x]) => x));
const PRESET_OUTLINES = {
  rectangle,
  oval,
  kidney: kidney.map(([x, y]) => [(x + 0.5) / (kidneyEdge + 0.5) - 0.5, y]),
};

const RESIZE_HANDLES = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
];
const DEGREES_PER_FOOT = FEET_TO_METERS / (6371000 * RADIANS_PER_DEGREE);
const MIN_HANDLE_SPAN = 54;

function presetPoint({ center, angle }, across, along) {
  const heading = angle * RADIANS_PER_DEGREE;
  const sin = Math.sin(heading);
  const cos = Math.cos(heading);
  // Convert local ground distances to latitude and longitude at the property.
  return {
    lat: center.lat + (along * cos - across * sin) * DEGREES_PER_FOOT,
    lng:
      center.lng +
      ((along * sin + across * cos) * DEGREES_PER_FOOT) / Math.cos(center.lat * RADIANS_PER_DEGREE),
  };
}

function presetCorners(preset, outline = PRESET_OUTLINES[preset.kind]) {
  return outline.map(([x, y]) => presetPoint(preset, x * preset.width, y * preset.length));
}

function resizePreset(preset, [x, y], point, proportional) {
  const heading = preset.angle * RADIANS_PER_DEGREE;
  const sin = Math.sin(heading);
  const cos = Math.cos(heading);
  const north = (point.lat - preset.center.lat) / DEGREES_PER_FOOT;
  const east =
    ((point.lng - preset.center.lng) * Math.cos(preset.center.lat * RADIANS_PER_DEGREE)) /
    DEGREES_PER_FOOT;
  // The opposite edge or corner stays anchored while the handle moves.
  let width = x ? preset.width / 2 + x * (east * cos - north * sin) : preset.width;
  let length = y ? preset.length / 2 + y * (east * sin + north * cos) : preset.length;
  if (proportional && x && y) {
    const scale =
      (width * preset.width + length * preset.length) / (preset.width ** 2 + preset.length ** 2);
    const boundedScale = Math.max(
      1 / Math.min(preset.width, preset.length),
      Math.min(500 / Math.max(preset.width, preset.length), scale),
    );
    width = preset.width * boundedScale;
    length = preset.length * boundedScale;
  }
  width = Math.max(1, Math.min(500, Math.round(width * 10) / 10));
  length = Math.max(1, Math.min(500, Math.round(length * 10) / 10));
  const center = presetPoint(
    preset,
    (x * (width - preset.width)) / 2,
    (y * (length - preset.length)) / 2,
  );
  return { ...preset, width, length, center };
}

function resizeCursor([x, y], angle) {
  const direction = Math.round((Math.atan2(-y, x) / RADIANS_PER_DEGREE + angle) / 45);
  return ["ew-resize", "nwse-resize", "ns-resize", "nesw-resize"][((direction % 4) + 4) % 4];
}

function presetDescription({ kind, length, width }) {
  return `${PRESETS[kind].label} · approx. ${length} × ${width} ft`;
}

let leafletLoadPromise;
let streetAssetsPromise;
const designCleanups = new WeakMap();

export function cleanupDesignTool(root) {
  designCleanups.get(root)?.();
  designCleanups.delete(root);
}

function initSketchJump(root) {
  const card = root.closest(".stage__card");
  const jump = root.querySelector(".design-sketch-jump");
  const heading = root.querySelector("#design-sketch-tool-heading");
  if (!card || !jump || !heading) return;

  // Recover the card position when reloading a URL from the old fragment link.
  if (location.pathname === "/design/" && location.hash === "#design-sketch") {
    history.replaceState(history.state, "", location.pathname + location.search);
    document.body.scrollTop = 0;
    window.scrollTo(0, 0);
    card.scrollTop = 0;
  }

  jump.addEventListener("click", () => {
    // Only scroll the card. Native fragment navigation also scrolls its ancestors.
    const top = heading.getBoundingClientRect().top - card.getBoundingClientRect().top;
    card.scrollTop += top - card.clientTop - 16;
    heading.focus({ preventScroll: true });
  });
}

function initRenderViewer(root, signal) {
  const slideshowEl = root.querySelector(".design-render-slideshow");
  if (!slideshowEl) return;

  const playback = root.querySelector("[data-design-render-playback]");
  const links = Array.from(slideshowEl.querySelectorAll(".process-row__slide a"));
  const dialog = root.querySelector(".design-render-dialog");
  const image = dialog.querySelector("img");
  const view = dialog.querySelector(".design-render-dialog__view");
  const zoom = dialog.querySelector("[data-design-render-zoom]");
  const controls = dialog.querySelector("[data-design-render-slides]");
  const position = controls.querySelector("[data-design-render-position]");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let current = 0;
  let paused = false;

  function updateRendering(index) {
    current = index;
    const link = links[index];
    position.textContent = `${index + 1} / ${links.length}`;
    if (dialog.open) {
      image.src = link.href;
      image.alt = link.querySelector("img").alt;
      view.scrollTo(0, 0);
    }
  }

  const slideshow = initSlideshow(slideshowEl, { onChange: updateRendering });
  signal.addEventListener("abort", slideshow.cleanup, { once: true });
  slideshowEl.querySelector(".process-row__dots").hidden = false;

  playback.hidden = reducedMotion.matches;
  reducedMotion.addEventListener(
    "change",
    () => {
      playback.hidden = reducedMotion.matches;
    },
    { signal },
  );
  playback.addEventListener(
    "click",
    () => {
      paused = !paused;
      slideshow.setPaused(paused);
      playback.textContent = paused ? "Play slideshow" : "Pause slideshow";
    },
    { signal },
  );

  if (!dialog.showModal) return;
  controls.hidden = false;

  function setActualSize(actualSize) {
    dialog.classList.toggle("is-actual-size", actualSize);
    zoom.setAttribute("aria-pressed", String(actualSize));
    zoom.textContent = actualSize ? "Fit to window" : "Actual size";
    view.scrollTo(0, 0);
  }

  controls.querySelectorAll("[data-design-render-step]").forEach((button) => {
    button.addEventListener(
      "click",
      () => {
        const step = Number(button.dataset.designRenderStep);
        slideshow.select((current + step + links.length) % links.length);
      },
      { signal },
    );
  });

  links.forEach((link, index) => {
    link.addEventListener(
      "click",
      (event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0)
          return;
        event.preventDefault();
        slideshow.setPaused(true);
        dialog.showModal();
        slideshow.select(index);
        setActualSize(false);
      },
      { signal },
    );
  });
  dialog.addEventListener(
    "close",
    () => {
      links[current].focus({ preventScroll: true });
      slideshow.setPaused(paused);
    },
    { signal },
  );
  zoom.addEventListener(
    "click",
    () => {
      setActualSize(zoom.getAttribute("aria-pressed") === "false");
    },
    { signal },
  );
}

function loadMapAsset(element, url) {
  return new Promise((resolve, reject) => {
    const asset = document.createElement(element);
    if (element === "link") {
      asset.rel = "stylesheet";
      asset.href = url;
    } else {
      asset.src = url;
    }
    asset.onload = resolve;
    asset.onerror = () => {
      asset.remove();
      reject(new Error("A map resource failed to load."));
    };
    document.head.appendChild(asset);
  });
}

function ensureLeafletAssets() {
  leafletLoadPromise ??= Promise.all([
    loadMapAsset("link", LEAFLET_CSS_URL),
    window.L || loadMapAsset("script", LEAFLET_JS_URL),
  ]);
  return leafletLoadPromise;
}

function ensureStreetAssets() {
  streetAssetsPromise ??= Promise.all([
    loadMapAsset("link", `${MAPLIBRE_BASE_URL}/maplibre-gl.css`),
    loadMapAsset("script", `${MAPLIBRE_BASE_URL}/maplibre-gl.js`).then(() =>
      loadMapAsset("script", MAPLIBRE_LEAFLET_URL),
    ),
  ]);
  return streetAssetsPromise;
}

async function getStreetStyle(signal) {
  const response = await fetch(DARK_STREET_STYLE_URL, { signal });
  if (!response.ok) throw new Error("The dark street style could not load.");
  const style = await response.json();
  for (const layer of style.layers) {
    const color = DARK_STREET_COLORS[layer.id];
    if (color) layer.paint[color[0]] = color[1];
    const labelColor = DARK_STREET_LABEL_COLORS[layer.id];
    if (labelColor) {
      Object.assign(layer.layout, { "text-size": 12, "text-transform": "none" });
      Object.assign(layer.paint, {
        "text-color": labelColor,
        "text-halo-color": "#192733",
        "text-halo-width": 1.5,
        "text-halo-blur": 0,
        "text-opacity": 1,
      });
    }
  }
  return style;
}

function setStatus(element, message, isError = false) {
  element.textContent = message;
  element.classList.toggle("is-error", isError);
}

function setPressed(button, pressed) {
  button.setAttribute("aria-pressed", String(pressed));
  button.classList.toggle("is-active", pressed);
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function drawSnapshot(map, mapEl, layer, corners, description) {
  const frame = mapEl.getBoundingClientRect();
  const credits = document.createElement("div");
  credits.innerHTML = layer.getAttribution();
  const attribution = credits.textContent;
  const scale = Math.min(2, window.devicePixelRatio || 1);
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  ctx.font = "12px sans-serif";
  const creditLines = description ? [description] : [];
  let line = "";
  for (const word of attribution.split(/\s+/)) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(candidate).width > frame.width - 16) {
      creditLines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  creditLines.push(line);
  const captionHeight = creditLines.length * 14 + 8;
  canvas.width = Math.round(frame.width * scale);
  canvas.height = Math.round((frame.height + captionHeight) * scale);
  ctx.scale(scale, scale);
  ctx.fillStyle = "#102c44";
  ctx.fillRect(0, 0, frame.width, frame.height + captionHeight);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, frame.width, frame.height);
  ctx.clip();

  const vectorMap = layer.getMaplibreMap?.();
  if (vectorMap) {
    if (!vectorMap.loaded())
      throw new Error("The street map is still loading. Try again in a moment.");
    const mapCanvas = vectorMap.getCanvas();
    const rect = mapCanvas.getBoundingClientRect();
    ctx.drawImage(mapCanvas, rect.left - frame.left, rect.top - frame.top, rect.width, rect.height);
  } else {
    const tiles = Array.from(layer.getContainer().querySelectorAll("img.leaflet-tile"))
      .map((image) => ({ image, rect: image.getBoundingClientRect() }))
      .filter(
        ({ rect }) =>
          rect.right > frame.left + 1 &&
          rect.left < frame.right - 1 &&
          rect.bottom > frame.top + 1 &&
          rect.top < frame.bottom - 1,
      );
    if (!tiles.length || tiles.some(({ image }) => !image.naturalWidth)) {
      throw new Error(
        "Some map tiles are still unavailable. Try again or switch to the other map view.",
      );
    }
    for (const { image, rect } of tiles) {
      ctx.drawImage(image, rect.left - frame.left, rect.top - frame.top, rect.width, rect.height);
    }
  }

  const points = corners.map((corner) => map.latLngToContainerPoint(corner));
  ctx.beginPath();
  for (const [index, point] of points.entries()) {
    if (index === 0) ctx.moveTo(point.x, point.y);
    else ctx.lineTo(point.x, point.y);
  }
  ctx.closePath();
  ctx.lineJoin = "round";
  ctx.fillStyle = "rgba(62, 181, 255, 0.38)";
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = "#fff";
  ctx.stroke();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#155c91";
  ctx.stroke();
  ctx.restore();

  ctx.font = "12px sans-serif";
  ctx.fillStyle = "#fff";
  creditLines.forEach((credit, index) => ctx.fillText(credit, 8, frame.height + 14 + index * 14));

  return canvas;
}

export async function initDesignTool(designRoot) {
  if (!designRoot || designRoot.dataset.designBound === "true") return;
  designRoot.dataset.designBound = "true";
  const lifecycle = new AbortController();
  designCleanups.set(designRoot, () => lifecycle.abort());
  initSketchJump(designRoot);
  initRenderViewer(designRoot, lifecycle.signal);

  const mapEl = designRoot.querySelector("#design-map");
  const mapHint = designRoot.querySelector("#design-map-hint");
  const searchForm = designRoot.querySelector("[data-design-search]");
  const addressInput = searchForm.querySelector("#design-address");
  const searchButton = searchForm.querySelector("button");
  const resultsList = designRoot.querySelector("[data-design-results]");
  const searchStatus = designRoot.querySelector("[data-search-status]");
  const sketchStatus = designRoot.querySelector("[data-sketch-status]");
  const shareStatus = designRoot.querySelector("[data-design-status]");
  const messageField = designRoot.querySelector("[data-design-message]");
  const messageText = messageField.querySelector("textarea");
  const presetPicker = designRoot.querySelector("[data-design-presets]");
  const presetButtons = presetPicker?.querySelectorAll("[data-design-preset]") || [];
  const presetEditor = designRoot.querySelector("[data-design-preset-editor]");
  const presetEditActions = presetEditor?.querySelector("[data-design-preset-edit-actions]");
  const presetPlacementActions = presetEditor?.querySelector(
    "[data-design-preset-placement-actions]",
  );
  const presetFields = presetEditor?.elements;
  const actions = Object.fromEntries(
    Array.from(designRoot.querySelectorAll("[data-design-action]"), (button) => [
      button.dataset.designAction,
      button,
    ]),
  );

  try {
    await ensureLeafletAssets();
  } catch {
    setStatus(searchStatus, "The map could not load. Refresh the page to try again.", true);
    return;
  }
  if (lifecycle.signal.aborted || !designRoot.isConnected) return;

  const L = window.L;
  const map = L.map(mapEl, { scrollWheelZoom: false, maxZoom: 21 }).setView(
    DEFAULT_CENTER,
    DEFAULT_ZOOM,
  );
  const layers = {
    street: L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 21,
      maxNativeZoom: 19,
      crossOrigin: true,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map),
    satellite: L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      {
        maxZoom: 21,
        maxNativeZoom: 19,
        crossOrigin: true,
        attribution:
          "Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community",
      },
    ),
  };
  L.control.scale({ metric: false }).addTo(map);
  const mapSizeObserver = new ResizeObserver(() => map.invalidateSize({ pan: false }));
  mapSizeObserver.observe(mapEl);
  lifecycle.signal.addEventListener(
    "abort",
    () => {
      mapSizeObserver.disconnect();
      removeDarkStreet();
      map.remove();
    },
    { once: true },
  );

  let activeLayer = "street";
  let streetRequest;
  let darkStreetLayer;
  let darkStreetReady = false;
  let mode = "explore";
  let pendingPreset;
  let propertyAddress = "";
  let propertyMarker;
  let sketch = { corners: [] };
  let editedField;
  let draggingPreset = false;
  const history = [];
  const searchCache = new Map();
  let lastSearchTime = -Infinity;
  let searchPending = false;
  let revision = 0;
  let snapshotDownloaded = false;
  let sharing = false;
  let exporting = false;
  const shape = L.polygon([], {
    interactive: false,
    color: "#155c91",
    weight: 3,
    fillColor: "#3eb5ff",
    fillOpacity: 0.38,
  }).addTo(map);
  const outline = L.polyline([], { interactive: false, color: "#fff", weight: 6 }).addTo(map);
  shape.bringToFront();
  const transformBox = L.polyline([], {
    interactive: false,
    color: "#fff",
    opacity: 0.8,
    weight: 1,
    dashArray: "4 4",
  }).addTo(map);
  const handles = L.layerGroup().addTo(map);
  const placementPreview = L.polygon([], {
    interactive: false,
    color: "#b5e7ff",
    dashArray: "5 5",
    weight: 2,
    fillOpacity: 0.12,
  }).addTo(map);

  const emailButton = actions["open-email"];
  const shareButton = actions["share-image"];
  const canShareImage =
    shareButton &&
    typeof navigator.share === "function" &&
    navigator.canShare?.({
      files: [new File([], SKETCH_FILENAME, { type: "image/png" })],
    });
  if (canShareImage) {
    shareButton.parentElement.hidden = false;
    designRoot.querySelector("[data-design-native-share]").hidden = false;
  }

  function syncShareControls() {
    const incomplete =
      sketch.corners.length < 3 || mode === "place" || mode === "move" || draggingPreset;
    actions["download-snapshot"].disabled = incomplete || exporting;
    actions["copy-message"].disabled = incomplete;
    if (emailButton) emailButton.disabled = incomplete;
    if (shareButton) shareButton.disabled = incomplete || sharing || exporting;
  }

  function syncShareStatus() {
    const remaining = 3 - sketch.corners.length;
    let message = "Place a starter shape or draw at least 3 corners to download your sketch.";
    if (mode === "place" || mode === "move") {
      message = "Finish placing the pool to download your sketch.";
    } else if (snapshotDownloaded) {
      message = "Sketch downloaded. Open your email draft and attach the PNG.";
    } else if (remaining <= 0) {
      message = "Your sketch is ready to download.";
    } else if (sketch.corners.length) {
      message = `Add ${remaining} more ${remaining === 1 ? "corner" : "corners"} to download a sketch.`;
    }
    if (shareStatus.textContent !== message) setStatus(shareStatus, message);
  }

  function invalidateSnapshot() {
    revision += 1;
    snapshotDownloaded = false;
    messageField.hidden = true;
    syncShareControls();
    syncShareStatus();
  }

  function removeDarkStreet() {
    streetRequest?.abort();
    streetRequest = undefined;
    if (darkStreetLayer) {
      map.removeLayer(darkStreetLayer);
      darkStreetLayer = undefined;
    }
    darkStreetReady = false;
    mapEl.classList.remove("has-dark-streets");
  }

  async function showDarkStreet() {
    // Keep the raster streets usable while the vector style loads or if WebGL is unavailable.
    const probe = document.createElement("canvas").getContext("webgl2");
    if (!probe) return;
    probe.getExtension("WEBGL_lose_context")?.loseContext();
    const request = new AbortController();
    streetRequest = request;
    const timeout = window.setTimeout(useRasterStreet, 12000);
    request.signal.addEventListener("abort", () => window.clearTimeout(timeout), { once: true });

    function useRasterStreet() {
      if (request.signal.aborted) return;
      removeDarkStreet();
      if (activeLayer === "street" && !map.hasLayer(layers.street)) layers.street.addTo(map);
      invalidateSnapshot();
    }

    try {
      const [, style] = await Promise.all([ensureStreetAssets(), getStreetStyle(request.signal)]);
      if (request.signal.aborted) return;
      const layer = window.MaplibreGLLeaflet.maplibreGL({
        style,
        padding: 0,
        interactive: false,
        attributionControl: { customAttribution: STREET_ATTRIBUTION },
        canvasContextAttributes: { preserveDrawingBuffer: true },
      });
      darkStreetLayer = layer;
      layer.addTo(map);
      const vectorMap = layer.getMaplibreMap();
      vectorMap.once("load", () => {
        if (request.signal.aborted) return;
        window.clearTimeout(timeout);
        darkStreetReady = true;
        mapEl.classList.add("has-dark-streets");
        map.removeLayer(layers.street);
        invalidateSnapshot();
      });
      vectorMap.once("webglcontextlost", useRasterStreet);
    } catch {
      // The Leaflet adapter may fail before constructing its renderer.
      if (darkStreetLayer && !darkStreetLayer.getMaplibreMap()) {
        darkStreetLayer.onRemove = () => darkStreetLayer.getContainer()?.remove();
      }
      useRasterStreet();
    }
  }

  function setLayer(next) {
    if (next === activeLayer) return;
    removeDarkStreet();
    map.removeLayer(layers[activeLayer]);
    layers[next].addTo(map);
    activeLayer = next;
    setPressed(actions["view-street"], next === "street");
    setPressed(actions["view-satellite"], next === "satellite");
    invalidateSnapshot();
    if (next === "street") showDarkStreet();
  }

  function updateOutline(points) {
    const closed = points.length >= 3;
    outline.setLatLngs(closed ? [...points, points[0]] : points);
    shape.setLatLngs(closed ? points : []);
    if (!closed) {
      outline.setStyle({ color: "#83d4ff", weight: 3 });
    } else {
      outline.setStyle({ color: "#fff", weight: 6 });
    }
  }

  function drawCustomHandles(corners) {
    corners.forEach((point, index) => {
      const marker = L.marker(point, {
        draggable: mode === "draw",
        keyboard: false,
        icon: L.divIcon({
          className: "design-corner",
          html: String(index + 1),
          iconSize: [24, 24],
          iconAnchor: [12, 12],
        }),
      }).addTo(handles);
      marker.getElement().setAttribute("aria-hidden", "true");
      marker.on("dragstart", invalidateSnapshot);
      marker.on("drag", () => {
        const preview = corners.slice();
        preview[index] = marker.getLatLng();
        updateOutline(preview);
      });
      marker.on("dragend", () => {
        const moved = corners.slice();
        moved[index] = marker.getLatLng();
        commitSketch(moved);
      });
    });
  }

  function canResizeOnMap(preset) {
    const center = map.latLngToContainerPoint(preset.center);
    const distances = [
      presetPoint(preset, preset.width / 2, 0),
      presetPoint(preset, 0, preset.length / 2),
    ].map((point) => 2 * center.distanceTo(map.latLngToContainerPoint(point)));
    return Math.min(...distances) >= MIN_HANDLE_SPAN;
  }

  function updateTransformBox(preset) {
    const corners = presetCorners(preset, rectangle);
    transformBox.setLatLngs([...corners, corners[0]]);
  }

  function drawPresetHandles(preset) {
    if (mode !== "explore") return;
    const resizable = canResizeOnMap(preset);
    const markers = [];
    if (resizable) updateTransformBox(preset);

    function addHandle(offset) {
      const moving = !offset;
      const position = (value) =>
        moving
          ? value.center
          : presetPoint(value, (offset[0] * value.width) / 2, (offset[1] * value.length) / 2);
      const marker = L.marker(position(preset), {
        draggable: true,
        keyboard: false,
        zIndexOffset: moving ? 100 : 0,
        icon: L.divIcon({
          className: moving ? "design-corner design-move-handle" : "design-resize-handle",
          html: "",
          iconSize: [28, 28],
          iconAnchor: [14, 14],
        }),
      }).addTo(handles);
      const element = marker.getElement();
      element.setAttribute("aria-hidden", "true");
      if (!moving) element.style.setProperty("--resize-cursor", resizeCursor(offset, preset.angle));
      markers.push({ marker, position });
      const anchor = position(preset);
      const startingPoint = map.layerPointToLatLng(map.latLngToLayerPoint(anchor));
      let draft = preset;
      marker.on("dragstart", () => {
        draggingPreset = true;
        invalidateSnapshot();
      });
      marker.on("drag", () => {
        const point = marker.getLatLng();
        // Leaflet rounds marker positions to pixels. Use the drag delta so the
        // first movement does not introduce a pixel of scale or position drift.
        const target = {
          lat: anchor.lat + point.lat - startingPoint.lat,
          lng: anchor.lng + point.lng - startingPoint.lng,
        };
        draft = moving
          ? { ...preset, center: target }
          : resizePreset(
              preset,
              offset,
              target,
              presetFields.namedItem("keep-proportions")?.checked,
            );
        updateOutline(presetCorners(draft));
        if (resizable) updateTransformBox(draft);
        for (const handle of markers) {
          if (handle.marker !== marker) handle.marker.setLatLng(handle.position(draft));
        }
        writePresetFields(draft);
        sketchStatus.textContent = presetDescription(draft);
      });
      marker.on("dragend", () => {
        draggingPreset = false;
        if (draft === preset) {
          syncShareControls();
          return;
        }
        commitPreset(draft);
      });
    }

    if (resizable) RESIZE_HANDLES.forEach(addHandle);
    addHandle(null);
  }

  function writePresetFields(preset) {
    if (!presetFields) return;
    for (const field of ["length", "width"]) {
      presetFields.namedItem(field).value = preset[field];
    }
  }

  function syncPresetEditor(syncFields) {
    if (!presetEditor) return;
    const preset = pendingPreset || (mode !== "draw" && sketch.preset);
    presetButtons.forEach((button) =>
      setPressed(button, button.dataset.designPreset === preset?.kind),
    );
    presetEditor.hidden = !preset;
    const placing = mode === "place" || mode === "move";
    presetPlacementActions.hidden = !placing;
    presetEditActions.hidden = placing;
    actions["place-center"].textContent =
      mode === "move" ? "Move to map center" : "Place at map center";
    if (preset && syncFields) writePresetFields(preset);
  }

  function redrawSketch(syncFields = true) {
    const { corners, preset } = sketch;
    updateOutline(corners);
    redrawHandles();

    sketchStatus.textContent = preset
      ? presetDescription(preset)
      : corners.length
        ? `${corners.length} ${corners.length === 1 ? "corner" : "corners"} placed`
        : "No pool outline yet";
    actions.undo.disabled = !history.length;
    actions.clear.disabled = !corners.length;
    syncPresetEditor(syncFields);
    syncShareControls();
  }

  function redrawHandles() {
    draggingPreset = false;
    handles.clearLayers();
    transformBox.setLatLngs([]);
    if (sketch.preset) drawPresetHandles(sketch.preset);
    else drawCustomHandles(sketch.corners);
  }

  function commitSketch(corners, preset, field) {
    if (!field || editedField !== field) history.push(sketch);
    editedField = field;
    sketch = { corners, preset };
    redrawSketch(!field);
    invalidateSnapshot();
  }

  function commitPreset(preset, field) {
    commitSketch(presetCorners(preset), preset, field);
  }

  function presetHint(preset) {
    return canResizeOnMap(preset)
      ? "Drag the center to move the pool. Drag a side or corner to resize it."
      : "Drag the center to move the pool. Use Zoom to pool to show resize handles.";
  }

  function setMode(next) {
    mode = next;
    editedField = undefined;
    if (next !== "place") pendingPreset = undefined;
    placementPreview.setLatLngs([]);
    setPressed(actions.draw, next === "draw");
    setPressed(actions.explore, next === "explore");
    mapEl.classList.toggle("is-drawing", next !== "explore");
    if (next === "explore") map.doubleClickZoom.enable();
    else map.doubleClickZoom.disable();
    const hints = {
      explore: sketch.preset
        ? presetHint(sketch.preset)
        : "Find your yard, then choose a starter shape or Draw custom.",
      draw: "Click or tap to place corners, or press Enter to place one at the map center. Drag corners to adjust them.",
      place:
        "Click or tap where the center of the pool should go. Press Enter to place it at the map center.",
      move: "Click or tap the new center of the pool, or press Enter to move it to the map center.",
    };
    mapHint.textContent = hints[next];
    redrawSketch();
    syncShareStatus();
  }

  function addCorner(point) {
    const corners = sketch.preset ? [] : sketch.corners;
    const previous = corners.at(-1);
    if (
      previous &&
      map.latLngToContainerPoint(previous).distanceTo(map.latLngToContainerPoint(point)) < 4
    )
      return;
    commitSketch([...corners, point]);
  }

  function readPreset(preset) {
    return {
      ...preset,
      length: presetFields.namedItem("length").valueAsNumber,
      width: presetFields.namedItem("width").valueAsNumber,
    };
  }

  function placeAt(point) {
    if (mode === "draw") {
      addCorner(point);
      return;
    }
    const preset = pendingPreset || (mode === "move" && sketch.preset);
    if (!preset || !presetEditor.reportValidity()) return;
    if (map.getZoom() < PRESET_MIN_ZOOM) {
      map.setView(point, DRAW_ZOOM, { animate: false });
      mapHint.textContent = "The map is zoomed in. Click or tap the pool center, or press Enter.";
      return;
    }
    const next = { ...readPreset(preset), center: point };
    const placing = mode === "place";
    setMode("explore");
    commitPreset(next);
    if (placing && !canResizeOnMap(next)) fitPreset();
    mapHint.textContent = presetHint(next);
  }

  function fitPreset() {
    map.fitBounds(L.latLngBounds(sketch.corners), {
      padding: [24, 24],
      maxZoom: 21,
      animate: false,
    });
  }

  function selectProperty(result) {
    if (
      sketch.corners.length &&
      !window.confirm("Start a new sketch at this address? This will clear your current sketch.")
    )
      return;
    sketch = { corners: [] };
    history.length = 0;
    propertyAddress = result.label;
    if (!propertyMarker) {
      propertyMarker = L.circleMarker(result.point, {
        radius: 6,
        color: "#fff",
        weight: 2,
        fillColor: "#155c91",
        fillOpacity: 1,
        interactive: false,
      }).addTo(map);
    } else {
      propertyMarker.setLatLng(result.point);
    }
    setMode("explore");
    setLayer("satellite");
    map.setView(result.point, result.zoom, { animate: false });
    invalidateSnapshot();
    resultsList.hidden = true;
    setStatus(
      searchStatus,
      `Showing ${result.label}. Choose a starter shape or Draw custom when you’re ready.`,
    );
    actions.draw.focus({ preventScroll: true });
  }

  async function searchAddress(event) {
    event.preventDefault();
    const query = addressInput.value.trim();
    if (!query || searchPending) return;
    const cacheKey = query.toLowerCase();
    resultsList.hidden = true;
    resultsList.replaceChildren();
    searchPending = true;
    searchButton.disabled = true;
    setStatus(searchStatus, "Finding matching addresses…");

    try {
      let matches = searchCache.get(cacheKey);
      if (!matches) {
        const wait = 1000 - (performance.now() - lastSearchTime);
        if (wait > 0) await new Promise((resolve) => window.setTimeout(resolve, wait));
        lastSearchTime = performance.now();
        const params = new URLSearchParams({
          format: "jsonv2",
          limit: "4",
          countrycodes: "us",
          q: query,
        });
        const response = await fetch(`${ADDRESS_SEARCH_URL}?${params}`, {
          headers: { Accept: "application/json" },
          signal: AbortSignal.any([lifecycle.signal, AbortSignal.timeout(12000)]),
        });
        if (!response.ok) throw new Error("Address lookup failed");
        const results = await response.json();
        matches = results.flatMap((result) => {
          const lat = Number(result.lat);
          const lng = Number(result.lon);
          if (!Number.isFinite(lat) || !Number.isFinite(lng) || !result.display_name) return [];
          const rank = result.place_rank ?? 30;
          const zoom = rank >= 28 ? DRAW_ZOOM : rank >= 24 ? 17 : 14;
          return [{ label: result.display_name, point: L.latLng(lat, lng), zoom }];
        });
        searchCache.set(cacheKey, matches);
      }

      if (lifecycle.signal.aborted || query !== addressInput.value.trim()) return;
      if (!matches.length) {
        setStatus(
          searchStatus,
          "No matches. Try just the street and city, or use the map to find your yard.",
          true,
        );
        return;
      }

      for (const match of matches) {
        const item = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.className = "design-result";
        button.textContent = match.label;
        button.addEventListener("click", () => selectProperty(match));
        item.append(button);
        resultsList.append(item);
      }
      resultsList.hidden = false;
      setStatus(searchStatus, "Choose your address to open the satellite view.");
    } catch {
      if (!lifecycle.signal.aborted && query === addressInput.value.trim()) {
        setStatus(
          searchStatus,
          "Address search is unavailable. Try again or zoom to your property manually.",
          true,
        );
      }
    } finally {
      searchPending = false;
      searchButton.disabled = false;
    }
  }

  function renderSketch() {
    const { corners, preset } = sketch;
    const bounds = map.getBounds().pad(-0.02);
    if (!corners.every((corner) => bounds.contains(corner))) {
      throw new Error("Pan or zoom out until the whole sketch is visible, then try again.");
    }
    return drawSnapshot(
      map,
      mapEl,
      darkStreetReady ? darkStreetLayer : layers[activeLayer],
      corners,
      preset && presetDescription(preset),
    );
  }

  async function downloadSnapshot() {
    const capturedRevision = revision;
    exporting = true;
    syncShareControls();
    setStatus(shareStatus, "Preparing your PNG…");
    try {
      const canvas = renderSketch();
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      if (lifecycle.signal.aborted || capturedRevision !== revision) return;
      if (!blob) throw new Error("The image could not be saved. Please try again.");
      downloadBlob(blob, `hogan-pools-sketch-${Date.now()}.png`);
      snapshotDownloaded = true;
      syncShareStatus();
    } catch (error) {
      if (!lifecycle.signal.aborted && capturedRevision === revision) {
        setStatus(shareStatus, error.message, true);
      }
    } finally {
      exporting = false;
      syncShareControls();
    }
  }

  function emailMessage() {
    const value = (field) =>
      designRoot.querySelector(`#design-${field}`).value.trim() || "Not provided";
    return [
      "Hello Hogan Pools,",
      "",
      "I'd like to share a pool sketch and discuss my project.",
      "",
      `Property address or map location: ${propertyAddress || addressInput.value.trim() || "Not provided"}`,
      ...(sketch.preset ? [`Concept: ${presetDescription(sketch.preset)}`] : []),
      `Name: ${value("name")}`,
      `Phone: ${value("phone")}`,
      `Email: ${value("email")}`,
      "",
      "Please see my pool sketch.",
    ].join("\n");
  }

  function openEmailDraft() {
    const subject = encodeURIComponent(SKETCH_SUBJECT);
    const body = encodeURIComponent(emailMessage().replace(/\n/g, "\r\n"));
    setStatus(
      shareStatus,
      snapshotDownloaded
        ? "Attach the downloaded PNG to your draft. If your email app doesn’t open, use Copy email message."
        : "Download the sketch and attach it to your draft. If your email app doesn’t open, use Copy email message.",
    );
    window.location.href = `mailto:${SKETCH_EMAIL}?subject=${subject}&body=${body}`;
  }

  async function shareSketch() {
    const capturedRevision = revision;
    sharing = true;
    syncShareControls();
    try {
      // Encode on click so the share sheet can open within the same user gesture.
      const png = renderSketch().toDataURL("image/png").split(",")[1];
      if (!png) throw new Error("The image could not be prepared. Please try again.");
      const file = new File(
        [Uint8Array.from(atob(png), (byte) => byte.charCodeAt(0))],
        SKETCH_FILENAME,
        {
          type: "image/png",
        },
      );
      if (!navigator.canShare({ files: [file] })) {
        throw new Error(
          "File sharing is unavailable. Download the sketch and attach it to your email draft.",
        );
      }
      await navigator.share({ files: [file], title: SKETCH_SUBJECT, text: emailMessage() });
    } catch (error) {
      if (
        error.name !== "AbortError" &&
        !lifecycle.signal.aborted &&
        capturedRevision === revision
      ) {
        setStatus(
          shareStatus,
          error instanceof DOMException
            ? "Sharing couldn’t open. Download the sketch and attach it to your email draft."
            : error.message,
          true,
        );
      }
    } finally {
      sharing = false;
      syncShareControls();
    }
  }

  async function copyEmailMessage() {
    const body = emailMessage();
    const capturedRevision = revision;
    try {
      await navigator.clipboard.writeText(body);
      if (lifecycle.signal.aborted || capturedRevision !== revision) return;
      messageField.hidden = true;
      setStatus(shareStatus, "Message copied. Paste it into an email and attach the sketch PNG.");
    } catch {
      if (lifecycle.signal.aborted || capturedRevision !== revision) return;
      messageText.value = body;
      messageField.hidden = false;
      messageText.focus();
      messageText.select();
      setStatus(shareStatus, "Copy the selected text into an email and attach the sketch PNG.");
    }
  }

  searchForm.addEventListener("submit", searchAddress);
  addressInput.addEventListener("input", () => {
    resultsList.hidden = true;
    setStatus(
      searchStatus,
      propertyAddress
        ? `Showing ${propertyAddress}.`
        : "Search by address or zoom in manually to find your yard.",
    );
  });
  actions.explore.addEventListener("click", () => setMode("explore"));
  actions.draw.addEventListener("click", () => setMode("draw"));
  actions.undo.addEventListener("click", () => {
    sketch = history.pop();
    setMode(mode === "draw" && !sketch.preset ? "draw" : "explore");
    invalidateSnapshot();
  });
  actions.clear.addEventListener("click", () => {
    setMode(mode === "draw" ? "draw" : "explore");
    commitSketch([]);
  });
  if (presetEditor) {
    presetPicker.hidden = false;
    presetButtons.forEach((button) => {
      const kind = button.dataset.designPreset;
      const silhouette = PRESET_OUTLINES[kind].map(
        ([x, y]) => `${(0.5 + y) * 100}% ${(0.5 + x) * 100}%`,
      );
      button.querySelector(".design-preset-icon").style.clipPath =
        `polygon(${silhouette.join(",")})`;
      button.addEventListener("click", () => {
        pendingPreset = {
          ...(sketch.preset || PRESETS[kind]),
          kind,
          angle: sketch.preset?.angle || 0,
        };
        setMode("place");
        mapEl.focus({ preventScroll: true });
      });
    });
    presetEditor.addEventListener("submit", (event) => event.preventDefault());
    presetEditor.addEventListener("input", (event) => {
      const field = event.target;
      const preset = pendingPreset || sketch.preset;
      if (!preset || !["length", "width"].includes(field.name) || !field.validity.valid) return;
      const next = { ...preset, [field.name]: field.valueAsNumber };
      if (pendingPreset) {
        pendingPreset = next;
        placementPreview.setLatLngs([]);
      } else if (next[field.name] !== preset[field.name]) {
        commitPreset(next, field);
      }
    });
    presetEditor.addEventListener("focusout", (event) => {
      editedField = undefined;
      const preset = pendingPreset || sketch.preset;
      if (preset && event.target.validity && !event.target.validity.valid) {
        event.target.value = preset[event.target.name];
      }
    });
    actions.move.addEventListener("click", () => {
      if (!presetEditor.reportValidity()) return;
      const next = readPreset(sketch.preset);
      setMode("move");
      for (const field of ["length", "width"]) {
        presetFields.namedItem(field).value = next[field];
      }
      mapEl.focus({ preventScroll: true });
    });
    actions["place-center"].addEventListener("click", () => {
      placeAt(map.getCenter());
      if (mode === "explore") actions.move.focus({ preventScroll: true });
    });
    actions["cancel-placement"].addEventListener("click", () => {
      setMode("explore");
      actions.explore.focus({ preventScroll: true });
    });
    actions.rotate.addEventListener("click", () => {
      if (!presetEditor.reportValidity()) return;
      const next = readPreset(sketch.preset);
      commitPreset({ ...next, angle: (next.angle + 90) % 360 });
    });
    actions.fit.addEventListener("click", fitPreset);
  }
  actions["view-street"].addEventListener("click", () => setLayer("street"));
  actions["view-satellite"].addEventListener("click", () => setLayer("satellite"));
  actions["download-snapshot"].addEventListener("click", downloadSnapshot);
  actions["copy-message"].addEventListener("click", copyEmailMessage);
  emailButton?.addEventListener("click", openEmailDraft);
  if (canShareImage) shareButton.addEventListener("click", shareSketch);

  map.on("click", ({ latlng }) => placeAt(latlng));
  map.on("mousemove", ({ latlng }) => {
    const preset = pendingPreset || (mode === "move" && sketch.preset);
    if (preset && map.getZoom() >= PRESET_MIN_ZOOM) {
      const next = readPreset(preset);
      if (["length", "width"].every((field) => presetFields.namedItem(field).validity.valid)) {
        placementPreview.setLatLngs(presetCorners({ ...next, center: latlng }));
      } else {
        placementPreview.setLatLngs([]);
      }
    }
  });
  map.on("mouseout", () => placementPreview.setLatLngs([]));
  mapEl.addEventListener("keydown", (event) => {
    if (event.target !== mapEl || mode === "explore") return;
    if (event.key === "Enter" && !event.repeat) {
      event.preventDefault();
      placeAt(map.getCenter());
    } else if (event.key === "Escape") {
      event.preventDefault();
      setMode("explore");
    }
  });
  map.on("zoomend", () => {
    if (mode === "explore" && sketch.preset && !draggingPreset) {
      redrawHandles();
      mapHint.textContent = presetHint(sketch.preset);
    }
  });
  map.on("movestart resize", () => {
    placementPreview.setLatLngs([]);
    if (snapshotDownloaded || exporting || sharing || !messageField.hidden) invalidateSnapshot();
  });

  searchButton.disabled = false;
  actions.explore.disabled = false;
  actions.draw.disabled = false;
  actions["view-street"].disabled = false;
  actions["view-satellite"].disabled = false;
  showDarkStreet();
}
