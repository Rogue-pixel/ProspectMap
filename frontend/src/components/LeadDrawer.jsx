import { useEffect, useState } from "react";
import {
  X,
  CheckCircle2,
  Phone,
  Globe,
  Mail,
  MapPin,
  Clock,
  UserPlus,
  Briefcase,
  History,
  Edit3,
} from "lucide-react";
import { api } from "../api/client";

const EDITABLE_FIELDS = [
  { key: "phone", label: "Phone", icon: Phone, placeholder: "+91 98765 43210" },
  { key: "email", label: "Email", icon: Mail, placeholder: "owner@business.com" },
  { key: "website", label: "Website", icon: Globe, placeholder: "https://example.com" },
  { key: "address", label: "Address", icon: MapPin, placeholder: "100 Feet Road, Indiranagar" },
  { key: "opening_hours", label: "Hours", icon: Clock, placeholder: "Mo-Su 06:00-22:00" },
];

const SCORE_LABELS = {
  has_phone: "Phone number",
  has_website: "Website",
  has_address: "Street address",
  has_opening_hours: "Opening hours",
  multi_branch: "Multi-branch brand",
  has_decision_maker: "Decision-maker",
};

const getScoreColor = (score) => {
  if (score >= 60) return "#10b981";
  if (score >= 30) return "#f59e0b";
  return "#ef4444";
};

