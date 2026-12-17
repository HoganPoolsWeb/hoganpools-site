const LEAFLET_CSS_URL = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
const LEAFLET_JS_URL = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
const ADDRESS_SEARCH_URL = "https://nominatim.openstreetmap.org/search";
const DEFAULT_CENTER = [38.627, -90.1994];
const DEFAULT_ZOOM = 11;
const DRAW_ZOOM = 19;
const SKETCH_EMAIL = "anthony@hoganpools.com";
const SKETCH_SUBJECT = "Pool sketch inquiry";
const SKETCH_FILENAME = "hogan-pools-sketch.png";

let leafletLoadPromise;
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

function initRenderViewer(root) {
  const dialog = root.querySelector(".design-render-dialog");
  if (!dialog) return;
  const image = dialog.querySelector("img");
  const view = dialog.querySelector(".design-render-dialog__view");
  const zoom = dialog.querySelector("[data-design-render-zoom]");
  const links = root.querySelectorAll("[data-design-render-link]");
  const preview = root.querySelector(".design-showcase__figure img");
  const controls = root.querySelectorAll("[data-design-render-slides]");
  const slides = [
    [1, preview.alt],
    [4, "View from the lounge chairs across the pool toward the house."],
    [5, "Close-up of the pool's sun shelf with two in-water loungers."],
  ];
  let current = 0;

  controls.forEach((group) => {
    if (dialog.contains(group) && !dialog.showModal) return;
    group.hidden = false;
    group.querySelectorAll("[data-design-render-step]").forEach((button) => {
      button.addEventListener("click", () => {
        const step = Number(button.dataset.designRenderStep);
        current = (current + step + slides.length) % slides.length;
        const [imageNumber, description] = slides[current];
        const asset = `/assets/img-webp/cad-pool-concept-${imageNumber}`;
        const source = `${asset}.webp`;
        preview.src = `${asset}-preview.webp`;
        preview.alt = description;
        links.forEach((link) => {
          link.href = source;
        });
        if (dialog.open) {
          image.src = source;
          image.alt = description;
          view.scrollTo(0, 0);
        }
        controls.forEach((set) => {
          set.querySelector("[data-design-render-position]").textContent =
            `${current + 1} / ${slides.length}`;
        });
      });
    });
  });

  if (!dialog.showModal) return;

  function setActualSize(actualSize) {
    dialog.classList.toggle("is-actual-size", actualSize);
    zoom.setAttribute("aria-pressed", String(actualSize));
    zoom.textContent = actualSize ? "Fit to window" : "Actual size";
    view.scrollTo(0, 0);
  }

  links.forEach((link) => {
    link.addEventListener("click", (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0)
        return;
      event.preventDefault();
      image.src = link.href;
      image.alt = preview.alt;
      dialog.showModal();
      setActualSize(false);
    });
  });
  zoom.addEventListener("click", () =>
    setActualSize(zoom.getAttribute("aria-pressed") === "false"),
  );
}

function ensureLeafletAssets() {
  if (leafletLoadPromise) return leafletLoadPromise;

  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = LEAFLET_CSS_URL;
  const stylesReady = new Promise((resolve, reject) => {
    link.onload = resolve;
    link.onerror = reject;
  });
  document.head.appendChild(link);

  const scriptReady = window.L
    ? Promise.resolve()
    : new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = LEAFLET_JS_URL;
        script.onload = resolve;
        script.onerror = reject;
        document.head.appendChild(script);
      });

  leafletLoadPromise = Promise.all([stylesReady, scriptReady]);
  return leafletLoadPromise;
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

