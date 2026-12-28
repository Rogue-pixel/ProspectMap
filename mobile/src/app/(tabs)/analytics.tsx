import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatINR, formatStage } from '../../lib/leads';

type BreakdownRow = { label: string; count: number };

const LABEL_KEYS = [
  'stage',
  'pipeline_stage',
  'locality',
  'location__locality',
  'area',
  'city',
  'category',
  'business__category',
  'business_category',
  'label',
  'name',
  'key',
  'title',
] as const;

const SKIP_KEYS = new Set([
  'id',
  'count',
  'total',
  'value',
  'amount',
  'pipeline_value_inr',
  'estimated_value_inr',
]);

function pickCount(val: unknown): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (typeof val === 'string') {
    const parsed = parseFloat(val);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (val && typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    return pickCount(obj.count ?? obj.total ?? obj.value);
  }
  return 0;
}

function pickLabel(item: Record<string, unknown>): string {
  for (const key of LABEL_KEYS) {
    const val = item[key];
    if (typeof val === 'string' && val.trim()) return val.trim();
  }
  for (const [key, val] of Object.entries(item)) {
    if (!SKIP_KEYS.has(key) && typeof val === 'string' && val.trim()) {
      return val.trim();
    }
  }
  return 'Unspecified';
}

function toRows(raw: unknown, formatLabels = false): BreakdownRow[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.map((item) => {
      if (item && typeof item === 'object') {
        const obj = item as Record<string, unknown>;
        const label = pickLabel(obj);
        const count = pickCount(obj.count ?? obj.total ?? obj.value ?? 0);
        return {
          label: formatLabels ? formatStage(label) : label,
          count,
        };
      }
      const label = item != null && String(item).trim() ? String(item).trim() : 'Unspecified';
      return { label: formatLabels ? formatStage(label) : label, count: 0 };
    });
  }
  if (typeof raw === 'object') {
    return Object.entries(raw as Record<string, unknown>).map(([key, val]) => ({
      label: formatLabels ? formatStage(key) : key || 'Unspecified',
      count: pickCount(val),
    }));
  }
  return [];
}

function formatKpi(value: unknown): string {
  if (typeof value === 'number' || typeof value === 'string') return String(value);
  return '—';
}

function BreakdownSection({ title, rows }: { title: string; rows: BreakdownRow[] }) {
  if (rows.length === 0) return null;
  const max = Math.max(...rows.map((r) => r.count), 1);

  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {rows.map((row, index) => (
        <View key={`${title}-${index}-${row.label}`} style={styles.barRow}>
          <View style={styles.barLabelRow}>
            <Text style={styles.barLabel} numberOfLines={1}>
              {row.label}
            </Text>
            <Text style={styles.barCount}>{row.count}</Text>
          </View>
          <View style={styles.barTrack}>
            <View
              style={[
                styles.barFill,
                { width: `${Math.max((row.count / max) * 100, row.count > 0 ? 4 : 0)}%` },
              ]}
            />
          </View>
        </View>
      ))}
    </View>
  );
}

