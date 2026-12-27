import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import {
  MapContainer,
  TileLayer,
  CircleMarker,
  Circle,
  Marker,
  Popup,
  useMap,
  useMapEvents,
} from "react-leaflet";
import {
  Search,
  MapPin,
  Phone,
  Globe,
  LogOut,
  Kanban,
  BarChart3,
  Map as MapIcon,
  Crosshair,
  X,
  DownloadCloud,
  Navigation,
  ArrowUpRight,
} from "lucide-react";
import { api } from "./api/client";
import LeadDrawer from "./components/LeadDrawer";
import PipelineBoard from "./components/PipelineBoard";
import AnalyticsView from "./components/AnalyticsView";
import FetchLeadsModal from "./components/FetchLeadsModal";

const TABS = [
  { id: "discover", label: "Discover", icon: MapIcon },
  { id: "pipeline", label: "Pipeline", icon: Kanban },
  { id: "analytics", label: "Analytics", icon: BarChart3 },
];

const RADIUS_OPTIONS = [0.5, 1, 2, 3, 5, 10];

const DEFAULT_LOCALITY_BOUNDS = {
  Indiranagar: { bbox: [12.96, 77.625, 12.985, 77.655], center: [12.9725, 77.64] },
  Koramangala: { bbox: [12.92, 77.605, 12.948, 77.64], center: [12.934, 77.6225] },
  "HSR Layout": { bbox: [12.9, 77.625, 12.925, 77.66], center: [12.9125, 77.6425] },
  Whitefield: { bbox: [12.955, 77.72, 12.995, 77.765], center: [12.975, 77.7425] },
  Jayanagar: { bbox: [12.915, 77.575, 12.945, 77.6], center: [12.93, 77.5875] },
  Hebbal: { bbox: [13.02, 77.58, 13.055, 77.615], center: [13.0375, 77.5975] },
  Malleshwaram: { bbox: [12.988, 77.558, 13.015, 77.584], center: [13.0015, 77.571] },
  "BTM Layout": { bbox: [12.903, 77.596, 12.926, 77.624], center: [12.9145, 77.61] },
  "JP Nagar": { bbox: [12.885, 77.57, 12.915, 77.602], center: [12.9, 77.586] },
  "MG Road / CBD": { bbox: [12.963, 77.59, 12.986, 77.62], center: [12.9745, 77.605] },
  Marathahalli: { bbox: [12.945, 77.68, 12.973, 77.716], center: [12.959, 77.698] },
  Bellandur: { bbox: [12.912, 77.658, 12.942, 77.695], center: [12.927, 77.6765] },
  Rajajinagar: { bbox: [12.98, 77.54, 13.01, 77.565], center: [12.995, 77.5525] },
  Yelahanka: { bbox: [13.08, 77.575, 13.12, 77.62], center: [13.1, 77.5975] },
};

const DEFAULT_LOCALITIES = Object.keys(DEFAULT_LOCALITY_BOUNDS);

const DEFAULT_CATEGORIES = [
  "gyms",
  "clinics",
  "dentists",
  "cafes",
  "salons",
  "pharmacies",
  "restaurants",
];

const getScoreStyle = (score) => {
  if (score >= 60) {
    return {
      hex: "#10b981",
      stroke: "#6ee7b7",
      badge: "bg-emerald-500/15 text-emerald-300 border-emerald-500/35",
      bar: "bg-emerald-400",
    };
  }
  if (score >= 30) {
    return {
      hex: "#f59e0b",
      stroke: "#fcd34d",
      badge: "bg-amber-500/15 text-amber-300 border-amber-500/35",
      bar: "bg-amber-400",
    };
  }
  return {
    hex: "#ef4444",
    stroke: "#fca5a5",
    badge: "bg-rose-500/15 text-rose-300 border-rose-500/35",
    bar: "bg-rose-400",
  };
};

const areaPinIcon = L.divIcon({
  className: "area-search-pin",
  html: `<svg width="30" height="38" viewBox="0 0 24 30" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter: drop-shadow(0 4px 10px rgba(0,0,0,0.65));">
    <path d="M12 1C5.925 1 1 5.925 1 12c0 7.7 11 16.5 11 16.5S23 19.7 23 12C23 5.925 18.075 1 12 1z" fill="#f43f5e" stroke="#ffffff" stroke-width="1.8"/>
    <circle cx="12" cy="11.5" r="4.2" fill="#ffffff"/>
  </svg>`,
  iconSize: [30, 38],
  iconAnchor: [15, 38],
  popupAnchor: [0, -36],
});

function computeLeadsBounds(list) {
  if (!list.length) return null;
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const l of list) {
    if (l.latitude < minLat) minLat = l.latitude;
    if (l.latitude > maxLat) maxLat = l.latitude;
    if (l.longitude < minLng) minLng = l.longitude;
    if (l.longitude > maxLng) maxLng = l.longitude;
  }
  return [minLat, minLng, maxLat, maxLng];
}

function MapClickHandler({ enabled, onMapClick }) {
  useMapEvents({
    click(e) {
      if (!enabled) return;
      if (e.originalEvent?.target?.closest?.(".leaflet-popup")) return;
      onMapClick(e.latlng);
    },
  });
  return null;
}

