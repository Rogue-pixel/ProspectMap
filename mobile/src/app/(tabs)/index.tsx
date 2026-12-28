import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { apiFetch } from '../../lib/api';
import {
  formatStage,
  getLeadCoords,
  getLeadMeta,
  getLeadName,
  getLeadPhone,
  getLeadScore,
  getScoreColor,
  Lead,
} from '../../lib/leads';

type ScoreTier = 'ALL' | 'HOT' | 'WARM' | 'LOW';
type ActivePanel = 'NONE' | 'VERIFY' | 'PIPELINE';
type VerifyField = 'phone' | 'website' | 'address';
type InitialStage = 'NEW_LEAD' | 'QUALIFIED' | 'CONTACTED';

const TIERS: { key: ScoreTier; label: string }[] = [
  { key: 'ALL', label: 'All' },
  { key: 'HOT', label: 'Hot 60+' },
  { key: 'WARM', label: 'Warm 30-59' },
  { key: 'LOW', label: 'Low <30' },
];

const VERIFY_FIELDS: {
  key: VerifyField;
  label: string;
  placeholder: string;
  keyboard: 'phone-pad' | 'url' | 'default';
}[] = [
  { key: 'phone', label: 'Phone', placeholder: '+91 98765 43210', keyboard: 'phone-pad' },
  { key: 'website', label: 'Website', placeholder: 'https://example.com', keyboard: 'url' },
  { key: 'address', label: 'Address', placeholder: 'Street, locality, Bengaluru', keyboard: 'default' },
];

const INITIAL_STAGES: InitialStage[] = ['NEW_LEAD', 'QUALIFIED', 'CONTACTED'];

function getLeadWebsite(lead: Lead): string {
  if (typeof lead.website === 'string' && lead.website.trim()) return lead.website.trim();
  if (typeof lead.business?.website === 'string' && lead.business.website.trim()) {
    return lead.business.website.trim();
  }
  return '';
}

function getFieldCurrentValue(lead: Lead, field: VerifyField): string {
  if (field === 'phone') return getLeadPhone(lead);
  if (field === 'website') return getLeadWebsite(lead);
  return typeof lead.address === 'string' ? lead.address : '';
}

