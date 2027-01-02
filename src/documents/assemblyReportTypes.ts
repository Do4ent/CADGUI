export interface ReportRow {
  ids: readonly [string, string];
  names: readonly [string, string];
  value: number;
  violation: boolean;
}

export interface AssemblyReport {
  documentName: string;
  mode: 'interference' | 'pair' | 'all' | 'limit';
  limit?: number;
  partial: boolean;
  note: string;
  checked: number;
  total: number;
  rows: readonly ReportRow[];
}

export type ReportImage = (row: ReportRow) => Promise<string | undefined>;