function MapViewportController({ target }) {
  const map = useMap();

  useEffect(() => {
    if (!target) return;
    if (Array.isArray(target.bbox) && target.bbox.length === 4) {
      const [south, west, north, east] = target.bbox;
      if (south !== north || west !== east) {
        map.flyToBounds(
          [
            [south, west],
            [north, east],
          ],
          { padding: [44, 44], maxZoom: 15, duration: 0.85 }
        );
      } else {
        map.flyTo([south, west], target.zoom || 15, { duration: 0.85 });
      }
    } else if (typeof target.lat === "number" && typeof target.lng === "number") {
      map.flyTo([target.lat, target.lng], target.zoom || 15, { duration: 0.85 });
    }
  }, [target, map]);

  return null;
}

function AreaSearchPin({ pin, radiusKm, onSearchNearby, onFetchNearby, onClear }) {
  const markerRef = useRef(null);

  useEffect(() => {
    if (!pin) return;
    const timer = setTimeout(() => {
      markerRef.current?.openPopup();
    }, 350);
    return () => clearTimeout(timer);
  }, [pin]);

  if (!pin) return null;

  return (
    <Marker ref={markerRef} position={[pin.lat, pin.lng]} icon={areaPinIcon}>
      <Popup>
        <div className="text-slate-100 space-y-2 min-w-[200px]">
          <div>
            <strong className="block text-sm font-semibold leading-tight text-white">
              {pin.name}
            </strong>
            <div className="text-[11px] text-slate-400 leading-snug mt-0.5">
              {pin.display_name}
            </div>
            <div className="text-[10px] font-mono text-slate-500 mt-1">
              {pin.lat.toFixed(5)}, {pin.lng.toFixed(5)}
            </div>
          </div>
          <div className="flex flex-col gap-1.5 pt-1">
            <button
              onClick={(e) => {
                e.stopPropagation();
                onSearchNearby(pin);
              }}
              className="w-full px-2.5 py-1.5 rounded-lg bg-sky-500 text-slate-950 text-xs font-semibold hover:bg-sky-400 transition"
            >
              Find leads within {radiusKm} km
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                onFetchNearby(pin);
              }}
              className="w-full px-2.5 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-xs font-medium hover:bg-emerald-500/30 transition"
            >
              Fetch fresh leads in {radiusKm} km
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                onClear();
              }}
              className="w-full px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 text-[11px] hover:bg-slate-700 transition"
            >
              Clear pin
            </button>
          </div>
        </div>
      </Popup>
    </Marker>
  );
}

