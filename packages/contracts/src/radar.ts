// Disease radar symptom clusters (fixed list). Dev's radar-mapper agent / rule map must output one of these.
export const RADAR_CLUSTERS = [
  'FEVER',
  'FEVER_RASH',
  'FEVER_BLEEDING',
  'DIARRHOEA',
  'VOMITING',
  'COUGH',
  'BREATHLESSNESS',
  'JAUNDICE',
  'RASH',
  'OTHER',
] as const;
export type RadarCluster = (typeof RADAR_CLUSTERS)[number];

export const RADAR_CLUSTER_LABELS: Record<RadarCluster, string> = {
  FEVER: 'Fever',
  FEVER_RASH: 'Fever with rash',
  FEVER_BLEEDING: 'Fever with bleeding',
  DIARRHOEA: 'Diarrhoea',
  VOMITING: 'Vomiting',
  COUGH: 'Cough',
  BREATHLESSNESS: 'Breathlessness',
  JAUNDICE: 'Jaundice',
  RASH: 'Rash',
  OTHER: 'Other',
};

export const AGE_BANDS = ['0-4', '5-14', '15-29', '30-44', '45-59', '60+'] as const;
export type AgeBand = (typeof AGE_BANDS)[number];

export const ALERT_STATUSES = ['NEW', 'UNDER_REVIEW', 'CONFIRMED', 'DISMISSED'] as const;
export type AlertStatus = (typeof ALERT_STATUSES)[number];