export default function DiscoverScreen() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [tier, setTier] = useState<ScoreTier>('ALL');
  const [selected, setSelected] = useState<Lead | null>(null);
  const [showRawJson, setShowRawJson] = useState(false);

  const [activePanel, setActivePanel] = useState<ActivePanel>('NONE');
  const [verifyField, setVerifyField] = useState<VerifyField>('phone');
  const [verifyValue, setVerifyValue] = useState('');
  const [oppStage, setOppStage] = useState<InitialStage>('QUALIFIED');
  const [oppValue, setOppValue] = useState('');
  const [oppNotes, setOppNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');

  const fetchPage = useCallback(async (pageNum: number, append: boolean) => {
    try {
      const data = await apiFetch<any>(`/locations/?page=${pageNum}`);
      const items: Lead[] = Array.isArray(data) ? data : data?.results ?? [];
      setLeads((prev) => {
        if (!append) return items;
        const existing = new Set(prev.map((l) => String(l.id)));
        return [...prev, ...items.filter((l) => !existing.has(String(l.id)))];
      });
      setHasNext(Boolean(!Array.isArray(data) && data?.next));
      setPage(pageNum);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load leads');
    }
  }, []);

  useEffect(() => {
    (async () => {
      setLoading(true);
      await fetchPage(1, false);
      setLoading(false);
    })();
  }, [fetchPage]);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchPage(1, false);
    setRefreshing(false);
  };

  const onLoadMore = async () => {
    if (!hasNext || loadingMore) return;
    setLoadingMore(true);
    await fetchPage(page + 1, true);
    setLoadingMore(false);
  };

  const openLeadModal = (item: Lead) => {
    setSelected(item);
    setShowRawJson(false);
    setActivePanel('NONE');
    setVerifyField('phone');
    setVerifyValue(getLeadPhone(item));
    setOppStage('QUALIFIED');
    setOppValue('');
    setOppNotes('');
    setActionError('');
    setActionSuccess('');
  };

  const refreshSingleLead = async (leadId: number | string) => {
    try {
      const updated = await apiFetch<Lead>(`/locations/${leadId}/`);
      if (updated && updated.id != null) {
        setSelected(updated);
        setLeads((prev) =>
          prev.map((item) => (String(item.id) === String(leadId) ? updated : item))
        );
      }
    } catch {
      await fetchPage(1, false);
    }
  };

  const handleToggleVerify = () => {
    if (!selected) return;
    setActionError('');
    setActionSuccess('');
    if (activePanel === 'VERIFY') {
      setActivePanel('NONE');
      return;
    }
    setVerifyValue(getFieldCurrentValue(selected, verifyField));
    setActivePanel('VERIFY');
  };

  const handleSelectVerifyField = (field: VerifyField) => {
    setVerifyField(field);
    setActionError('');
    if (selected) {
      setVerifyValue(getFieldCurrentValue(selected, field));
    }
  };

  const handleSaveVerification = async () => {
    if (!selected) return;
    const trimmed = verifyValue.trim();
    if (!trimmed) {
      setActionError('Enter a value before saving.');
      return;
    }
    setSaving(true);
    setActionError('');
    setActionSuccess('');
    try {
      await apiFetch(`/locations/${selected.id}/verify/`, {
        method: 'POST',
        body: JSON.stringify({
          field_name: verifyField,
          value: trimmed,
          data_source: 'MANUAL',
          verification_status: 'VERIFIED',
        }),
      });
      await refreshSingleLead(selected.id);
      setActivePanel('NONE');
      setActionSuccess(`Verified ${verifyField} and recalculated score.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePipeline = () => {
    setActionError('');
    setActionSuccess('');
    setActivePanel((prev) => (prev === 'PIPELINE' ? 'NONE' : 'PIPELINE'));
  };

  const handleCreateOpportunity = async () => {
    if (!selected) return;
    const payload: Record<string, unknown> = {
      location: selected.id,
      stage: oppStage,
    };
    if (oppValue.trim()) {
      const parsed = Number(oppValue.replace(/[^\d.]/g, ''));
      if (!Number.isFinite(parsed) || parsed < 0) {
        setActionError('Enter a valid amount for estimated value.');
        return;
      }
      payload.estimated_value_inr = parsed;
    }
    if (oppNotes.trim()) {
      payload.notes = oppNotes.trim();
    }

    setSaving(true);
    setActionError('');
    setActionSuccess('');
    try {
      await apiFetch('/opportunities/', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await refreshSingleLead(selected.id);
      setOppValue('');
      setOppNotes('');
      setActivePanel('NONE');
      setActionSuccess('Added to Pipeline. Pull to refresh in the Pipeline tab to view it.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not add to Pipeline.');
    } finally {
      setSaving(false);
    }
  };

  const filteredLeads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leads.filter((lead) => {
      const score = getLeadScore(lead);
      if (tier === 'HOT' && (score === null || score < 60)) return false;
      if (tier === 'WARM' && (score === null || score < 30 || score >= 60)) return false;
      if (tier === 'LOW' && (score === null || score >= 30)) return false;

      if (!q) return true;
      const haystack = [
        getLeadName(lead),
        getLeadMeta(lead),
        getLeadPhone(lead),
        lead.address || '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [leads, search, tier]);

  const openCall = (phone: string) => {
    Linking.openURL(`tel:${phone.replace(/[^\d+]/g, '')}`).catch(() => {});
  };

  const openMaps = (lead: Lead) => {
    const coords = getLeadCoords(lead);
    const query = coords
      ? `${coords.lat},${coords.lng}`
      : encodeURIComponent(`${getLeadName(lead)} ${lead.address || lead.locality || 'Bengaluru'}`);
    Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${query}`).catch(() => {});
  };

  const selectedPhone = selected ? getLeadPhone(selected) : '';
  const selectedWebsite = selected ? getLeadWebsite(selected) : '';
  const selectedScore = selected ? getLeadScore(selected) : null;
  const activeVerifyMeta = VERIFY_FIELDS.find((f) => f.key === verifyField) ?? VERIFY_FIELDS[0];

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>Discover</Text>
        <Text style={styles.count}>
          {filteredLeads.length} / {leads.length} loaded
        </Text>
      </View>

      <View style={styles.controls}>
        <TextInput
          style={styles.searchInput}
          value={search}
          onChangeText={setSearch}
          placeholder="Search gym, locality, or phone..."
          placeholderTextColor="#64748b"
          clearButtonMode="while-editing"
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {TIERS.map((item) => {
            const active = tier === item.key;
            return (
              <Pressable
                key={item.key}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setTier(item.key)}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {loading ? (
        <ActivityIndicator color="#10b981" size="large" style={{ marginTop: 40 }} />
      ) : error && leads.length === 0 ? (
        <View style={styles.centerBox}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable style={styles.primaryBtn} onPress={onRefresh}>
            <Text style={styles.primaryBtnText}>Retry</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={filteredLeads}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor="#10b981"
              colors={['#10b981']}
            />
          }
          renderItem={({ item }) => {
            const score = getLeadScore(item);
            const phone = getLeadPhone(item);
            return (
              <Pressable style={styles.card} onPress={() => openLeadModal(item)}>
                <View style={styles.cardTop}>
                  <Text style={styles.leadName} numberOfLines={2}>
                    {getLeadName(item)}
                  </Text>
                  {score !== null ? (
                    <View style={[styles.scoreBadge, { borderColor: getScoreColor(score) }]}>
                      <Text style={[styles.scoreText, { color: getScoreColor(score) }]}>
                        {score}
                      </Text>
                    </View>
                  ) : null}
                </View>

                <Text style={styles.leadMeta} numberOfLines={2}>
                  {getLeadMeta(item)}
                </Text>

                <View style={styles.cardFooter}>
                  {item.pipeline_stage ? (
                    <Text style={styles.stagePill}>{formatStage(item.pipeline_stage)}</Text>
                  ) : (
                    <View />
                  )}
                  {phone ? <Text style={styles.phoneTag}>{phone}</Text> : null}
                </View>
              </Pressable>
            );
          }}
          ListEmptyComponent={
            <Text style={styles.emptyText}>No leads match your current filter.</Text>
          }
          ListFooterComponent={
            hasNext ? (
              <Pressable
                style={styles.loadMoreBtn}
                onPress={onLoadMore}
                disabled={loadingMore}
              >
                {loadingMore ? (
                  <ActivityIndicator color="#10b981" />
                ) : (
                  <Text style={styles.loadMoreText}>Load more leads</Text>
                )}
              </Pressable>
            ) : null
          }
        />
      )}

      <Modal
        visible={Boolean(selected)}
        transparent
        animationType="slide"
        onRequestClose={() => !saving && setSelected(null)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalBackdrop}
        >
          <View style={styles.modalSheet}>
            {selected ? (
              <ScrollView
                contentContainerStyle={styles.modalBody}
                keyboardShouldPersistTaps="handled"
              >
                <View style={styles.modalHeader}>
                  <Text style={styles.modalTitle} numberOfLines={2}>
                    {getLeadName(selected)}
                  </Text>
                  <Pressable onPress={() => !saving && setSelected(null)} hitSlop={10}>
                    <Text style={styles.closeText}>✕</Text>
                  </Pressable>
                </View>

                <View style={styles.detailRow}>
                  {selectedScore !== null ? (
                    <View style={[styles.scoreBadge, { borderColor: getScoreColor(selectedScore) }]}>
                      <Text style={[styles.scoreText, { color: getScoreColor(selectedScore) }]}>
                        Score: {selectedScore}
                        {typeof selected.max_potential_score === 'number'
                          ? ` / ${selected.max_potential_score}`
                          : ''}
                      </Text>
                    </View>
                  ) : null}
                  {selected.pipeline_stage ? (
                    <Text style={styles.stagePill}>{formatStage(selected.pipeline_stage)}</Text>
                  ) : null}
                </View>

                {actionSuccess ? <Text style={styles.inlineSuccess}>{actionSuccess}</Text> : null}
                {actionError ? <Text style={styles.inlineError}>{actionError}</Text> : null}

                <Text style={styles.detailLabel}>Location / Category</Text>
                <Text style={styles.detailValue}>{getLeadMeta(selected)}</Text>

                {selected.address ? (
                  <>
                    <Text style={styles.detailLabel}>Address</Text>
                    <Text style={styles.detailValue}>{selected.address}</Text>
                  </>
                ) : null}

                {selectedPhone ? (
                  <>
                    <Text style={styles.detailLabel}>Phone</Text>
                    <Text style={styles.detailValue}>{selectedPhone}</Text>
                  </>
                ) : null}

                {selectedWebsite ? (
                  <>
                    <Text style={styles.detailLabel}>Website</Text>
                    <Text style={styles.detailValue}>{selectedWebsite}</Text>
                  </>
                ) : null}

                {typeof selected.data_completeness_pct === 'number' ? (
                  <>
                    <Text style={styles.detailLabel}>Completeness</Text>
                    <Text style={styles.detailValue}>{selected.data_completeness_pct}%</Text>
                  </>
                ) : null}

                <View style={styles.actionRow}>
                  {selectedPhone ? (
                    <Pressable style={styles.primaryBtn} onPress={() => openCall(selectedPhone)}>
                      <Text style={styles.primaryBtnText}>Call</Text>
                    </Pressable>
                  ) : null}
                  <Pressable style={styles.secondaryBtn} onPress={() => openMaps(selected)}>
                    <Text style={styles.secondaryBtnText}>Open in Maps</Text>
                  </Pressable>
                </View>

                <View style={styles.actionRow}>
                  <Pressable
                    style={[
                      styles.secondaryBtn,
                      activePanel === 'VERIFY' && styles.secondaryBtnActive,
                    ]}
                    onPress={handleToggleVerify}
                    disabled={saving}
                  >
                    <Text
                      style={[
                        styles.secondaryBtnText,
                        activePanel === 'VERIFY' && styles.secondaryBtnTextActive,
                      ]}
                    >
                      Verify Field
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[
                      styles.secondaryBtn,
                      activePanel === 'PIPELINE' && styles.secondaryBtnActive,
                    ]}
                    onPress={handleTogglePipeline}
                    disabled={saving}
                  >
                    <Text
                      style={[
                        styles.secondaryBtnText,
                        activePanel === 'PIPELINE' && styles.secondaryBtnTextActive,
                      ]}
                    >
                      Add to Pipeline
                    </Text>
                  </Pressable>
                </View>

                {activePanel === 'VERIFY' ? (
                  <View style={styles.panelBox}>
                    <Text style={styles.panelTitle}>Verify field & rescore</Text>
                    <View style={styles.panelChips}>
                      {VERIFY_FIELDS.map((field) => {
                        const active = verifyField === field.key;
                        return (
                          <Pressable
                            key={field.key}
                            style={[styles.chip, active && styles.chipActive]}
                            onPress={() => handleSelectVerifyField(field.key)}
                            disabled={saving}
                          >
                            <Text style={[styles.chipText, active && styles.chipTextActive]}>
                              {field.label}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                    <TextInput
                      style={styles.panelInput}
                      value={verifyValue}
                      onChangeText={setVerifyValue}
                      placeholder={activeVerifyMeta.placeholder}
                      placeholderTextColor="#64748b"
                      keyboardType={activeVerifyMeta.keyboard}
                      autoCapitalize={verifyField === 'address' ? 'sentences' : 'none'}
                      autoCorrect={false}
                    />
                    <Pressable
                      style={[styles.primaryBtn, saving && styles.disabledBtn]}
                      onPress={handleSaveVerification}
                      disabled={saving}
                    >
                      {saving ? (
                        <ActivityIndicator color="#052e22" />
                      ) : (
                        <Text style={styles.primaryBtnText}>Save & Rescore</Text>
                      )}
                    </Pressable>
                  </View>
                ) : null}

                {activePanel === 'PIPELINE' ? (
                  <View style={styles.panelBox}>
                    <Text style={styles.panelTitle}>Create pipeline opportunity</Text>
                    <View style={styles.panelChips}>
                      {INITIAL_STAGES.map((stage) => {
                        const active = oppStage === stage;
                        return (
                          <Pressable
                            key={stage}
                            style={[styles.chip, active && styles.chipActive]}
                            onPress={() => setOppStage(stage)}
                            disabled={saving}
                          >
                            <Text style={[styles.chipText, active && styles.chipTextActive]}>
                              {formatStage(stage)}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                    <TextInput
                      style={styles.panelInput}
                      value={oppValue}
                      onChangeText={setOppValue}
                      placeholder="Estimated value in ₹ (optional)"
                      placeholderTextColor="#64748b"
                      keyboardType="numeric"
                    />
                    <TextInput
                      style={[styles.panelInput, styles.notesInput]}
                      value={oppNotes}
                      onChangeText={setOppNotes}
                      placeholder="Notes (optional)"
                      placeholderTextColor="#64748b"
                      multiline
                    />
                    <Pressable
                      style={[styles.primaryBtn, saving && styles.disabledBtn]}
                      onPress={handleCreateOpportunity}
                      disabled={saving}
                    >
                      {saving ? (
                        <ActivityIndicator color="#052e22" />
                      ) : (
                        <Text style={styles.primaryBtnText}>Create Deal</Text>
                      )}
                    </Pressable>
                  </View>
                ) : null}

                <Pressable
                  style={styles.jsonToggle}
                  onPress={() => setShowRawJson((v) => !v)}
                >
                  <Text style={styles.jsonToggleText}>
                    {showRawJson ? 'Hide raw JSON' : 'Show raw JSON'}
                  </Text>
                </Pressable>

                {showRawJson ? (
                  <View style={styles.debugBox}>
                    <Text style={styles.debugText} selectable>
                      {JSON.stringify(selected, null, 2)}
                    </Text>
                  </View>
                ) : null}
              </ScrollView>
            ) : null}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0b1117' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
  },
  title: { color: '#f1f5f9', fontSize: 24, fontWeight: '700' },
  count: { color: '#94a3b8', fontSize: 13 },
  controls: { paddingHorizontal: 16, paddingBottom: 10, gap: 10 },
  searchInput: {
    backgroundColor: '#111c27',
    borderWidth: 1,
    borderColor: '#263849',
    borderRadius: 10,
    color: '#f1f5f9',
    fontSize: 15,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  chips: { gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#111c27',
    borderWidth: 1,
    borderColor: '#263849',
  },
  chipActive: { backgroundColor: '#10b981', borderColor: '#10b981' },
  chipText: { color: '#cbd5e1', fontSize: 13, fontWeight: '600' },
  chipTextActive: { color: '#052e22' },
  list: { padding: 16, paddingTop: 6, gap: 12 },
  card: {
    backgroundColor: '#111c27',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1f2e3d',
    padding: 15,
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 },
  leadName: { color: '#f1f5f9', fontSize: 16, fontWeight: '600', flex: 1 },
  scoreBadge: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    minWidth: 36,
    alignItems: 'center',
  },
  scoreText: { fontSize: 12, fontWeight: '700' },
  leadMeta: { color: '#94a3b8', fontSize: 13, marginTop: 4 },
  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 },
  stagePill: {
    color: '#cbd5e1',
    backgroundColor: '#1e293b',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    fontSize: 11,
    fontWeight: '600',
    overflow: 'hidden',
  },
  phoneTag: { color: '#64748b', fontSize: 12 },
  emptyText: { color: '#94a3b8', textAlign: 'center', marginTop: 32, fontSize: 14 },
  loadMoreBtn: {
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 4,
    marginBottom: 16,
  },
  loadMoreText: { color: '#10b981', fontWeight: '600', fontSize: 14 },
  centerBox: { padding: 24, alignItems: 'center', gap: 12 },
  errorText: { color: '#f87171', fontSize: 14, textAlign: 'center' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.68)', justifyContent: 'flex-end' },
  modalSheet: {
    backgroundColor: '#111c27',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    borderColor: '#263849',
    maxHeight: '88%',
  },
  modalBody: { padding: 20, paddingBottom: 34 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 },
  modalTitle: { color: '#f1f5f9', fontSize: 20, fontWeight: '700', flex: 1 },
  closeText: { color: '#94a3b8', fontSize: 20, paddingHorizontal: 4 },
  detailRow: { flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 12 },
  inlineSuccess: {
    color: '#6ee7b7',
    backgroundColor: '#064e3b',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
    marginTop: 12,
    overflow: 'hidden',
  },
  inlineError: {
    color: '#fca5a5',
    backgroundColor: '#450a0a',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
    marginTop: 12,
    overflow: 'hidden',
  },
  detailLabel: { color: '#64748b', fontSize: 12, fontWeight: '600', marginTop: 14, textTransform: 'uppercase' },
  detailValue: { color: '#e2e8f0', fontSize: 14, marginTop: 3 },
  actionRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
  primaryBtn: {
    flex: 1,
    backgroundColor: '#10b981',
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 18,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#052e22', fontWeight: '700', fontSize: 15 },
  secondaryBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  secondaryBtnActive: { borderColor: '#10b981', backgroundColor: '#0b2922' },
  secondaryBtnText: { color: '#e2e8f0', fontWeight: '600', fontSize: 14 },
  secondaryBtnTextActive: { color: '#6ee7b7' },
  panelBox: {
    backgroundColor: '#0b1117',
    borderWidth: 1,
    borderColor: '#263849',
    borderRadius: 12,
    padding: 14,
    marginTop: 14,
    gap: 10,
  },
  panelTitle: { color: '#f1f5f9', fontSize: 14, fontWeight: '700' },
  panelChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  panelInput: {
    backgroundColor: '#111c27',
    borderWidth: 1,
    borderColor: '#263849',
    borderRadius: 10,
    color: '#f1f5f9',
    fontSize: 15,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  notesInput: { minHeight: 72, textAlignVertical: 'top' },
  disabledBtn: { opacity: 0.6 },
  jsonToggle: { marginTop: 18, alignSelf: 'flex-start' },
  jsonToggleText: { color: '#64748b', fontSize: 12, textDecorationLine: 'underline' },
  debugBox: {
    backgroundColor: '#0b1117',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#263849',
    padding: 12,
    marginTop: 10,
  },
  debugText: {
    color: '#cbd5e1',
    fontSize: 11,
    fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
  },
});