export default function App() {
  const [token, setToken] = useState(localStorage.getItem("access_token"));
  const [username, setUsername] = useState("Taurez");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");

  const [activeTab, setActiveTab] = useState("discover");
  const [leads, setLeads] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const [search, setSearch] = useState("");
  const [locality, setLocality] = useState("");
  const [category, setCategory] = useState("");
  const [scoreTier, setScoreTier] = useState("all");
  const [refreshTick, setRefreshTick] = useState(0);
  const [loading, setLoading] = useState(false);
  const [selectedLeadId, setSelectedLeadId] = useState(null);

  const hasAutoFittedRef = useRef(false);

  // Dynamic options + ingestion modal
  const [availableLocalities, setAvailableLocalities] = useState(DEFAULT_LOCALITIES);
  const [localityBounds, setLocalityBounds] = useState(DEFAULT_LOCALITY_BOUNDS);
  const [availableCategories, setAvailableCategories] = useState(DEFAULT_CATEGORIES);
  const [showFetchModal, setShowFetchModal] = useState(false);
  const [fetchModalMode, setFetchModalMode] = useState("locality");

  // Map navigation & geocoded area pin state
  const [mapTarget, setMapTarget] = useState(null);
  const [areaPin, setAreaPin] = useState(null);
  const [geocodeResults, setGeocodeResults] = useState([]);
  const [locatingArea, setLocatingArea] = useState(false);
  const [areaNotice, setAreaNotice] = useState("");

  // PostGIS radius search state
  const [radiusMode, setRadiusMode] = useState(false);
  const [radiusCenter, setRadiusCenter] = useState(null);
  const [radiusLabel, setRadiusLabel] = useState("");
  const [radiusKm, setRadiusKm] = useState(2);
  const [radiusError, setRadiusError] = useState("");

  const openFetchModal = (mode) => {
    setFetchModalMode(mode);
    setShowFetchModal(true);
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setAuthError("");
    try {
      const res = await api.post("/auth/login/", { username, password });
      localStorage.setItem("access_token", res.data.access);
      setToken(res.data.access);
    } catch {
      setAuthError("Invalid username or password.");
    }
  };

  const handleLogout = () => {
    localStorage.removeItem("access_token");
    setToken(null);
    setLeads([]);
    setTotalCount(0);
    setCurrentPage(1);
    setHasMore(false);
    setScoreTier("all");
    setSelectedLeadId(null);
    setShowFetchModal(false);
    setMapTarget(null);
    setAreaPin(null);
    setGeocodeResults([]);
    setAreaNotice("");
    setRadiusMode(false);
    setRadiusCenter(null);
    setRadiusLabel("");
    setRadiusError("");
    hasAutoFittedRef.current = false;
    setActiveTab("discover");
  };

  useEffect(() => {
    if (!token) return;
    api
      .get("/locations/ingestion-options/")
      .then((res) => {
        if (res.data?.localities?.length) setAvailableLocalities(res.data.localities);
        if (res.data?.locality_bounds) setLocalityBounds(res.data.locality_bounds);
        if (res.data?.categories?.length) setAvailableCategories(res.data.categories);
      })
      .catch(() => {});
  }, [token]);

  const fetchLeads = async (searchOverride = search, pageNum = 1, append = false) => {
    if (!token) return [];
    if (append) {
      setLoadingMore(true);
    } else {
      setLoading(true);
      setRadiusMode(false);
      setRadiusCenter(null);
      setRadiusLabel("");
      setRadiusError("");
      setScoreTier("all");
    }

    try {
      const params = { page: pageNum };
      if (searchOverride) params.search = searchOverride;
      if (locality) params.locality = locality;
      if (category) params["business__category"] = category;

      const res = await api.get("/locations/", { params });
      const list = res.data.results || res.data;

      if (append) {
        setLeads((prev) => {
          const seen = new Set(prev.map((item) => item.id));
          return [...prev, ...list.filter((item) => !seen.has(item.id))];
        });
      } else {
        setLeads(list);
        if (!hasAutoFittedRef.current && list.length > 0) {
          const bounds = computeLeadsBounds(list);
          if (bounds) {
            hasAutoFittedRef.current = true;
            setMapTarget({ bbox: bounds, ts: Date.now() });
          }
        }
      }

      setCurrentPage(pageNum);
      setHasMore(Boolean(res.data.next));
      setTotalCount(
        typeof res.data.count === "number" ? res.data.count : list.length
      );
      return list;
    } catch (err) {
      console.error("Failed to fetch leads:", err);
      return [];
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  const fetchNearby = async (center, km = radiusKm, categoryOverride = category) => {
    if (!token || !center) return;
    setLoading(true);
    setRadiusError("");
    setHasMore(false);
    setCurrentPage(1);
    setScoreTier("all");
    try {
      const params = {
        lat: center.lat,
        lng: center.lng,
        radius_km: km,
      };
      if (categoryOverride) params.category = categoryOverride;

      const res = await api.get("/locations/nearby/", { params });
      const list = res.data.results || [];
      setLeads(list);
      setTotalCount(typeof res.data.count === "number" ? res.data.count : list.length);
    } catch (err) {
      console.error("Nearby search failed:", err);
      setLeads([]);
      setTotalCount(0);
      setRadiusError(
        err.response?.data?.error ||
          err.response?.data?.detail ||
          `PostGIS radius search failed (HTTP ${err.response?.status || "network"}). Check backend logs.`
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!token) return;
    if (radiusMode && radiusCenter) {
      fetchNearby(radiusCenter, radiusKm, category);
    } else {
      fetchLeads();
    }
  }, [token, locality, category, refreshTick]);

  const scoreCounts = useMemo(() => {
    let hot = 0;
    let warm = 0;
    let low = 0;
    for (const l of leads) {
      if (l.lead_score >= 60) hot += 1;
      else if (l.lead_score >= 30) warm += 1;
      else low += 1;
    }
    return { all: leads.length, hot, warm, low };
  }, [leads]);

  const visibleLeads = useMemo(() => {
    if (scoreTier === "hot") return leads.filter((l) => l.lead_score >= 60);
    if (scoreTier === "warm") {
      return leads.filter((l) => l.lead_score >= 30 && l.lead_score < 60);
    }
    if (scoreTier === "low") return leads.filter((l) => l.lead_score < 30);
    return leads;
  }, [leads, scoreTier]);

  const focusAreaResult = (result) => {
    const ts = Date.now();
    setAreaPin({ ...result, ts });
    setMapTarget({
      lat: result.lat,
      lng: result.lng,
      bbox: result.bbox || null,
      zoom: 15,
      ts,
    });
  };

  const clearAreaPin = () => {
    setAreaPin(null);
    setGeocodeResults([]);
    setAreaNotice("");
  };

  const findLocalMatch = (query) => {
    const stripped = query
      .toLowerCase()
      .replace(/,?\s*\b(bengaluru|bangalore|karnataka|india)\b/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^,+|,+$/g, "");
    if (!stripped) return null;

    for (const [name, info] of Object.entries(localityBounds)) {
      const aliases = new Set([
        name.toLowerCase(),
        ...name.toLowerCase().split("/").map((p) => p.trim()),
      ]);
      if (aliases.has(stripped)) {
        return {
          name,
          display_name: `${name}, Bengaluru, Karnataka, India`,
          lat: info.center[0],
          lng: info.center[1],
          bbox: info.bbox,
          source: "local",
        };
      }
    }
    return null;
  };

  const locateArea = async (rawQuery) => {
    const trimmed = (rawQuery || "").trim();
    if (trimmed.length < 2) {
      setAreaNotice("Enter at least 2 characters to locate an area.");
      return;
    }

    setAreaNotice("");
    setGeocodeResults([]);

    const localHit = findLocalMatch(trimmed);
    if (localHit) {
      focusAreaResult(localHit);
      return;
    }

    setLocatingArea(true);
    try {
      const res = await api.get("/locations/geocode/", { params: { q: trimmed } });
      const results = res.data?.results || [];
      if (!results.length) {
        setAreaPin(null);
        setAreaNotice(`Could not find "${trimmed}" in Bengaluru.`);
        return;
      }
      setGeocodeResults(results);
      focusAreaResult(results[0]);
    } catch (err) {
      setAreaNotice(
        err.response?.data?.error || "Area lookup failed. Check backend logs."
      );
    } finally {
      setLocatingArea(false);
    }
  };

  const handleSearchSubmit = async () => {
    const trimmed = search.trim();
    setAreaNotice("");
    setGeocodeResults([]);

    const list = await fetchLeads(trimmed, 1, false);

    if (!trimmed) {
      setAreaPin(null);
      const bounds = computeLeadsBounds(list);
      if (bounds) setMapTarget({ bbox: bounds, ts: Date.now() });
      return;
    }

    const isPhoneLike =
      /\d/.test(trimmed) && trimmed.replace(/\D/g, "").length >= 5;
    if (isPhoneLike) {
      const bounds = computeLeadsBounds(list);
      if (bounds) setMapTarget({ bbox: bounds, ts: Date.now() });
      return;
    }

    const localHit = findLocalMatch(trimmed);
    if (localHit) {
      focusAreaResult(localHit);
      return;
    }

    if (list.length > 0) {
      setAreaPin(null);
      const bounds = computeLeadsBounds(list);
      if (bounds) setMapTarget({ bbox: bounds, ts: Date.now() });
      return;
    }

    await locateArea(trimmed);
  };

  const handleFitPins = () => {
    const targetList = visibleLeads.length ? visibleLeads : leads;
    const bounds = computeLeadsBounds(targetList);
    if (bounds) {
      setMapTarget({ bbox: bounds, ts: Date.now() });
    } else {
      setMapTarget({ lat: 12.9716, lng: 77.5946, zoom: 12, ts: Date.now() });
    }
  };

  const handleLocalitySelect = (newLoc) => {
    setRadiusMode(false);
    setRadiusCenter(null);
    setRadiusLabel("");
    setLocality(newLoc);
    clearAreaPin();
    if (newLoc && localityBounds[newLoc]) {
      const info = localityBounds[newLoc];
      setMapTarget({
        lat: info.center[0],
        lng: info.center[1],
        bbox: info.bbox,
        ts: Date.now(),
      });
    }
  };

  const handleSearchNearbyFromPin = (pin) => {
    const center = { lat: pin.lat, lng: pin.lng };
    setRadiusMode(true);
    setRadiusCenter(center);
    setRadiusLabel(pin.name || "");
    setMapTarget({
      lat: pin.lat,
      lng: pin.lng,
      zoom: radiusKm >= 5 ? 12 : 14,
      ts: Date.now(),
    });
    fetchNearby(center, radiusKm, category);
  };

  const handleFetchNearbyFromPin = (pin) => {
    const center = { lat: pin.lat, lng: pin.lng };
    setRadiusMode(true);
    setRadiusCenter(center);
    setRadiusLabel(pin.name || "");
    setMapTarget({
      lat: pin.lat,
      lng: pin.lng,
      zoom: radiusKm >= 5 ? 12 : 14,
      ts: Date.now(),
    });
    openFetchModal("radius");
  };

  const handleMapClick = (latlng) => {
    const center = { lat: latlng.lat, lng: latlng.lng };
    setRadiusCenter(center);
    setRadiusLabel("");
    fetchNearby(center, radiusKm, category);
  };

  const handleRadiusChange = (newKm) => {
    const km = Number(newKm);
    setRadiusKm(km);
    if (radiusCenter) {
      fetchNearby(radiusCenter, km, category);
    }
  };

  const toggleRadiusMode = () => {
    if (radiusMode) {
      fetchLeads(search, 1, false);
    } else {
      setRadiusMode(true);
      setRadiusError("");
    }
  };

  const handleClearSearch = () => {
    setSearch("");
    clearAreaPin();
    fetchLeads("", 1, false);
  };

  const handleIngestComplete = (payload) => {
    if (payload?.mode === "radius" && payload.center) {
      const center = { lat: payload.center.lat, lng: payload.center.lng };
      const km = Number(payload.radiusKm) || radiusKm;
      const nextCat =
        payload.category && payload.category !== "ALL" ? payload.category : "";
      setRadiusMode(true);
      setRadiusCenter(center);
      setRadiusKm(km);
      setCategory(nextCat);
      setMapTarget({
        lat: center.lat,
        lng: center.lng,
        zoom: km >= 5 ? 12 : 14,
        ts: Date.now(),
      });
      setRefreshTick((t) => t + 1);
      setActiveTab("discover");
      return;
    }

    const nextLoc =
      payload?.locality && payload.locality !== "ALL" ? payload.locality : "";
    setRadiusMode(false);
    setRadiusCenter(null);
    setRadiusLabel("");
    setLocality(nextLoc);
    setCategory(payload?.category || "");
    setSearch("");
    clearAreaPin();
    if (nextLoc && localityBounds[nextLoc]) {
      const info = localityBounds[nextLoc];
      setMapTarget({
        lat: info.center[0],
        lng: info.center[1],
        bbox: info.bbox,
        ts: Date.now(),
      });
    }
    setRefreshTick((t) => t + 1);
    setActiveTab("discover");
  };

  const handleLeadUpdated = (updated) => {
    setLeads((prev) =>
      prev.map((item) =>
        item.id === updated.id
          ? {
              ...item,
              phone: updated.phone,
              website: updated.website,
              lead_score: updated.lead_score,
              max_potential_score: updated.max_potential_score,
              data_completeness_pct: updated.data_completeness_pct,
              verification_status: updated.verification_status,
              pipeline_stage: updated.pipeline_stage,
            }
          : item
      )
    );
  };

  const handleStageUpdated = (locationId, newStage) => {
    setLeads((prev) =>
      prev.map((item) =>
        item.id === locationId ? { ...item, pipeline_stage: newStage } : item
      )
    );
  };

  if (!token) {
    return (
      <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_#0f2922_0%,_#020617_60%)] flex items-center justify-center p-4">
        <form
          onSubmit={handleLogin}
          className="bg-slate-900/90 backdrop-blur border border-slate-800 p-8 rounded-2xl w-full max-w-sm space-y-5 shadow-2xl"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
              <MapPin className="text-emerald-400 w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white tracking-tight">
                ProspectMap
              </h1>
              <p className="text-xs text-slate-400">
                B2B Geospatial Lead Intelligence
              </p>
            </div>
          </div>

          {authError && (
            <p className="text-xs text-rose-300 bg-rose-950/50 border border-rose-900/70 px-3 py-2 rounded-lg">
              {authError}
            </p>
          )}

          <div className="space-y-3">
            <input
              type="text"
              placeholder="Username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full h-10 px-3.5 rounded-lg bg-slate-950/70 text-sm text-white border border-slate-800 focus:outline-none focus:border-emerald-500/60 focus:ring-1 focus:ring-emerald-500/30"
            />
            <input
              type="password"
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full h-10 px-3.5 rounded-lg bg-slate-950/70 text-sm text-white border border-slate-800 focus:outline-none focus:border-emerald-500/60 focus:ring-1 focus:ring-emerald-500/30"
            />
          </div>

          <button
            type="submit"
            className="w-full h-10 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-semibold transition shadow-lg shadow-emerald-500/15"
          >
            Sign In
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden bg-slate-950 text-slate-100 flex flex-col">
      {/* Top Navbar */}
      <header className="shrink-0 border-b border-slate-800/80 px-5 py-2.5 flex flex-wrap items-center justify-between gap-3 bg-slate-950/95 backdrop-blur">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
            <MapPin className="text-emerald-400 w-4 h-4" />
          </div>
          <span className="font-bold text-base tracking-tight text-white">
            ProspectMap
          </span>
          <span className="text-[11px] font-medium bg-slate-800/90 text-slate-300 border border-slate-700/70 px-2.5 py-0.5 rounded-full tabular-nums">
            {totalCount.toLocaleString("en-IN")} leads
          </span>
        </div>

        <nav className="flex items-center gap-1 bg-slate-900 p-1 rounded-xl border border-slate-800">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium transition ${
                activeTab === id
                  ? "bg-emerald-500 text-slate-950 shadow-sm"
                  : "text-slate-400 hover:text-white hover:bg-slate-800/60"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <button
            onClick={() => openFetchModal(radiusCenter ? "radius" : "locality")}
            className="flex items-center gap-1.5 h-8 px-3 rounded-lg bg-emerald-500/12 hover:bg-emerald-500/20 border border-emerald-500/35 text-xs font-medium text-emerald-300 transition"
          >
            <DownloadCloud className="w-3.5 h-3.5" />
            Fetch Leads
          </button>
          <button
            onClick={handleLogout}
            className="flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs text-slate-400 hover:text-white hover:bg-slate-900 transition"
          >
            <LogOut className="w-3.5 h-3.5" /> Logout
          </button>
        </div>
      </header>

      {activeTab === "discover" && (
        <>
          {/* Filter Bar */}
          <div className="shrink-0 px-5 py-2.5 border-b border-slate-800/80 bg-slate-900/50 space-y-2">
            <div className="flex flex-wrap gap-2 items-center">
              <div className="relative flex-1 min-w-[230px]">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Search business, phone, or area (e.g. Electronic City)..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleSearchSubmit()}
                  className="w-full h-9 pl-9 pr-8 rounded-lg bg-slate-950/70 border border-slate-800 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/60 focus:ring-1 focus:ring-emerald-500/25 transition"
                />
                {search && (
                  <button
                    type="button"
                    onClick={handleClearSearch}
                    className="absolute right-2.5 top-2.5 text-slate-500 hover:text-white"
                    aria-label="Clear search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <select
                value={locality}
                onChange={(e) => handleLocalitySelect(e.target.value)}
                className="h-9 px-3 rounded-lg bg-slate-950/70 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-emerald-500/60"
              >
                <option value="">All Localities</option>
                {availableLocalities.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>

              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="h-9 px-3 rounded-lg bg-slate-950/70 border border-slate-800 text-xs text-slate-200 capitalize focus:outline-none focus:border-emerald-500/60"
              >
                <option value="">All Categories</option>
                {availableCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              <button
                onClick={handleSearchSubmit}
                className="h-9 px-4 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs transition"
              >
                Apply
              </button>

              <button
                type="button"
                onClick={() => locateArea(search)}
                disabled={locatingArea}
                className="flex items-center gap-1.5 h-9 px-3 rounded-lg bg-rose-500/12 hover:bg-rose-500/20 border border-rose-500/35 text-xs font-medium text-rose-300 disabled:opacity-50 transition"
                title="Point to this area on the map"
              >
                <MapPin className="w-3.5 h-3.5" />
                {locatingArea ? "Finding..." : "Locate"}
              </button>

              <div className="flex items-center gap-2 pl-2 border-l border-slate-800">
                <button
                  onClick={toggleRadiusMode}
                  className={`flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-medium border transition ${
                    radiusMode
                      ? "bg-sky-500/20 text-sky-300 border-sky-500/50"
                      : "bg-slate-950/70 text-slate-200 border-slate-800 hover:bg-slate-800"
                  }`}
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  {radiusMode ? "Radius Active" : "Radius Search"}
                </button>

                {radiusMode && (
                  <>
                    <select
                      value={radiusKm}
                      onChange={(e) => handleRadiusChange(e.target.value)}
                      className="h-9 px-2.5 rounded-lg bg-slate-950/70 border border-slate-800 text-xs text-slate-200"
                    >
                      {RADIUS_OPTIONS.map((km) => (
                        <option key={km} value={km}>
                          {km} km
                        </option>
                      ))}
                    </select>
                    {radiusCenter && (
                      <>
                        <button
                          onClick={() => openFetchModal("radius")}
                          className="flex items-center gap-1.5 h-9 px-3 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-xs font-medium text-emerald-300 transition"
                          title="Pull fresh Overpass leads inside this circle"
                        >
                          <DownloadCloud className="w-3.5 h-3.5" /> Fetch Here
                        </button>
                        <button
                          onClick={() => fetchLeads(search, 1, false)}
                          className="flex items-center gap-1 h-9 px-2.5 rounded-lg bg-slate-950/70 hover:bg-slate-800 border border-slate-800 text-xs text-slate-300 transition"
                        >
                          <X className="w-3.5 h-3.5" /> Clear
                        </button>
                      </>
                    )}
                  </>
                )}
              </div>
            </div>

            {areaNotice && (
              <div className="text-xs text-amber-300">{areaNotice}</div>
            )}

            {geocodeResults.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-slate-400">Matches:</span>
                {geocodeResults.map((res, idx) => {
                  const isActive =
                    areaPin && areaPin.lat === res.lat && areaPin.lng === res.lng;
                  return (
                    <button
                      key={`${res.lat}-${res.lng}-${idx}`}
                      onClick={() => focusAreaResult(res)}
                      className={`px-2.5 py-0.5 rounded-full border transition truncate max-w-[260px] ${
                        isActive
                          ? "bg-rose-500/20 text-rose-200 border-rose-500/60"
                          : "bg-slate-800/80 text-slate-300 border-slate-700 hover:border-slate-500"
                      }`}
                      title={res.display_name}
                    >
                      {res.name}
                    </button>
                  );
                })}
                <button
                  onClick={clearAreaPin}
                  className="ml-1 text-slate-500 hover:text-slate-300"
                >
                  Dismiss
                </button>
              </div>
            )}
          </div>

          {radiusError && (
            <div className="mx-5 mt-2 text-xs text-rose-300 bg-rose-950/50 border border-rose-900/70 px-3 py-2 rounded-lg">
              {radiusError}
            </div>
          )}

          {/* Split Workspace */}
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
            {/* Lead List Sidebar */}
            <aside className="lg:col-span-5 min-h-0 flex flex-col border-r border-slate-800/80 bg-slate-950">
              {/* Quiet Status & Score Tier Filter Bar */}
              <div className="shrink-0 px-4 py-2.5 border-b border-slate-800/80 bg-slate-900/40 space-y-2">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-slate-400">
                    {radiusCenter && !radiusError && !loading ? (
                      <>
                        <span className="text-sky-300 font-medium">
                          {leads.length}
                          {category ? ` ${category}` : " leads"}
                        </span>{" "}
                        within {radiusKm} km
                      </>
                    ) : (
                      <>
                        Showing{" "}
                        <span className="text-slate-200 font-medium tabular-nums">
                          {visibleLeads.length}
                        </span>
                        {leads.length !== totalCount && (
                          <span className="text-slate-500 tabular-nums">
                            {" "}
                            of {totalCount}
                          </span>
                        )}{" "}
                        {category || "leads"}
                      </>
                    )}
                  </span>

                  {radiusCenter && !radiusError && !loading ? (
                    <span className="font-mono text-[10px] text-sky-400/80">
                      {radiusCenter.lat.toFixed(4)}, {radiusCenter.lng.toFixed(4)}
                    </span>
                  ) : (
                    hasMore && (
                      <button
                        onClick={() => fetchLeads(search, currentPage + 1, true)}
                        disabled={loadingMore}
                        className="text-emerald-400 hover:text-emerald-300 font-medium disabled:opacity-50"
                      >
                        {loadingMore ? "Loading..." : "Load more"}
                      </button>
                    )
                  )}
                </div>

                {/* Score Tier Pills */}
                <div className="flex flex-wrap gap-1.5">
                  {[
                    {
                      id: "all",
                      label: "All",
                      count: scoreCounts.all,
                      active: "bg-slate-200 text-slate-950 border-slate-200",
                    },
                    {
                      id: "hot",
                      label: "Hot 60+",
                      count: scoreCounts.hot,
                      active: "bg-emerald-500/20 text-emerald-300 border-emerald-500/50",
                    },
                    {
                      id: "warm",
                      label: "Warm 30–59",
                      count: scoreCounts.warm,
                      active: "bg-amber-500/20 text-amber-300 border-amber-500/50",
                    },
                    {
                      id: "low",
                      label: "Low <30",
                      count: scoreCounts.low,
                      active: "bg-rose-500/20 text-rose-300 border-rose-500/50",
                    },
                  ].map((pill) => {
                    const isActive = scoreTier === pill.id;
                    return (
                      <button
                        key={pill.id}
                        onClick={() => setScoreTier(pill.id)}
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium border transition tabular-nums ${
                          isActive
                            ? pill.active
                            : "bg-slate-900 text-slate-400 border-slate-800 hover:border-slate-600 hover:text-slate-200"
                        }`}
                      >
                        {pill.label}{" "}
                        <span className="opacity-70">{pill.count}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Scrollable Card Feed */}
              <div className="flex-1 overflow-y-auto p-3 space-y-2">
                {loading ? (
                  Array.from({ length: 6 }).map((_, i) => (
                    <div
                      key={i}
                      className="h-24 rounded-xl bg-slate-900/60 border border-slate-800/60 animate-pulse"
                    />
                  ))
                ) : visibleLeads.length === 0 ? (
                  <div className="p-6 text-center text-slate-400 text-sm space-y-3">
                    <p>
                      {radiusCenter
                        ? `No saved leads found within ${radiusKm} km${category ? ` for ${category}` : ""}.`
                        : scoreTier !== "all"
                        ? "No leads match this score tier on the current page."
                        : areaPin
                        ? `Pointed to ${areaPin.name} on the map — no saved leads match your filter yet.`
                        : "No leads match your filters."}
                    </p>
                    {radiusCenter && scoreTier === "all" && (
                      <button
                        onClick={() => openFetchModal("radius")}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold transition"
                      >
                        <DownloadCloud className="w-3.5 h-3.5" />
                        Fetch live leads in this {radiusKm} km circle
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    {visibleLeads.map((lead) => {
                      const isSelected = selectedLeadId === lead.id;
                      const style = getScoreStyle(lead.lead_score);
                      const hasDistance =
                        lead.distance_km !== undefined && lead.distance_km !== null;

                      return (
                        <div
                          key={lead.id}
                          onClick={() => setSelectedLeadId(lead.id)}
                          className={`group rounded-xl p-3.5 border cursor-pointer transition ${
                            isSelected
                              ? "bg-slate-900 border-emerald-500/60 ring-1 ring-emerald-500/25 shadow-lg shadow-emerald-950/30"
                              : "bg-slate-900/55 border-slate-800/80 hover:bg-slate-900 hover:border-slate-700"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <h3 className="font-semibold text-sm text-white leading-snug truncate group-hover:text-emerald-300 transition">
                                {lead.business_name}
                              </h3>
                              <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[11px]">
                                <span className="text-slate-400 truncate max-w-[170px]">
                                  {lead.locality}
                                </span>
                                <span className="text-slate-700">•</span>
                                <span className="px-1.5 py-0.5 rounded bg-slate-800/90 text-slate-300 capitalize">
                                  {lead.category}
                                </span>
                                {hasDistance && (
                                  <span className="text-sky-400 font-medium tabular-nums">
                                    {lead.distance_km} km
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="text-right shrink-0 w-20">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-bold tabular-nums ${style.badge}`}
                              >
                                {lead.lead_score} / 100
                              </span>
                              <div className="mt-1.5 h-1 w-full bg-slate-800 rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${style.bar}`}
                                  style={{
                                    width: `${Math.min(100, Math.max(0, lead.lead_score))}%`,
                                  }}
                                />
                              </div>
                              <div className="text-[10px] text-slate-500 mt-1 tabular-nums">
                                Max {lead.max_potential_score}
                              </div>
                            </div>
                          </div>

                          {(lead.phone || lead.website || lead.pipeline_stage) && (
                            <div className="mt-3 pt-2.5 border-t border-slate-800/70 flex flex-wrap items-center gap-1.5 text-[11px]">
                              {lead.phone && (
                                <a
                                  href={`tel:${lead.phone}`}
                                  onClick={(e) => e.stopPropagation()}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-950/70 border border-slate-800 text-slate-300 hover:border-emerald-500/40 hover:text-emerald-300 transition tabular-nums"
                                >
                                  <Phone className="w-3 h-3 text-emerald-400" />
                                  {lead.phone}
                                </a>
                              )}
                              {lead.website && (
                                <a
                                  href={lead.website}
                                  target="_blank"
                                  rel="noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-950/70 border border-slate-800 text-sky-400 hover:border-sky-500/40 hover:text-sky-300 transition"
                                >
                                  <Globe className="w-3 h-3" />
                                  Site
                                  <ArrowUpRight className="w-2.5 h-2.5 opacity-70" />
                                </a>
                              )}
                              {lead.pipeline_stage && (
                                <span className="ml-auto px-2 py-0.5 rounded-md bg-emerald-500/12 text-emerald-300 border border-emerald-500/30 font-medium">
                                  {lead.pipeline_stage.replaceAll("_", " ")}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {hasMore && !radiusCenter && (
                      <button
                        onClick={() => fetchLeads(search, currentPage + 1, true)}
                        disabled={loadingMore}
                        className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-300 transition disabled:opacity-50"
                      >
                        {loadingMore
                          ? "Loading more leads..."
                          : `Load more leads (${totalCount - leads.length} remaining)`}
                      </button>
                    )}
                  </>
                )}
              </div>
            </aside>

            {/* Interactive Map Panel */}
            <div className="relative lg:col-span-7 h-[520px] lg:h-full">
              {radiusMode && (
                <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-[500] px-3.5 py-1.5 rounded-full bg-slate-950/90 backdrop-blur border border-sky-500/50 text-xs text-sky-200 shadow-xl">
                  {radiusCenter
                    ? `Click another spot to move the ${radiusKm} km circle — or click Fetch Here`
                    : `Click anywhere on the map to search within ${radiusKm} km`}
                </div>
              )}

              {/* Floating Map Controls (outside MapContainer to prevent click bleed) */}
              <div className="absolute top-3 right-3 z-[500] flex flex-col gap-2">
                <button
                  onClick={handleFitPins}
                  className="w-9 h-9 rounded-lg bg-slate-900/90 hover:bg-slate-800 backdrop-blur border border-slate-700/80 text-slate-200 flex items-center justify-center shadow-lg transition"
                  title="Zoom to fit leads"
                >
                  <Navigation className="w-4 h-4 text-emerald-400" />
                </button>
              </div>

              {/* Compact Score Legend */}
              <div className="pointer-events-none absolute bottom-6 left-3 z-[500] flex items-center gap-3 px-3 py-1.5 rounded-lg bg-slate-950/85 backdrop-blur border border-slate-800 text-[11px] text-slate-300 shadow-lg">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" /> 60+
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-400" /> 30–59
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-400" /> &lt;30
                </span>
              </div>

              <MapContainer
                center={[12.9716, 77.5946]}
                zoom={12}
                preferCanvas={true}
                className={`w-full h-full ${radiusMode ? "!cursor-crosshair" : ""}`}
              >
                <TileLayer
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                />

                <MapViewportController target={mapTarget} />
                <MapClickHandler
                  enabled={radiusMode}
                  onMapClick={handleMapClick}
                />

                <AreaSearchPin
                  pin={areaPin}
                  radiusKm={radiusKm}
                  onSearchNearby={handleSearchNearbyFromPin}
                  onFetchNearby={handleFetchNearbyFromPin}
                  onClear={clearAreaPin}
                />

                {radiusCenter && (
                  <>
                    <Circle
                      center={[radiusCenter.lat, radiusCenter.lng]}
                      radius={radiusKm * 1000}
                      interactive={false}
                      pathOptions={{
                        color: "#38bdf8",
                        fillColor: "#38bdf8",
                        fillOpacity: 0.12,
                        weight: 2,
                        dashArray: "6 6",
                      }}
                    />
                    <CircleMarker
                      center={[radiusCenter.lat, radiusCenter.lng]}
                      radius={6}
                      interactive={false}
                      pathOptions={{
                        color: "#0ea5e9",
                        fillColor: "#ffffff",
                        fillOpacity: 1,
                        weight: 2.5,
                      }}
                    />
                  </>
                )}

                {visibleLeads.map((lead) => {
                  const style = getScoreStyle(lead.lead_score);
                  const isSelected = selectedLeadId === lead.id;
                  return (
                    <CircleMarker
                      key={lead.id}
                      center={[lead.latitude, lead.longitude]}
                      radius={isSelected ? 10 : 6.5}
                      pathOptions={{
                        color: isSelected ? "#ffffff" : style.stroke,
                        weight: isSelected ? 2.5 : 1.25,
                        fillColor: style.hex,
                        fillOpacity: isSelected ? 0.95 : 0.8,
                      }}
                    >
                      <Popup>
                        <div className="text-slate-100 space-y-1.5 min-w-[180px]">
                          <strong className="block text-sm font-semibold text-white leading-tight">
                            {lead.business_name}
                          </strong>
                          <div className="text-[11px] text-slate-400 capitalize">
                            {lead.locality} • {lead.category}
                            {lead.distance_km !== undefined &&
                              lead.distance_km !== null && (
                                <span className="ml-1 font-medium text-sky-400">
                                  • {lead.distance_km} km
                                </span>
                              )}
                          </div>
                          <div className="flex items-center justify-between pt-0.5 text-xs">
                            <span className="text-slate-400">Score</span>
                            <span className="font-bold tabular-nums text-white">
                              {lead.lead_score}/100
                            </span>
                          </div>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedLeadId(lead.id);
                            }}
                            className="w-full mt-1 px-2.5 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:bg-emerald-400 transition"
                          >
                            Inspect & Verify →
                          </button>
                        </div>
                      </Popup>
                    </CircleMarker>
                  );
                })}
              </MapContainer>
            </div>
          </div>
        </>
      )}

      {activeTab === "pipeline" && (
        <PipelineBoard
          onInspectLead={(id) => setSelectedLeadId(id)}
          onStageUpdated={handleStageUpdated}
        />
      )}

      {activeTab === "analytics" && <AnalyticsView />}

      <LeadDrawer
        leadId={selectedLeadId}
        onClose={() => setSelectedLeadId(null)}
        onLeadUpdated={handleLeadUpdated}
      />

      <FetchLeadsModal
        open={showFetchModal}
        onClose={() => setShowFetchModal(false)}
        localities={availableLocalities}
        categories={availableCategories}
        radiusContext={
          radiusCenter
            ? {
                lat: radiusCenter.lat,
                lng: radiusCenter.lng,
                radiusKm,
                label: radiusLabel || "",
              }
            : null
        }
        initialMode={fetchModalMode}
        onComplete={handleIngestComplete}
      />
    </div>
  );
}