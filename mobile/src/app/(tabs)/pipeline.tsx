import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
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
import { formatINR, formatStage, Opportunity, PIPELINE_STAGES } from '../../lib/leads';

function getOppTitle(opp: Opportunity): string {
  if (opp.business_name) return opp.business_name;
  if (opp.location_name) return opp.location_name;
  if (opp.location && typeof opp.location === 'object') {
    return opp.location.business_name || opp.location.name || 'Opportunity';
  }
  return `Opportunity #${opp.id}`;
}

export default function PipelineScreen() {
  const [items, setItems] = useState<Opportunity[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [stageFilter, setStageFilter] = useState<string>('ALL');

  const [selected, setSelected] = useState<Opportunity | null>(null);
  const [pickingLost, setPickingLost] = useState(false);
  const [lostReason, setLostReason] = useState('');
  const [saving, setSaving] = useState(false);

  const loadOpportunities = useCallback(async () => {
    try {
      const data = await apiFetch<any>('/opportunities/');
      const list: Opportunity[] = Array.isArray(data) ? data : data?.results ?? [];
      setItems(list);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load pipeline');
    }
  }, []);

  useEffect(() => {
    (async () => {
      setLoading(true);
      await loadOpportunities();
      setLoading(false);
    })();
  }, [loadOpportunities]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadOpportunities();
    setRefreshing(false);
  };

  const filtered = useMemo(() => {
    if (stageFilter === 'ALL') return items;
    return items.filter((item) => item.stage === stageFilter);
  }, [items, stageFilter]);

  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const item of items) {
      const key = item.stage || 'UNKNOWN';
      map[key] = (map[key] || 0) + 1;
    }
    return map;
  }, [items]);

  const moveStage = async (opp: Opportunity, nextStage: string, reason?: string) => {
    setSaving(true);
    try {
      const body: Record<string, unknown> = { stage: nextStage };
      if (nextStage === 'LOST') {
        body.lost_reason = reason?.trim() || '';
      }
      await apiFetch(`/opportunities/${opp.id}/`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      setSelected(null);
      setPickingLost(false);
      setLostReason('');
      await loadOpportunities();
    } catch (err) {
      Alert.alert('Update failed', err instanceof Error ? err.message : 'Could not update stage');
    } finally {
      setSaving(false);
    }
  };

  const handleStageTap = (stage: string) => {
    if (!selected) return;
    if (stage === 'LOST') {
      setPickingLost(true);
      return;
    }
    moveStage(selected, stage);
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>Pipeline</Text>
        <Text style={styles.count}>{items.length} deals</Text>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.chipsScroll}
        contentContainerStyle={styles.chips}
      >
        <Pressable
          style={[styles.chip, stageFilter === 'ALL' && styles.chipActive]}
          onPress={() => setStageFilter('ALL')}
        >
          <Text style={[styles.chipText, stageFilter === 'ALL' && styles.chipTextActive]}>
            All ({items.length})
          </Text>
        </Pressable>
        {PIPELINE_STAGES.map((stage) => {
          const active = stageFilter === stage;
          const n = counts[stage] || 0;
          return (
            <Pressable
              key={stage}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => setStageFilter(stage)}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {formatStage(stage)} ({n})
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {loading ? (
        <ActivityIndicator color="#10b981" size="large" style={{ marginTop: 40 }} />
      ) : error && items.length === 0 ? (
        <View style={styles.centerBox}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable style={styles.primaryBtn} onPress={onRefresh}>
            <Text style={styles.primaryBtnText}>Retry</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={filtered}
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
          renderItem={({ item }) => (
            <Pressable
              style={styles.card}
              onPress={() => {
                setSelected(item);
                setPickingLost(false);
                setLostReason(item.lost_reason || '');
              }}
            >
              <View style={styles.cardTop}>
                <Text style={styles.cardTitle} numberOfLines={2}>
                  {getOppTitle(item)}
                </Text>
                {item.estimated_value_inr ? (
                  <Text style={styles.valueText}>{formatINR(item.estimated_value_inr)}</Text>
                ) : null}
              </View>
              <View style={styles.metaRow}>
                <Text
                  style={[
                    styles.stagePill,
                    item.stage === 'WON' && styles.stageWon,
                    item.stage === 'LOST' && styles.stageLost,
                  ]}
                >
                  {formatStage(item.stage)}
                </Text>
                <Text style={styles.moveHint}>Tap to move stage</Text>
              </View>
              {item.notes ? (
                <Text style={styles.notes} numberOfLines={2}>
                  {item.notes}
                </Text>
              ) : null}
            </Pressable>
          )}
          ListEmptyComponent={
            <View style={styles.centerBox}>
              <Text style={styles.emptyTitle}>No opportunities yet</Text>
              <Text style={styles.emptySub}>
                Opportunities created in ProspectMap will appear here. Pull down to refresh.
              </Text>
            </View>
          }
        />
      )}

      <Modal
        visible={Boolean(selected)}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!saving) setSelected(null);
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalBackdrop}
        >
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle} numberOfLines={1}>
                {selected ? getOppTitle(selected) : ''}
              </Text>
              <Pressable onPress={() => !saving && setSelected(null)} hitSlop={10}>
                <Text style={styles.closeText}>✕</Text>
              </Pressable>
            </View>

            {pickingLost ? (
              <View style={styles.lostForm}>
                <Text style={styles.label}>Lost reason (required)</Text>
                <TextInput
                  style={styles.reasonInput}
                  value={lostReason}
                  onChangeText={setLostReason}
                  placeholder="e.g. Budget, competitor, no response..."
                  placeholderTextColor="#64748b"
                  multiline
                />
                <View style={styles.lostActions}>
                  <Pressable
                    style={styles.secondaryBtn}
                    onPress={() => setPickingLost(false)}
                    disabled={saving}
                  >
                    <Text style={styles.secondaryBtnText}>Back</Text>
                  </Pressable>
                  <Pressable
                    style={[
                      styles.dangerBtn,
                      (!lostReason.trim() || saving) && styles.disabledBtn,
                    ]}
                    disabled={!lostReason.trim() || saving}
                    onPress={() => selected && moveStage(selected, 'LOST', lostReason)}
                  >
                    {saving ? (
                      <ActivityIndicator color="#fff" />
                    ) : (
                      <Text style={styles.dangerBtnText}>Mark Lost</Text>
                    )}
                  </Pressable>
                </View>
              </View>
            ) : (
              <ScrollView contentContainerStyle={styles.stageList}>
                {PIPELINE_STAGES.map((stage) => {
                  const isCurrent = selected?.stage === stage;
                  return (
                    <Pressable
                      key={stage}
                      style={[styles.stageOption, isCurrent && styles.stageOptionActive]}
                      disabled={saving}
                      onPress={() => handleStageTap(stage)}
                    >
                      <Text style={[styles.stageOptionText, isCurrent && styles.stageOptionTextActive]}>
                        {formatStage(stage)}
                      </Text>
                      {isCurrent ? <Text style={styles.currentTag}>Current</Text> : null}
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}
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
  chipsScroll: { flexGrow: 0, maxHeight: 46 },
  chips: { paddingHorizontal: 16, gap: 8, alignItems: 'center' },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#111c27',
    borderWidth: 1,
    borderColor: '#263849',
  },
  chipActive: { backgroundColor: '#10b981', borderColor: '#10b981' },
  chipText: { color: '#cbd5e1', fontSize: 12, fontWeight: '600' },
  chipTextActive: { color: '#052e22' },
  list: { padding: 16, gap: 12 },
  card: {
    backgroundColor: '#111c27',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1f2e3d',
    padding: 15,
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  cardTitle: { color: '#f1f5f9', fontSize: 16, fontWeight: '600', flex: 1 },
  valueText: { color: '#10b981', fontSize: 15, fontWeight: '700' },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 },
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
  stageWon: { backgroundColor: '#064e3b', color: '#6ee7b7' },
  stageLost: { backgroundColor: '#450a0a', color: '#fca5a5' },
  moveHint: { color: '#64748b', fontSize: 11 },
  notes: { color: '#94a3b8', fontSize: 13, marginTop: 8 },
  centerBox: { padding: 32, alignItems: 'center', gap: 8 },
  emptyTitle: { color: '#e2e8f0', fontSize: 16, fontWeight: '600' },
  emptySub: { color: '#94a3b8', fontSize: 13, textAlign: 'center', lineHeight: 19 },
  errorText: { color: '#f87171', fontSize: 14, textAlign: 'center' },
  primaryBtn: { backgroundColor: '#10b981', paddingHorizontal: 20, paddingVertical: 10, borderRadius: 8 },
  primaryBtnText: { color: '#052e22', fontWeight: '700' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.68)', justifyContent: 'flex-end' },
  modalSheet: {
    backgroundColor: '#111c27',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    borderColor: '#263849',
    maxHeight: '80%',
    paddingBottom: 26,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#1f2e3d',
  },
  modalTitle: { color: '#f1f5f9', fontSize: 18, fontWeight: '700', flex: 1 },
  closeText: { color: '#94a3b8', fontSize: 20, paddingLeft: 12 },
  stageList: { padding: 16, gap: 8 },
  stageOption: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#0b1117',
    borderWidth: 1,
    borderColor: '#263849',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  stageOptionActive: { borderColor: '#10b981' },
  stageOptionText: { color: '#e2e8f0', fontSize: 15, fontWeight: '600' },
  stageOptionTextActive: { color: '#10b981' },
  currentTag: { color: '#10b981', fontSize: 12, fontWeight: '600' },
  lostForm: { padding: 20, gap: 12 },
  label: { color: '#cbd5e1', fontSize: 13, fontWeight: '600' },
  reasonInput: {
    backgroundColor: '#0b1117',
    borderWidth: 1,
    borderColor: '#263849',
    borderRadius: 10,
    color: '#f1f5f9',
    padding: 12,
    minHeight: 88,
    textAlignVertical: 'top',
    fontSize: 14,
  },
  lostActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  secondaryBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  secondaryBtnText: { color: '#e2e8f0', fontWeight: '600' },
  dangerBtn: {
    flex: 1,
    backgroundColor: '#dc2626',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  dangerBtnText: { color: '#fff', fontWeight: '700' },
  disabledBtn: { opacity: 0.5 },
});