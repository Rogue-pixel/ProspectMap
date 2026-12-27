import { useEffect, useState } from "react";
import { RefreshCw, Users, Target, Briefcase, IndianRupee } from "lucide-react";
import { api } from "../api/client";

function BarGroup({ title, items, labelKey, barColor }) {
  const max = Math.max(1, ...items.map((i) => i.count || 0));

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-3">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
        {title}
      </h3>
      {items.length === 0 ? (
        <p className="text-xs text-slate-500 italic">No data yet.</p>
      ) : (
        <div className="space-y-2.5">
          {items.map((item) => {
            const label = String(item[labelKey] || "Unknown").replaceAll("_", " ");
            const widthPct = Math.round(((item.count || 0) / max) * 100);
            return (
              <div key={label} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-200 capitalize">{label}</span>
                  <span className="font-semibold text-white">{item.count}</span>
                </div>
                <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${barColor}`}
                    style={{ width: `${widthPct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function AnalyticsView() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const loadAnalytics = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.get("/analytics/overview/");
      setData(res.data);
    } catch {
      setError("Failed to load analytics.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAnalytics();
  }, []);

  const kpis = data?.kpis;

  return (
    <div className="flex-1 overflow-y-auto p-6 max-w-6xl w-full mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-white">Pipeline & Lead Analytics</h2>
          <p className="text-xs text-slate-400">
            Live aggregates from Neon PostgreSQL
          </p>
        </div>
        <button
          onClick={loadAnalytics}
          className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {error && (
        <p className="text-xs text-red-400 bg-red-950/50 border border-red-900 px-3 py-2 rounded-lg">
          {error}
        </p>
      )}

      {loading && !data ? (
        <p className="text-sm text-slate-400">Loading metrics...</p>
      ) : kpis ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-400">
                Total Leads <Users className="w-4 h-4 text-sky-400" />
              </div>
              <div className="text-3xl font-bold text-white">{kpis.total_leads}</div>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-400">
                Qualified (50+) <Target className="w-4 h-4 text-emerald-400" />
              </div>
              <div className="text-3xl font-bold text-emerald-400">
                {kpis.qualified_leads}
              </div>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-400">
                Active Deals <Briefcase className="w-4 h-4 text-amber-400" />
              </div>
              <div className="text-3xl font-bold text-amber-400">
                {kpis.active_opportunities}
              </div>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-400">
                Pipeline Value <IndianRupee className="w-4 h-4 text-emerald-400" />
              </div>
              <div className="text-3xl font-bold text-white">
                ₹{Number(kpis.pipeline_value_inr || 0).toLocaleString("en-IN")}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <BarGroup
              title="Deals by Stage"
              items={data.by_stage || []}
              labelKey="stage"
              barColor="bg-emerald-500"
            />
            <BarGroup
              title="Leads by Locality"
              items={data.by_locality || []}
              labelKey="locality"
              barColor="bg-sky-500"
            />
            <BarGroup
              title="Leads by Category"
              items={data.by_category || []}
              labelKey="business__category"
              barColor="bg-violet-500"
            />
          </div>
        </>
      ) : null}
    </div>
  );
}