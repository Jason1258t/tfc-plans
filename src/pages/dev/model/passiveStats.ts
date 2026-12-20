/** Пассивные измерения опубликованного снимка; версии источника не смешиваются. */
export type PassiveMetric = 'ttft' | 'firstAnswer' | 'stream' | 'decode';
export type PassiveRow = {
  days: number;
  project: string;
  executor: string;
  model: string;
  role: string;
  harnessVersion: string | null;
  samples: number;
  independentAttempts: number;
  measuredAt: number;
  validUntil: number;
  outcomes: Record<string, number>;
  errors: Record<string, number>;
} & Partial<Record<`${PassiveMetric}${'N' | 'Eligible' | 'P50Ms' | 'P95Ms' | 'Coverage'}`, number | null>>;
export interface PassiveStats {
  schemaVersion: 1;
  policyVersion: string;
  asOf: number;
  windows: { days: number; from: number; to: number; totalGroups: number; truncated: boolean }[];
  rows: PassiveRow[];
}