function drawSnapshot(map, mapEl, layer, corners) {
  const frame = mapEl.getBoundingClientRect();
  const credits = document.createElement("div");
  credits.innerHTML = layer.getAttribution();
  const attribution = credits.textContent;
  const scale = Math.min(2, window.devicePixelRatio || 1);
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  ctx.font = "12px sans-serif";
  const creditLines = [];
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
  initRenderViewer(designRoot);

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
  const map = L.map(mapEl, { scrollWheelZoom: false }).setView(DEFAULT_CENTER, DEFAULT_ZOOM);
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
      map.remove();
    },
    { once: true },
  );

  let activeLayer = "street";
  let isDrawing = false;
  let propertyAddress = "";
  let propertyMarker;
  let corners = [];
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
  const handles = L.layerGroup().addTo(map);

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
    const incomplete = corners.length < 3;
    actions["download-snapshot"].disabled = incomplete || exporting;
    actions["copy-message"].disabled = incomplete;
    if (emailButton) emailButton.disabled = incomplete;
    if (shareButton) shareButton.disabled = incomplete || sharing || exporting;
  }

  function invalidateSnapshot() {
    revision += 1;
    snapshotDownloaded = false;
    messageField.hidden = true;
    syncShareControls();
    const remaining = 3 - corners.length;
    const message =
      remaining > 0
        ? `Add ${remaining} more ${remaining === 1 ? "corner" : "corners"} to download a sketch.`
        : "Your sketch is ready to download.";
    if (shareStatus.textContent !== message) setStatus(shareStatus, message);
  }

  function setLayer(next) {
    if (next === activeLayer) return;
    map.removeLayer(layers[activeLayer]);
    layers[next].addTo(map);
    activeLayer = next;
    setPressed(actions["view-street"], next === "street");
    setPressed(actions["view-satellite"], next === "satellite");
    invalidateSnapshot();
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

  function redrawSketch() {
    updateOutline(corners);
    handles.clearLayers();
    corners.forEach((point, index) => {
      const marker = L.marker(point, {
        draggable: isDrawing,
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

    sketchStatus.textContent = corners.length
      ? `${corners.length} ${corners.length === 1 ? "corner" : "corners"} placed`
      : "No corners placed";
    actions.undo.disabled = !history.length;
    actions.clear.disabled = !corners.length;
  }

  function commitSketch(nextCorners) {
    history.push(corners);
    corners = nextCorners;
    redrawSketch();
    invalidateSnapshot();
  }

  function setDrawing(next) {
    isDrawing = next;
    setPressed(actions.draw, next);
    setPressed(actions.explore, !next);
    mapEl.classList.toggle("is-drawing", next);
    if (next) map.doubleClickZoom.disable();
    else map.doubleClickZoom.enable();
    mapHint.textContent = next
      ? "Click or tap to place at least 3 corners. Drag a corner to adjust it. With the map focused, arrow keys pan and Enter places a corner."
      : "Pan or zoom to find your yard, then select Draw pool.";
    redrawSketch();
  }

  function addCorner(point) {
    const previous = corners.at(-1);
    if (
      previous &&
      map.latLngToContainerPoint(previous).distanceTo(map.latLngToContainerPoint(point)) < 4
    )
      return;
    commitSketch([...corners, point]);
  }

  function selectProperty(result) {
    if (
      corners.length &&
      !window.confirm("Start a new sketch at this address? This will clear your current sketch.")
    )
      return;
    corners = [];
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
    setDrawing(false);
    setLayer("satellite");
    map.setView(result.point, result.zoom, { animate: false });
    invalidateSnapshot();
    resultsList.hidden = true;
    setStatus(searchStatus, `Showing ${result.label}. Switch to Draw pool when you’re ready.`);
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
    const bounds = map.getBounds().pad(-0.02);
    if (!corners.every((corner) => bounds.contains(corner))) {
      throw new Error("Pan or zoom out until the whole sketch is visible, then try again.");
    }
    return drawSnapshot(map, mapEl, layers[activeLayer], corners);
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
      setStatus(shareStatus, "Sketch downloaded. Open your email draft and attach the PNG.");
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
  actions.explore.addEventListener("click", () => setDrawing(false));
  actions.draw.addEventListener("click", () => setDrawing(true));
  actions.undo.addEventListener("click", () => {
    corners = history.pop();
    redrawSketch();
    invalidateSnapshot();
  });
  actions.clear.addEventListener("click", () => commitSketch([]));
  actions["view-street"].addEventListener("click", () => setLayer("street"));
  actions["view-satellite"].addEventListener("click", () => setLayer("satellite"));
  actions["download-snapshot"].addEventListener("click", downloadSnapshot);
  actions["copy-message"].addEventListener("click", copyEmailMessage);
  emailButton?.addEventListener("click", openEmailDraft);
  if (canShareImage) shareButton.addEventListener("click", shareSketch);

  map.on("click", ({ latlng }) => {
    if (isDrawing) addCorner(latlng);
  });
  mapEl.addEventListener("keydown", (event) => {
    if (isDrawing && event.target === mapEl && event.key === "Enter" && !event.repeat) {
      event.preventDefault();
      addCorner(map.getCenter());
    }
  });
  map.on("movestart resize", () => {
    if (snapshotDownloaded || exporting || sharing || !messageField.hidden) invalidateSnapshot();
  });

  searchButton.disabled = false;
  actions.explore.disabled = false;
  actions.draw.disabled = false;
  actions["view-street"].disabled = false;
  actions["view-satellite"].disabled = false;
}
