export type Lead = {
  id: number | string;
  business_name?: string;
  name?: string;
  business?: {
    name?: string;
    category?: string;
    phone?: string;
    website?: string;
  };
  locality?: string;
  area?: string;
  address?: string;
  phone?: string;
  contact_phone?: string;
  category?: string;
  business_category?: string;
  lead_score?: number;
  score?: number;
  max_potential_score?: number;
  data_completeness_pct?: number;
  pipeline_stage?: string;
  latitude?: number | string;
  longitude?: number | string;
  lat?: number | string;
  lng?: number | string;
  [key: string]: unknown;
};

export type Opportunity = {
  id: number | string;
  location?: number | string | Lead;
  location_name?: string;
  business_name?: string;
  stage?: string;
  estimated_value_inr?: number | string | null;
  lost_reason?: string | null;
  notes?: string | null;
  [key: string]: unknown;
};

export const PIPELINE_STAGES = [
  'NEW_LEAD',
  'QUALIFIED',
  'CONTACTED',
  'MEETING_SCHEDULED',
  'DEMO_COMPLETED',
  'QUOTATION_SENT',
  'NEGOTIATION',
  'WON',
  'LOST',
] as const;

export function formatStage(stage?: string | null): string {
  if (!stage) return 'Unknown';
  return stage
    .toLowerCase()
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

export function getLeadName(lead: Lead): string {
  return lead.business_name || lead.business?.name || lead.name || 'Unnamed Lead';
}

export function getLeadCategory(lead: Lead): string {
  return lead.business_category || lead.category || lead.business?.category || '';
}

export function getLeadPlace(lead: Lead): string {
  return lead.locality || lead.area || lead.address || '';
}

export function getLeadMeta(lead: Lead): string {
  return [getLeadPlace(lead), getLeadCategory(lead)].filter(Boolean).join(' • ') || '—';
}

export function getLeadPhone(lead: Lead): string {
  return lead.phone || lead.contact_phone || lead.business?.phone || '';
}

export function getLeadScore(lead: Lead): number | null {
  if (typeof lead.lead_score === 'number') return lead.lead_score;
  if (typeof lead.score === 'number') return lead.score;
  return null;
}

export function getScoreColor(score: number): string {
  if (score >= 60) return '#10b981';
  if (score >= 30) return '#f59e0b';
  return '#64748b';
}

export function getLeadCoords(lead: Lead): { lat: number; lng: number } | null {
  const rawLat = lead.latitude ?? lead.lat;
  const rawLng = lead.longitude ?? lead.lng;
  const lat = typeof rawLat === 'string' ? parseFloat(rawLat) : rawLat;
  const lng = typeof rawLng === 'string' ? parseFloat(rawLng) : rawLng;
  if (typeof lat === 'number' && !Number.isNaN(lat) && typeof lng === 'number' && !Number.isNaN(lng)) {
    return { lat, lng };
  }
  return null;
}

export function formatINR(value: unknown): string {
  const num = typeof value === 'string' ? parseFloat(value) : typeof value === 'number' ? value : 0;
  if (Number.isNaN(num)) return '₹0';
  try {
    return `₹${Math.round(num).toLocaleString('en-IN')}`;
  } catch {
    return `₹${Math.round(num)}`;
  }
}