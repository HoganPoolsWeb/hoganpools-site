// Keep the URL map in the same order as the main navigation.
const ROUTE_PATHS = {
  home: "/",
  process: "/our-process/",
  replastering: "/pool-replastering/",
  gallery: "/gallery/",
  design: "/design/",
  styling: "/styling/",
  about: "/about-us/",
  faq: "/faq/",
  financing: "/financing/",
  careers: "/careers/",
};

export const ROUTE_ORDER = Object.keys(ROUTE_PATHS);
const PATH_ROUTES = new Map(Object.entries(ROUTE_PATHS).map(([route, path]) => [path, route]));

function normalizePath(pathname = "/") {
  const base = pathname.trim() || "/";
  return base.endsWith("/") ? base : `${base}/`;
}

export function routeToPath(route) {
  return ROUTE_PATHS[route] || "/";
}

export function getNextRoute(current, direction) {
  const index = ROUTE_ORDER.indexOf(current);
  if (index === -1) return null;
  return ROUTE_ORDER[(index + direction + ROUTE_ORDER.length) % ROUTE_ORDER.length];
}

export function getRouteDirection(from, to) {
  return ROUTE_ORDER.indexOf(to) < ROUTE_ORDER.indexOf(from) ? "left" : "right";
}

export function getRouteFromHref(href) {
  try {
    const url = new URL(href, window.location.origin);
    if (url.origin !== window.location.origin) return null;
    return PATH_ROUTES.get(normalizePath(url.pathname)) || null;
  } catch {
    return null;
  }
}

export function isStageArrow(event) {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false;
  if (document.body.matches(".lightbox-open, .mobile-menu-open")) return false;
  return !event.target?.closest?.(
    "input, textarea, select, [contenteditable], dialog, #design-map, .process-row__slideshow",
  );
}

export function getRouteFromLocation() {
  const hash = (location.hash || "").replace(/^#/, "");
  if (ROUTE_ORDER.includes(hash)) return hash;

  const byPath = PATH_ROUTES.get(normalizePath(location.pathname));
  if (byPath) return byPath;

  return "home";
}

function parseRouteDocument(html) {
  const parser = new DOMParser();
  return parser.parseFromString(html, "text/html");
}

function getRouteContentRoot(doc) {
  return doc.getElementById("app") || doc.querySelector(".stage__content");
}

function getMetaContent(doc, selector) {
  return doc.querySelector(selector)?.getAttribute("content") || "";
}

function getRouteSeo(doc, fallbackUrl) {
  return {
    title: doc.title || "",
    description: getMetaContent(doc, 'meta[name="description"]'),
    robots: getMetaContent(doc, 'meta[name="robots"]'),
    canonical: doc.querySelector('link[rel="canonical"]')?.getAttribute("href") || fallbackUrl,
    ogType: getMetaContent(doc, 'meta[property="og:type"]'),
    ogSiteName: getMetaContent(doc, 'meta[property="og:site_name"]'),
    ogTitle: getMetaContent(doc, 'meta[property="og:title"]'),
    ogDescription: getMetaContent(doc, 'meta[property="og:description"]'),
    ogUrl: getMetaContent(doc, 'meta[property="og:url"]'),
    ogImage: getMetaContent(doc, 'meta[property="og:image"]'),
    twitterCard: getMetaContent(doc, 'meta[name="twitter:card"]'),
    twitterTitle: getMetaContent(doc, 'meta[name="twitter:title"]'),
    twitterDescription: getMetaContent(doc, 'meta[name="twitter:description"]'),
    twitterImage: getMetaContent(doc, 'meta[name="twitter:image"]'),
    jsonLd: Array.from(doc.querySelectorAll('script[type="application/ld+json"]')).map(
      (script) => script.textContent || "",
    ),
  };
}

function getRouteShell(doc, contentRoot) {
  return {
    bodyClassName: doc.body?.className || "",
    stageClassName: doc.querySelector(".stage")?.className || "",
    contentClassName: contentRoot?.className || "",
  };
}

let designModule;
let designImport;

export function initRouteDesign(root = document) {
  const design = root.querySelector("[data-design-root]");
  if (!design) return;
  designImport ??= import("./design-tool.js?v=20").then((module) => (designModule = module));
  designImport.then((module) => {
    if (design.isConnected) module.initDesignTool(design);
  });
}

export async function loadRoute(route, mountEl, options = {}) {
  const url = routeToPath(route);
  const targetEl = mountEl || document.getElementById("app");

  // The server already rendered this route: reuse it rather than refetching and rebuilding it,
  // which would also restart (and re-download) any media inside it.
  if (options.useCurrentDocument) {
    return {
      html: null,
      url,
      seo: getRouteSeo(document, url),
      shell: getRouteShell(document, targetEl),
    };
  }

  const res = await fetch(url, { cache: "no-store" });
  designModule?.cleanupDesignTool(targetEl?.querySelector("[data-design-root]"));
  if (!res.ok) {
    if (targetEl) {
      targetEl.innerHTML = `<div class="container"><h1>Not found</h1><p>Missing: ${url}</p></div>`;
    }
    return null;
  }

  const html = await res.text();
  const doc = parseRouteDocument(html);
  const contentRoot = getRouteContentRoot(doc);
  if (!contentRoot) {
    if (targetEl) {
      targetEl.innerHTML = `<div class="container"><h1>Not found</h1><p>Missing route content for: ${url}</p></div>`;
    }
    return null;
  }

  contentRoot.querySelectorAll("script").forEach((script) => script.remove());

  if (targetEl) {
    targetEl.innerHTML = contentRoot.innerHTML;
    initRouteDesign(targetEl);
  }

  return {
    html,
    url,
    seo: getRouteSeo(doc, url),
    shell: getRouteShell(doc, contentRoot),
  };
}
