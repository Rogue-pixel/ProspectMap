import { useEffect, useRef, useState } from "react";
import {
  X,
  DownloadCloud,
  CheckCircle2,
  AlertTriangle,
  Square,
  Crosshair,
  MapPin,
} from "lucide-react";
import { api } from "../api/client";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const RADIUS_OPTIONS = [0.5, 1, 2, 3, 5, 10];

export default function FetchLeadsModal({
  open,
  onClose,
  localities,
  categories,
  radiusContext,
  initialMode,
  onComplete,
}) {
  const [mode, setMode] = useState("locality");
  const [category, setCategory] = useState(categories[0] || "gyms");
  const [locality, setLocality] = useState("ALL");
  const [radiusKm, setRadiusKm] = useState(2);
  const [running, setRunning] = useState(false);
  const [pct, setPct] = useState(0);
  const [progress, setProgress] = useState({ label: "", phase: "idle" });
  const [logs, setLogs] = useState([]);
  const [summary, setSummary] = useState(null);
  const cancelRef = useRef(false);
  const tickerRef = useRef(null);

  const stopTicker = () => {
    if (tickerRef.current) {
      clearInterval(tickerRef.current);
      tickerRef.current = null;
    }
  };

  // Gently creeps the bar across the current request's slice without hitting 100% early
  const startSliceTicker = (index, total) => {
    stopTicker();
    const sliceStart = (index / total) * 100;
    const sliceEnd = ((index + 1) / total) * 100;
    const sliceWidth = sliceEnd - sliceStart;
    const cap = sliceStart + sliceWidth * 0.88;

    const initial = Math.min(cap, sliceStart + Math.max(1, sliceWidth * 0.08));
    setPct((prev) => Math.max(prev, initial));

    tickerRef.current = setInterval(() => {
      setPct((prev) => {
        const remaining = cap - prev;
        if (remaining <= 0.15) return prev;
        const step = Math.max(0.2, remaining * 0.14);
        return Math.min(cap, prev + step);
      });
    }, 180);
  };

  useEffect(() => () => stopTicker(), []);

  useEffect(() => {
    if (!open) return;
    stopTicker();
    const useRadius = Boolean(radiusContext) && initialMode !== "locality";
    setMode(useRadius ? "radius" : "locality");
    setRadiusKm(radiusContext?.radiusKm || 2);
    setCategory((prev) =>
      !useRadius && prev === "ALL"
        ? categories[0] || "gyms"
        : prev || categories[0] || "gyms"
    );
    setPct(0);
    setLogs([]);
    setSummary(null);
    setProgress({ label: "", phase: "idle" });
  }, [open, initialMode, radiusContext]);

  if (!open) return null;

  const switchMode = (nextMode) => {
    if (running) return;
    setMode(nextMode);
    if (nextMode === "locality" && category === "ALL") {
      setCategory(categories[0] || "gyms");
    }
    setPct(0);
    setLogs([]);
    setSummary(null);
  };

  const handleClose = () => {
    if (running) return;
    stopTicker();
    setPct(0);
    setLogs([]);
    setSummary(null);
    setProgress({ label: "", phase: "idle" });
    onClose();
  };

  const runTargets = async (targets, fetchOne, formatLabel) => {
    let totalCreated = 0;
    let totalUpdated = 0;
    let failedCount = 0;

    for (let i = 0; i < targets.length; i++) {
      if (cancelRef.current) break;
      const item = targets[i];

      setProgress({
        label: formatLabel(item, i, targets.length),
        phase: "fetching",
      });
      startSliceTicker(i, targets.length);

      try {
        const res = await fetchOne(item);
        const { created = 0, updated = 0 } = res.data;
        totalCreated += created;
        totalUpdated += updated;
        setLogs((prev) => [
          { item, ok: true, text: `${created} new, ${updated} updated` },
          ...prev,
        ]);
      } catch (err) {
        failedCount += 1;
        const msg =
          err.response?.data?.error ||
          `Request failed (${err.response?.status || "network"})`;
        setLogs((prev) => [{ item, ok: false, text: msg }, ...prev]);
      } finally {
        stopTicker();
      }

      const sliceDonePct = ((i + 1) / targets.length) * 100;
      if (i < targets.length - 1) {
        setPct(sliceDonePct);
        if (!cancelRef.current) {
          await wait(900);
        }
      }
    }

    if (cancelRef.current) {
      setProgress({ label: "Stopped after current request.", phase: "stopped" });
      await wait(400);
    } else {
      // Smoothly fill to 100% and linger briefly so completion is visible
      setPct(100);
      setProgress({ label: "Complete!", phase: "done" });
      await wait(700);
    }

    return {
      created: totalCreated,
      updated: totalUpdated,
      failed: failedCount,
      stopped: cancelRef.current,
    };
  };

  const handleFetch = async (e) => {
    e.preventDefault();
    cancelRef.current = false;
    setRunning(true);
    setPct(0);
    setLogs([]);
    setSummary(null);

    if (mode === "radius" && radiusContext) {
      const targets = category === "ALL" ? categories : [category];
      const stats = await runTargets(
        targets,
        (cat) =>
          api.post("/locations/ingest-radius/", {
            category: cat,
            lat: radiusContext.lat,
            lng: radiusContext.lng,
            radius_km: Number(radiusKm),
            label: radiusContext.label || "",
          }),
        (cat, i, total) =>
          `Fetching ${cat} within ${radiusKm} km (${i + 1}/${total})...`
      );

      setSummary({
        mode: "radius",
        center: { lat: radiusContext.lat, lng: radiusContext.lng },
        radiusKm: Number(radiusKm),
        category,
        ...stats,
      });
    } else {
      const targets = locality === "ALL" ? localities : [locality];
      const stats = await runTargets(
        targets,
        (loc) =>
          api.post("/locations/ingest/", {
            category,
            locality: loc,
          }),
        (loc, i, total) => `Fetching ${category} in ${loc} (${i + 1}/${total})...`
      );

      setSummary({
        mode: "locality",
        locality,
        category,
        ...stats,
      });
    }

    setRunning(false);
    setProgress({ label: "", phase: "idle" });
  };

  const handleViewResults = () => {
    const done = summary;
    setPct(0);
    setLogs([]);
    setSummary(null);
    onComplete?.(done);
    onClose();
  };

  const displayPct = Math.min(100, Math.round(pct));
  const isDone = progress.phase === "done";
  const isStopped = progress.phase === "stopped";

  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/65" onClick={handleClose} />
      <div className="relative z-[1001] w-full max-w-md bg-slate-900 border border-slate-700 rounded-xl shadow-2xl p-5 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <DownloadCloud className="w-4 h-4 text-emerald-400" />
              Fetch Fresh Leads
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Pulls live OpenStreetMap listings into Neon PostgreSQL and scores them.
            </p>
          </div>
          <button
            onClick={handleClose}
            disabled={running}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode toggle appears when a radius circle / area pin is active */}
        {radiusContext && (
          <div className="grid grid-cols-2 gap-1 bg-slate-950/70 p-1 rounded-lg border border-slate-800">
            <button
              type="button"
              onClick={() => switchMode("radius")}
              disabled={running}
              className={`flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium transition ${
                mode === "radius"
                  ? "bg-sky-500/20 text-sky-300 border border-sky-500/50"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Crosshair className="w-3.5 h-3.5" />
              Current Radius
            </button>
            <button
              type="button"
              onClick={() => switchMode("locality")}
              disabled={running}
              className={`flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium transition ${
                mode === "locality"
                  ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/50"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <MapPin className="w-3.5 h-3.5" />
              By Locality
            </button>
          </div>
        )}

        <form onSubmit={handleFetch} className="space-y-3">
          {mode === "radius" && radiusContext ? (
            <>
              <div className="px-3 py-2 rounded-lg bg-sky-950/40 border border-sky-900/60 text-xs text-sky-200 flex items-center justify-between gap-2">
                <span className="truncate font-medium">
                  {radiusContext.label || "Selected Map Spot"}
                </span>
                <span className="text-[11px] font-mono text-sky-400 shrink-0">
                  {radiusContext.lat.toFixed(4)}, {radiusContext.lng.toFixed(4)}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Category
                  </label>
                  <select
                    value={category}
                    disabled={running}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg bg-slate-800 border border-slate-700 text-xs text-white capitalize"
                  >
                    <option value="ALL">All Categories ({categories.length})</option>
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Radius
                  </label>
                  <select
                    value={radiusKm}
                    disabled={running}
                    onChange={(e) => setRadiusKm(Number(e.target.value))}
                    className="w-full px-2.5 py-2 rounded-lg bg-slate-800 border border-slate-700 text-xs text-white"
                  >
                    {RADIUS_OPTIONS.map((km) => (
                      <option key={km} value={km}>
                        {km} km
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Category
                </label>
                <select
                  value={category}
                  disabled={running}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg bg-slate-800 border border-slate-700 text-xs text-white capitalize"
                >
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Locality
                </label>
                <select
                  value={locality}
                  disabled={running}
                  onChange={(e) => setLocality(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg bg-slate-800 border border-slate-700 text-xs text-white"
                >
                  <option value="ALL">All Localities ({localities.length})</option>
                  {localities.map((loc) => (
                    <option key={loc} value={loc}>
                      {loc}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {running ? (
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span
                  className={
                    isDone
                      ? "text-emerald-300 font-medium"
                      : isStopped
                      ? "text-amber-300 font-medium"
                      : "text-sky-300"
                  }
                >
                  {progress.label}
                </span>
                <span className="tabular-nums font-medium text-slate-200 shrink-0">
                  {displayPct}%
                </span>
              </div>
              <div className="h-2.5 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-[width] ease-out ${
                    isDone
                      ? "bg-emerald-400 duration-500"
                      : isStopped
                      ? "bg-amber-400 duration-300"
                      : "bg-emerald-500 duration-300 animate-pulse"
                  }`}
                  style={{ width: `${Math.min(100, Math.max(0, pct)).toFixed(1)}%` }}
                />
              </div>
              <button
                type="button"
                disabled={isDone || isStopped}
                onClick={() => {
                  cancelRef.current = true;
                }}
                className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs text-slate-200 disabled:opacity-40"
              >
                <Square className="w-3 h-3" /> Stop After Current Request
              </button>
            </div>
          ) : (
            <button
              type="submit"
              className="w-full py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs"
            >
              {mode === "radius" && radiusContext
                ? category === "ALL"
                  ? `Fetch all ${categories.length} categories within ${radiusKm} km`
                  : `Fetch ${category} within ${radiusKm} km`
                : locality === "ALL"
                ? `Fetch ${category} across ${localities.length} areas`
                : `Fetch ${category} in ${locality}`}
            </button>
          )}
        </form>

        {summary && (
          <div className="p-3 rounded-lg bg-emerald-950/40 border border-emerald-800/70 space-y-2">
            <div className="text-xs text-emerald-200">
              {summary.stopped ? "Stopped early. " : "Finished! "}
              <b>{summary.created}</b> new leads added, <b>{summary.updated}</b> updated
              {summary.failed > 0 ? ` (${summary.failed} failed)` : ""}.
            </div>
            <button
              onClick={handleViewResults}
              className="w-full py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/50 text-xs font-medium text-emerald-200"
            >
              View on Map
            </button>
          </div>
        )}

        {logs.length > 0 && (
          <div className="max-h-40 overflow-y-auto space-y-1.5 border-t border-slate-800 pt-3">
            {logs.map((entry, idx) => (
              <div
                key={`${entry.item}-${idx}`}
                className="flex items-center justify-between gap-2 text-[11px] px-2.5 py-1.5 rounded bg-slate-950/70 border border-slate-800"
              >
                <span className="font-medium text-slate-200 capitalize flex items-center gap-1.5">
                  {entry.ok ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  )}
                  {entry.item}
                </span>
                <span className={entry.ok ? "text-slate-400" : "text-amber-300 truncate"}>
                  {entry.text}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}