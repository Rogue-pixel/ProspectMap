import { useEffect, useState } from "react";
import { X, MessageSquare, MapPin, IndianRupee, RefreshCw } from "lucide-react";
import { api } from "../api/client";

const STAGES = [
  { key: "NEW_LEAD", label: "New Lead", color: "border-l-slate-400" },
  { key: "QUALIFIED", label: "Qualified", color: "border-l-sky-400" },
  { key: "CONTACTED", label: "Contacted", color: "border-l-indigo-400" },
  { key: "MEETING_SCHEDULED", label: "Meeting", color: "border-l-violet-400" },
  { key: "DEMO_COMPLETED", label: "Demo Done", color: "border-l-purple-400" },
  { key: "QUOTATION_SENT", label: "Quote Sent", color: "border-l-amber-400" },
  { key: "NEGOTIATION", label: "Negotiation", color: "border-l-orange-400" },
  { key: "WON", label: "Won", color: "border-l-emerald-400" },
  { key: "LOST", label: "Lost", color: "border-l-red-400" },
];

const STAGE_LABEL = Object.fromEntries(STAGES.map((s) => [s.key, s.label]));

const ACTIVITY_TYPES = [
  { value: "CALL", label: "Call" },
  { value: "WHATSAPP", label: "WhatsApp" },
  { value: "MEETING", label: "Meeting" },
  { value: "DEMO", label: "Demo" },
  { value: "EMAIL", label: "Email" },
  { value: "NOTE", label: "Note" },
];

const formatINR = (val) => {
  const num = Number(val);
  if (!val || Number.isNaN(num)) return null;
  return `₹${num.toLocaleString("en-IN")}`;
};

