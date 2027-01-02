import type {AssemblyReport} from './assemblyReportTypes';

const modeLabel: Record<AssemblyReport['mode'], string> = {
  interference: 'Проверка пересечений',
  pair: 'Выбранная пара',
  all: 'Все зазоры',
  limit: 'Зазоры ниже минимума',
};

function csvCell(value: string | number): string {
  if (typeof value === 'number') return String(value).replace('.', ',');
  // Quoting alone does not prevent spreadsheet applications from evaluating formulas.
  const formula = /^[\s\u0000-\u001f]*[=+\-@＝＋－＠]/u.test(value) || /^[\t\r\n]/.test(value);
  const safe = formula ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function assemblyReportCsv(report: AssemblyReport): string {
  const interference = report.mode === 'interference';
  const lines = [
    ['Документ', report.documentName],
    ['Режим проверки', modeLabel[report.mode]],
  ].map(row => row.map(csvCell).join(';'));

  if (report.mode === 'limit' && report.limit !== undefined) {
    lines.push([csvCell('Минимальный зазор, мм'), csvCell(report.limit)].join(';'));
  }

  const metadata = [
    ['Частичная проверка', report.partial ? 'Да' : 'Нет'],
    ['Примечание', report.note],
    ['Проверено пар', report.checked],
    ['Всего пар', report.total],
    ['Строк результатов', report.rows.length],
  ];
  const headers = [
    'Первое вхождение', 'Идентификатор первого вхождения',
    'Второе вхождение', 'Идентификатор второго вхождения',
    interference ? 'Объём пересечения, мм³' : 'Зазор, мм', 'Нарушение',
  ];
  lines.push(...metadata.map(row => row.map(csvCell).join(';')), '', headers.map(csvCell).join(';'));

  const assessed = interference || report.mode === 'limit';
  for (const {names, ids, value, violation} of report.rows) {
    lines.push([names[0], ids[0], names[1], ids[1], value, !assessed ? '—' : violation ? 'Да' : 'Нет'].map(csvCell).join(';'));
  }

  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}