export default function LeadDrawer({ leadId, onClose, onLeadUpdated }) {
  const [lead, setLead] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Inline verification form state
  const [editingField, setEditingField] = useState(null);
  const [fieldValue, setFieldValue] = useState("");
  const [dataSource, setDataSource] = useState("PHONE_CALL");
  const [verStatus, setVerStatus] = useState("VERIFIED");
  const [saving, setSaving] = useState(false);

  // Add contact form state
  const [showContactForm, setShowContactForm] = useState(false);
  const [contactForm, setContactForm] = useState({
    full_name: "",
    role: "OWNER",
    phone: "",
    is_decision_maker: true,
  });

  // Add to pipeline state
  const [dealValue, setDealValue] = useState("");
  const [pipelineSaving, setPipelineSaving] = useState(false);

  const loadLead = async () => {
    if (!leadId) return;
    setLoading(true);
    setError("");
    try {
      const res = await api.get(`/locations/${leadId}/`);
      setLead(res.data);
      return res.data;
    } catch {
      setError("Failed to load lead details.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setEditingField(null);
    setShowContactForm(false);
    setDealValue("");
    if (leadId) loadLead();
  }, [leadId]);

  if (!leadId) return null;

  const startEditing = (fieldKey, currentVal) => {
    setEditingField(fieldKey);
    setFieldValue(currentVal || "");
    setDataSource("PHONE_CALL");
    setVerStatus("VERIFIED");
    setError("");
  };

  const handleSaveField = async (e) => {
    e.preventDefault();
    if (!editingField) return;
    setSaving(true);
    setError("");
    try {
      const res = await api.post(`/locations/${leadId}/verify/`, {
        field_name: editingField,
        value: fieldValue.trim() || null,
        data_source: dataSource,
        verification_status: verStatus,
      });
      setLead(res.data);
      setEditingField(null);
      onLeadUpdated?.(res.data);
    } catch (err) {
      setError(err.response?.data?.error || "Could not save field.");
    } finally {
      setSaving(false);
    }
  };

  const handleAddContact = async (e) => {
    e.preventDefault();
    if (!contactForm.full_name.trim() || !lead) return;
    setSaving(true);
    setError("");
    try {
      await api.post("/contacts/", {
        business: lead.business.id,
        location: lead.id,
        full_name: contactForm.full_name.trim(),
        role: contactForm.role,
        phone: contactForm.phone.trim() || null,
        is_decision_maker: contactForm.is_decision_maker,
        data_source: "PHONE_CALL",
        verification_status: "VERIFIED",
      });
      const updated = await loadLead();
      if (updated) onLeadUpdated?.(updated);
      setShowContactForm(false);
      setContactForm({ full_name: "", role: "OWNER", phone: "", is_decision_maker: true });
    } catch {
      setError("Could not add contact.");
    } finally {
      setSaving(false);
    }
  };

  const handleAddToPipeline = async () => {
    if (!lead) return;
    setPipelineSaving(true);
    setError("");
    try {
      await api.post("/opportunities/", {
        location: lead.id,
        stage: "NEW_LEAD",
        estimated_value_inr: dealValue ? Number(dealValue) : null,
      });
      const updated = await loadLead();
      if (updated) onLeadUpdated?.(updated);
    } catch {
      setError("Could not add lead to pipeline.");
    } finally {
      setPipelineSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[1000] flex justify-end">
      {/* Backdrop — z-[1000] keeps the drawer above Leaflet map controls */}
      <div className="fixed inset-0 bg-black/60" onClick={onClose} />

      {/* Drawer Panel */}
      <aside className="relative z-[1001] w-full max-w-lg bg-slate-900 border-l border-slate-800 h-full overflow-y-auto shadow-2xl flex flex-col">
        {/* Header */}
        <div className="sticky top-0 bg-slate-900/95 backdrop-blur border-b border-slate-800 px-5 py-4 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-white leading-tight">
              {lead?.business?.name || "Loading..."}
            </h2>
            {lead && (
              <p className="text-xs text-slate-400 mt-1">
                {lead.locality}, {lead.city} •{" "}
                <span className="capitalize">{lead.business.category}</span>
                {lead.business.branch_count > 1 && (
                  <span className="ml-2 text-emerald-400">
                    {lead.business.branch_count} branches
                  </span>
                )}
              </p>
            )}
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-6 flex-1">
          {error && (
            <p className="text-xs text-red-400 bg-red-950/50 border border-red-900 px-3 py-2 rounded-lg">
              {error}
            </p>
          )}

          {loading && !lead ? (
            <p className="text-sm text-slate-400">Loading lead profile...</p>
          ) : lead ? (
            <>
              {/* Score Metrics */}
              <div className="grid grid-cols-3 gap-2">
                <div className="bg-slate-800/70 border border-slate-700/70 rounded-lg p-3 text-center">
                  <div
                    className="text-2xl font-bold"
                    style={{ color: getScoreColor(lead.lead_score) }}
                  >
                    {lead.lead_score}
                  </div>
                  <div className="text-[11px] text-slate-400">Lead Score</div>
                </div>
                <div className="bg-slate-800/70 border border-slate-700/70 rounded-lg p-3 text-center">
                  <div className="text-2xl font-bold text-white">
                    {lead.max_potential_score}
                  </div>
                  <div className="text-[11px] text-slate-400">Max Potential</div>
                </div>
                <div className="bg-slate-800/70 border border-slate-700/70 rounded-lg p-3 text-center">
                  <div className="text-2xl font-bold text-sky-400">
                    {lead.data_completeness_pct}%
                  </div>
                  <div className="text-[11px] text-slate-400">Complete</div>
                </div>
              </div>

              {/* CRM Pipeline Action */}
              <section className="bg-slate-800/50 border border-slate-700/70 rounded-lg p-3.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-300 mb-2">
                  <Briefcase className="w-4 h-4 text-emerald-400" />
                  CRM Pipeline
                </div>
                {lead.opportunity_id ? (
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-300">Current stage:</span>
                    <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                      {(lead.pipeline_stage || "NEW_LEAD").replaceAll("_", " ")}
                    </span>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <input
                      type="number"
                      placeholder="Est. value (₹, optional)"
                      value={dealValue}
                      onChange={(e) => setDealValue(e.target.value)}
                      className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                    />
                    <button
                      onClick={handleAddToPipeline}
                      disabled={pipelineSaving}
                      className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs disabled:opacity-50"
                    >
                      {pipelineSaving ? "Adding..." : "Add to Pipeline"}
                    </button>
                  </div>
                )}
              </section>

              {/* Inline Verified Fields */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Details & Verification
                  </h3>
                  <span className="text-[11px] text-slate-400">
                    Status:{" "}
                    <span className="text-slate-200">{lead.verification_status}</span>
                  </span>
                </div>

                <div className="divide-y divide-slate-800 border border-slate-800 rounded-lg overflow-hidden">
                  {EDITABLE_FIELDS.map(({ key, label, icon: Icon, placeholder }) => {
                    const value = lead[key];
                    const isEditing = editingField === key;
                    return (
                      <div key={key} className="p-3 bg-slate-950/40">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <Icon className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                            <div className="min-w-0">
                              <div className="text-[11px] text-slate-400">{label}</div>
                              {value ? (
                                <div className="text-sm text-white break-words">{value}</div>
                              ) : (
                                <div className="text-xs text-slate-500 italic">Not collected</div>
                              )}
                            </div>
                          </div>
                          {!isEditing && (
                            <button
                              onClick={() => startEditing(key, value)}
                              className="flex items-center gap-1 text-xs text-emerald-400 hover:text-emerald-300 shrink-0"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              {value ? "Edit" : "Add"}
                            </button>
                          )}
                        </div>

                        {isEditing && (
                          <form onSubmit={handleSaveField} className="mt-3 space-y-2">
                            <input
                              type="text"
                              autoFocus
                              placeholder={placeholder}
                              value={fieldValue}
                              onChange={(e) => setFieldValue(e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-sm text-white"
                            />
                            <div className="grid grid-cols-2 gap-2">
                              <select
                                value={dataSource}
                                onChange={(e) => setDataSource(e.target.value)}
                                className="px-2 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs text-white"
                              >
                                <option value="PHONE_CALL">Phone Call</option>
                                <option value="PUBLIC_WEBSITE">Public Website</option>
                                <option value="FIELD_VISIT">Field Visit</option>
                                <option value="MANUAL">Manual Entry</option>
                              </select>
                              <select
                                value={verStatus}
                                onChange={(e) => setVerStatus(e.target.value)}
                                className="px-2 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs text-white"
                              >
                                <option value="VERIFIED">Verified</option>
                                <option value="ESTIMATED">Estimated</option>
                                <option value="UNAVAILABLE">Unavailable</option>
                              </select>
                            </div>
                            <div className="flex gap-2 justify-end">
                              <button
                                type="button"
                                onClick={() => setEditingField(null)}
                                className="px-3 py-1 text-xs text-slate-400 hover:text-white"
                              >
                                Cancel
                              </button>
                              <button
                                type="submit"
                                disabled={saving}
                                className="px-3 py-1 rounded-lg bg-emerald-500 text-slate-950 font-semibold text-xs disabled:opacity-50"
                              >
                                {saving ? "Saving..." : "Save & Verify"}
                              </button>
                            </div>
                          </form>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Transparent Score Breakdown */}
              <section className="space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Score Breakdown
                </h3>
                <div className="space-y-1.5">
                  {Object.entries(lead.score_breakdown || {}).map(([key, info]) => {
                    const earned = info.status === "EARNED";
                    return (
                      <div
                        key={key}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-800/40 border border-slate-800 text-xs"
                      >
                        <div>
                          <div className="font-medium text-slate-200">
                            {SCORE_LABELS[key] || key}
                          </div>
                          <div className="text-[11px] text-slate-400">{info.reason}</div>
                        </div>
                        <span
                          className={`font-bold shrink-0 px-2 py-0.5 rounded-full ${
                            earned
                              ? "bg-emerald-500/20 text-emerald-300"
                              : info.status === "UNKNOWN"
                              ? "bg-amber-500/20 text-amber-300"
                              : "bg-slate-700 text-slate-300"
                          }`}
                        >
                          {earned ? `+${info.points}` : `0/${info.max ?? 0}`}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Decision-Maker Contacts */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Contacts ({lead.contacts?.length || 0})
                  </h3>
                  <button
                    onClick={() => setShowContactForm((v) => !v)}
                    className="flex items-center gap-1 text-xs text-emerald-400 hover:text-emerald-300"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    {showContactForm ? "Close" : "Add Contact"}
                  </button>
                </div>

                {showContactForm && (
                  <form
                    onSubmit={handleAddContact}
                    className="p-3 rounded-lg bg-slate-800/60 border border-slate-700 space-y-2"
                  >
                    <input
                      type="text"
                      required
                      placeholder="Full name"
                      value={contactForm.full_name}
                      onChange={(e) =>
                        setContactForm({ ...contactForm, full_name: e.target.value })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={contactForm.role}
                        onChange={(e) =>
                          setContactForm({ ...contactForm, role: e.target.value })
                        }
                        className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                      >
                        <option value="OWNER">Owner / Founder</option>
                        <option value="MANAGER">Manager</option>
                        <option value="SALES">Front Desk / Sales</option>
                        <option value="OTHER">Other</option>
                      </select>
                      <input
                        type="text"
                        placeholder="Phone (optional)"
                        value={contactForm.phone}
                        onChange={(e) =>
                          setContactForm({ ...contactForm, phone: e.target.value })
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                      />
                    </div>
                    <label className="flex items-center gap-2 text-xs text-slate-300">
                      <input
                        type="checkbox"
                        checked={contactForm.is_decision_maker}
                        onChange={(e) =>
                          setContactForm({
                            ...contactForm,
                            is_decision_maker: e.target.checked,
                          })
                        }
                      />
                      Decision-maker (+20 lead score)
                    </label>
                    <button
                      type="submit"
                      disabled={saving}
                      className="w-full py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-semibold text-xs disabled:opacity-50"
                    >
                      Save Contact
                    </button>
                  </form>
                )}

                {lead.contacts?.length ? (
                  <div className="space-y-2">
                    {lead.contacts.map((c) => (
                      <div
                        key={c.id}
                        className="p-3 rounded-lg bg-slate-800/40 border border-slate-800 flex items-center justify-between"
                      >
                        <div>
                          <div className="text-sm font-medium text-white flex items-center gap-1.5">
                            {c.full_name}
                            {c.is_decision_maker && (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                            )}
                          </div>
                          <div className="text-xs text-slate-400">
                            {c.role}
                            {c.phone ? ` • ${c.phone}` : ""}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 italic">No contacts logged yet.</p>
                )}
              </section>

              {/* Verification Audit Log */}
              <section className="space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5" />
                  Verification Audit Log ({lead.verification_logs?.length || 0})
                </h3>
                {lead.verification_logs?.length ? (
                  <div className="space-y-2">
                    {lead.verification_logs.map((log) => (
                      <div
                        key={log.id}
                        className="p-2.5 rounded-lg bg-slate-950/50 border border-slate-800 text-xs"
                      >
                        <div className="flex justify-between text-slate-300">
                          <span className="font-medium capitalize">{log.field_name}</span>
                          <span className="text-[11px] text-slate-500">
                            {new Date(log.verified_at).toLocaleString("en-IN", {
                              dateStyle: "medium",
                              timeStyle: "short",
                            })}
                          </span>
                        </div>
                        <div className="text-slate-400 mt-0.5 break-words">
                          <span className="line-through text-slate-500">
                            {log.old_value || "empty"}
                          </span>{" "}
                          → <span className="text-emerald-300">{log.new_value || "empty"}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {log.data_source} • by {log.verified_by_username || "system"}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 italic">No verification edits yet.</p>
                )}
              </section>
            </>
          ) : null}
        </div>
      </aside>
    </div>
  );
}