export default function AnalyticsScreen() {
  const { logout } = useAuth();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [showRawJson, setShowRawJson] = useState(false);

  const loadAnalytics = useCallback(async () => {
    try {
      const res = await apiFetch<any>('/analytics/overview/');
      setData(res);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load analytics');
    }
  }, []);

  useEffect(() => {
    (async () => {
      setLoading(true);
      await loadAnalytics();
      setLoading(false);
    })();
  }, [loadAnalytics]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadAnalytics();
    setRefreshing(false);
  };

  const kpis = data?.kpis ?? data ?? {};
  const byStage = toRows(data?.by_stage, true);
  const byLocality = toRows(data?.by_locality);
  const byCategory = toRows(data?.by_category);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>Analytics</Text>
      </View>

      {loading ? (
        <ActivityIndicator color="#10b981" size="large" style={{ marginTop: 40 }} />
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor="#10b981"
              colors={['#10b981']}
            />
          }
        >
          {error ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
              <Pressable style={styles.primaryBtn} onPress={onRefresh}>
                <Text style={styles.primaryBtnText}>Retry</Text>
              </Pressable>
            </View>
          ) : null}

          <View style={styles.kpiGrid}>
            <View style={styles.kpiCard}>
              <Text style={styles.kpiLabel}>Total Leads</Text>
              <Text style={styles.kpiValue}>{formatKpi(kpis.total_leads)}</Text>
            </View>
            <View style={styles.kpiCard}>
              <Text style={styles.kpiLabel}>Qualified</Text>
              <Text style={styles.kpiValue}>{formatKpi(kpis.qualified_leads)}</Text>
            </View>
            <View style={styles.kpiCard}>
              <Text style={styles.kpiLabel}>Active Deals</Text>
              <Text style={styles.kpiValue}>{formatKpi(kpis.active_opportunities)}</Text>
            </View>
            <View style={styles.kpiCard}>
              <Text style={styles.kpiLabel}>Pipeline Value</Text>
              <Text style={[styles.kpiValue, { color: '#10b981' }]}>
                {kpis.pipeline_value_inr != null ? formatINR(kpis.pipeline_value_inr) : '—'}
              </Text>
            </View>
          </View>

          <BreakdownSection title="By Stage" rows={byStage} />
          <BreakdownSection title="By Locality" rows={byLocality} />
          <BreakdownSection title="By Category" rows={byCategory} />

          <Pressable
            style={styles.jsonToggle}
            onPress={() => setShowRawJson((v) => !v)}
          >
            <Text style={styles.jsonToggleText}>
              {showRawJson ? 'Hide raw JSON' : 'Show raw JSON'}
            </Text>
          </Pressable>

          {showRawJson && data ? (
            <View style={styles.debugBox}>
              <Text style={styles.debugText} selectable>
                {JSON.stringify(data, null, 2)}
              </Text>
            </View>
          ) : null}

          <View style={styles.accountCard}>
            <Text style={styles.sectionTitle}>Account</Text>
            <Pressable style={styles.logoutBtn} onPress={logout}>
              <Text style={styles.logoutText}>Sign Out</Text>
            </Pressable>
          </View>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0b1117' },
  header: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 10 },
  title: { color: '#f1f5f9', fontSize: 24, fontWeight: '700' },
  content: { padding: 16, gap: 14, paddingBottom: 32 },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  kpiCard: {
    width: '48%',
    flexGrow: 1,
    backgroundColor: '#111c27',
    borderWidth: 1,
    borderColor: '#1f2e3d',
    borderRadius: 12,
    padding: 16,
  },
  kpiLabel: { color: '#94a3b8', fontSize: 12, fontWeight: '600' },
  kpiValue: { color: '#f1f5f9', fontSize: 22, fontWeight: '700', marginTop: 6 },
  section: {
    backgroundColor: '#111c27',
    borderWidth: 1,
    borderColor: '#1f2e3d',
    borderRadius: 12,
    padding: 16,
    gap: 12,
  },
  sectionTitle: { color: '#f1f5f9', fontSize: 15, fontWeight: '700' },
  barRow: { gap: 6 },
  barLabelRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  barLabel: { color: '#cbd5e1', fontSize: 13, flex: 1 },
  barCount: { color: '#94a3b8', fontSize: 13, fontWeight: '600' },
  barTrack: { height: 6, backgroundColor: '#1f2e3d', borderRadius: 999, overflow: 'hidden' },
  barFill: { height: '100%', backgroundColor: '#10b981', borderRadius: 999 },
  jsonToggle: { alignSelf: 'flex-start', marginTop: 2 },
  jsonToggleText: { color: '#64748b', fontSize: 12, textDecorationLine: 'underline' },
  debugBox: {
    backgroundColor: '#0f1722',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#263849',
    padding: 12,
  },
  debugText: {
    color: '#cbd5e1',
    fontSize: 11,
    fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
  },
  accountCard: {
    backgroundColor: '#111c27',
    borderWidth: 1,
    borderColor: '#1f2e3d',
    borderRadius: 12,
    padding: 16,
    gap: 12,
    marginTop: 4,
  },
  logoutBtn: {
    borderWidth: 1,
    borderColor: '#dc2626',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  logoutText: { color: '#f87171', fontSize: 15, fontWeight: '700' },
  errorBox: { gap: 10, alignItems: 'center' },
  errorText: { color: '#f87171', fontSize: 14, textAlign: 'center' },
  primaryBtn: { backgroundColor: '#10b981', paddingHorizontal: 20, paddingVertical: 10, borderRadius: 8 },
  primaryBtnText: { color: '#052e22', fontWeight: '700' },
});