export default function PipelineBoard({ onInspectLead, onStageUpdated }) {
  const [opportunities, setOpportunities] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [draggedId, setDraggedId] = useState(null);
  const [dragOverStage, setDragOverStage] = useState(null);

  // Deal detail / activity modal
  const [selectedOppId, setSelectedOppId] = useState(null);
  const [activityForm, setActivityForm] = useState({
    activity_type: "CALL",
    summary: "",
    outcome: "",
  });
  const [savingActivity, setSavingActivity] = useState(false);

  // Required lost_reason modal when moving to LOST
  const [lostModalOpp, setLostModalOpp] = useState(null);
  const [lostReason, setLostReason] = useState("");
  const [savingStage, setSavingStage] = useState(false);

  const selectedOpp = opportunities.find((o) => o.id === selectedOppId) || null;

  const loadOpportunities = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.get("/opportunities/");
      setOpportunities(res.data.results || res.data);
    } catch {
      setError("Failed to load CRM opportunities.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOpportunities();
  }, []);

  const applyStageChange = async (opp, newStage, reason = null) => {
    if (!opp || opp.stage === newStage) return;
    setSavingStage(true);
    setError("");
    try {
      const payload = { stage: newStage };
      if (newStage === "LOST") payload.lost_reason = reason;

      const res = await api.patch(`/opportunities/${opp.id}/`, payload);
      let updatedActivities = opp.activities || [];

      try {
        const actRes = await api.post("/activities/", {
          opportunity: opp.id,
          activity_type: "STAGE_CHANGE",
          summary: `Moved from ${STAGE_LABEL[opp.stage] || opp.stage} to ${
            STAGE_LABEL[newStage] || newStage
          }${reason ? ` (Reason: ${reason})` : ""}`,
        });
        updatedActivities = [actRes.data, ...updatedActivities];
      } catch {
        // Keep stage update even if activity logging fails
      }

      const updatedOpp = {
        ...res.data,
        activities: updatedActivities,
      };

      setOpportunities((prev) =>
        prev.map((item) => (item.id === opp.id ? updatedOpp : item))
      );
      onStageUpdated?.(opp.location, newStage);
      setLostModalOpp(null);
      setLostReason("");
    } catch (err) {
      setError(
        err.response?.data?.lost_reason?.[0] ||
          err.response?.data?.lost_reason ||
          "Could not update deal stage."
      );
    } finally {
      setSavingStage(false);
    }
  };

  const requestStageMove = (opp, newStage) => {
    if (!opp || opp.stage === newStage) return;
    if (newStage === "LOST") {
      setLostModalOpp(opp);
      setLostReason("");
      return;
    }
    applyStageChange(opp, newStage);
  };

  const handleDrop = (e, targetStage) => {
    e.preventDefault();
    const id = draggedId || e.dataTransfer.getData("text/plain");
    const opp = opportunities.find((o) => String(o.id) === String(id));
    setDraggedId(null);
    setDragOverStage(null);
    if (opp) requestStageMove(opp, targetStage);
  };

  const handleAddActivity = async (e) => {
    e.preventDefault();
    if (!selectedOpp || !activityForm.summary.trim()) return;
    setSavingActivity(true);
    setError("");
    try {
      const res = await api.post("/activities/", {
        opportunity: selectedOpp.id,
        activity_type: activityForm.activity_type,
        summary: activityForm.summary.trim(),
        outcome: activityForm.outcome.trim() || null,
      });
      setOpportunities((prev) =>
        prev.map((item) =>
          item.id === selectedOpp.id
            ? { ...item, activities: [res.data, ...(item.activities || [])] }
            : item
        )
      );
      setActivityForm({ activity_type: "CALL", summary: "", outcome: "" });
    } catch {
      setError("Failed to log activity.");
    } finally {
      setSavingActivity(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col w-full overflow-x-hidden">
      {/* Toolbar */}
      <div className="px-6 py-3 border-b border-slate-800 bg-slate-900/50 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-slate-400">
          {opportunities.length} deals in pipeline • Drag cards or use the stage dropdown to move deals
        </div>
        <button
          onClick={loadOpportunities}
          className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="max-w-6xl w-full mx-auto px-4 mt-3">
          <div className="text-xs text-red-400 bg-red-950/50 border border-red-900 px-3 py-2 rounded-lg">
            {error}
          </div>
        </div>
      )}

      {/* Vertically Stacked 9-Stage Pipeline */}
      <div className="flex-1 overflow-y-auto overflow-x-hidden p-4">
        {loading && opportunities.length === 0 ? (
          <p className="text-sm text-slate-400 max-w-6xl mx-auto p-4">
            Loading pipeline...
          </p>
        ) : (
          <div className="max-w-6xl w-full mx-auto flex flex-col gap-3">
            {STAGES.map((stage) => {
              const items = opportunities.filter((o) => o.stage === stage.key);
              const columnTotal = items.reduce(
                (sum, o) => sum + (Number(o.estimated_value_inr) || 0),
                0
              );
              const isDragTarget = dragOverStage === stage.key;

              return (
                <section
                  key={stage.key}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dragOverStage !== stage.key) setDragOverStage(stage.key);
                  }}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget)) {
                      setDragOverStage(null);
                    }
                  }}
                  onDrop={(e) => handleDrop(e, stage.key)}
                  className={`w-full min-w-0 bg-slate-900/80 border border-l-4 ${stage.color} rounded-xl p-3.5 flex flex-col gap-2.5 transition ${
                    isDragTarget
                      ? "border-sky-500/80 bg-slate-800/80 ring-1 ring-sky-500/40"
                      : "border-slate-800"
                  }`}
                >
                  {/* Stage Header */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
                        {stage.label}
                      </h3>
                      <span className="text-[11px] bg-slate-800 text-slate-300 px-2 py-0.5 rounded-full">
                        {items.length}
                      </span>
                    </div>
                    {columnTotal > 0 && (
                      <div className="text-xs font-medium text-emerald-400 shrink-0">
                        ₹{columnTotal.toLocaleString("en-IN")}
                      </div>
                    )}
                  </div>

                  {/* Deals Grid or Compact Drop Strip */}
                  {items.length === 0 ? (
                    <div className="w-full py-2.5 px-4 text-center text-[11px] text-slate-500 border border-dashed border-slate-800 rounded-lg">
                      Drop deal here
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 min-w-0">
                      {items.map((opp) => (
                        <div
                          key={opp.id}
                          draggable
                          onDragStart={(e) => {
                            setDraggedId(opp.id);
                            e.dataTransfer.setData("text/plain", String(opp.id));
                          }}
                          onDragEnd={() => {
                            setDraggedId(null);
                            setDragOverStage(null);
                          }}
                          onClick={() => setSelectedOppId(opp.id)}
                          className="min-w-0 bg-slate-950 border border-slate-800 hover:border-slate-600 rounded-lg p-3 cursor-pointer space-y-2 transition"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="font-semibold text-xs text-white leading-snug break-words min-w-0">
                              {opp.location_name}
                            </div>
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-800 text-emerald-400 shrink-0">
                              {opp.lead_score}
                            </span>
                          </div>

                          <div className="text-[11px] text-slate-400 capitalize">
                            {opp.locality} • {opp.category}
                          </div>

                          {formatINR(opp.estimated_value_inr) && (
                            <div className="flex items-center gap-0.5 text-xs font-medium text-emerald-300">
                              <IndianRupee className="w-3 h-3" />
                              {Number(opp.estimated_value_inr).toLocaleString("en-IN")}
                            </div>
                          )}

                          {opp.stage === "LOST" && opp.lost_reason && (
                            <p className="text-[11px] text-red-400/90 italic break-words">
                              Reason: {opp.lost_reason}
                            </p>
                          )}

                          <div
                            className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/80"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <select
                              value={opp.stage}
                              disabled={savingStage}
                              onChange={(e) => requestStageMove(opp, e.target.value)}
                              className="flex-1 min-w-0 text-[11px] bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-slate-200"
                            >
                              {STAGES.map((s) => (
                                <option key={s.key} value={s.key}>
                                  {s.label}
                                </option>
                              ))}
                            </select>
                            <span className="flex items-center gap-0.5 text-[10px] text-slate-500 shrink-0">
                              <MessageSquare className="w-3 h-3" />
                              {opp.activities?.length || 0}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </div>

      {/* Deal Detail + Activity Timeline Modal */}
      {selectedOpp && (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/65"
            onClick={() => setSelectedOppId(null)}
          />
          <div className="relative z-[1001] w-full max-w-lg max-h-[85vh] overflow-y-auto bg-slate-900 border border-slate-700 rounded-xl shadow-2xl p-5 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-white">
                  {selectedOpp.location_name}
                </h2>
                <p className="text-xs text-slate-400 capitalize">
                  {selectedOpp.locality} • {selectedOpp.category} • Score{" "}
                  {selectedOpp.lead_score}
                  {formatINR(selectedOpp.estimated_value_inr)
                    ? ` • ${formatINR(selectedOpp.estimated_value_inr)}`
                    : ""}
                </p>
              </div>
              <button
                onClick={() => setSelectedOppId(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <select
                value={selectedOpp.stage}
                onChange={(e) => requestStageMove(selectedOpp, e.target.value)}
                className="flex-1 px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs text-white"
              >
                {STAGES.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </select>
              <button
                onClick={() => {
                  const locId = selectedOpp.location;
                  setSelectedOppId(null);
                  onInspectLead?.(locId);
                }}
                className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-emerald-400"
              >
                <MapPin className="w-3.5 h-3.5" /> Inspect Lead
              </button>
            </div>

            {/* Log Activity Form */}
            <form
              onSubmit={handleAddActivity}
              className="space-y-2 p-3 rounded-lg bg-slate-950/60 border border-slate-800"
            >
              <div className="text-xs font-semibold text-slate-300">
                Log Sales Activity
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={activityForm.activity_type}
                  onChange={(e) =>
                    setActivityForm({ ...activityForm, activity_type: e.target.value })
                  }
                  className="px-2 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs text-white"
                >
                  {ACTIVITY_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  placeholder="Outcome (optional)"
                  value={activityForm.outcome}
                  onChange={(e) =>
                    setActivityForm({ ...activityForm, outcome: e.target.value })
                  }
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs text-white"
                />
              </div>
              <textarea
                rows={2}
                required
                placeholder="Summary (e.g., Spoke to owner, demo requested for Friday)"
                value={activityForm.summary}
                onChange={(e) =>
                  setActivityForm({ ...activityForm, summary: e.target.value })
                }
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs text-white"
              />
              <button
                type="submit"
                disabled={savingActivity}
                className="w-full py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs disabled:opacity-50"
              >
                {savingActivity ? "Saving..." : "Add Activity"}
              </button>
            </form>

            {/* Timeline */}
            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Timeline ({selectedOpp.activities?.length || 0})
              </div>
              {selectedOpp.activities?.length ? (
                selectedOpp.activities.map((act) => (
                  <div
                    key={act.id}
                    className="p-2.5 rounded-lg bg-slate-800/40 border border-slate-800 text-xs"
                  >
                    <div className="flex items-center justify-between text-slate-300">
                      <span className="font-semibold text-[11px] text-emerald-400">
                        {act.activity_type.replaceAll("_", " ")}
                      </span>
                      <span className="text-[10px] text-slate-500">
                        {new Date(act.occurred_at).toLocaleString("en-IN", {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </span>
                    </div>
                    <p className="text-slate-200 mt-1">{act.summary}</p>
                    {act.outcome && (
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Outcome: {act.outcome}
                      </p>
                    )}
                  </div>
                ))
              ) : (
                <p className="text-xs text-slate-500 italic">No activities logged yet.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Required Lost Reason Modal */}
      {lostModalOpp && (
        <div className="fixed inset-0 z-[1100] flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setLostModalOpp(null)}
          />
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!lostReason.trim()) return;
              applyStageChange(lostModalOpp, "LOST", lostReason.trim());
            }}
            className="relative z-[1101] w-full max-w-sm bg-slate-900 border border-red-900/70 rounded-xl p-5 space-y-3 shadow-2xl"
          >
            <h3 className="text-sm font-bold text-white">Mark Deal as Lost</h3>
            <p className="text-xs text-slate-400">
              Enter a reason for{" "}
              <span className="text-slate-200">{lostModalOpp.location_name}</span>:
            </p>
            <input
              type="text"
              autoFocus
              required
              placeholder="e.g., Budget constraints, chose competitor"
              value={lostReason}
              onChange={(e) => setLostReason(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-sm text-white"
            />
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setLostModalOpp(null)}
                className="px-3 py-1.5 text-xs text-slate-400 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingStage}
                className="px-3 py-1.5 rounded-lg bg-red-500 hover:bg-red-400 text-white font-semibold text-xs disabled:opacity-50"
              >
                {savingStage ? "Saving..." : "Confirm Lost"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}