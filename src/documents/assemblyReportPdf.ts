import {jsPDF} from 'jspdf';
import {FONT_FAMILY, registerPdfFonts} from '../drawing/exchange/pdf';
import type {AssemblyReport, ReportImage} from './assemblyReportTypes';

const modes: Record<AssemblyReport['mode'], string> = {
  interference: 'Проверка пересечений',
  pair: 'Расстояние между двумя компонентами',
  all: 'Расстояния между компонентами',
  limit: 'Проверка минимального зазора',
};
const margin = 14;
const width = 182;
const bottom = 277;
const imageLimit = 12;
const lineHeight = 4.5;
const numberFormat = new Intl.NumberFormat('ru-RU', {maximumFractionDigits: 9, useGrouping: false});

function formatValue(value: number): string {
  return value !== 0 && (Math.abs(value) < 1e-9 || Math.abs(value) >= 1e9)
    ? value.toExponential(6).replace('.', ',')
    : numberFormat.format(value);
}

export async function assemblyReportPdf(report: AssemblyReport, image: ReportImage): Promise<Blob> {
  const title = 'Отчёт по проверке сборки';
  const assessed = report.mode === 'limit' || report.mode === 'interference';
  const pdf = new jsPDF({unit: 'mm', format: 'a4', putOnlyUsedFonts: true, compress: true});
  await registerPdfFonts(pdf);
  pdf.setProperties({title, subject: modes[report.mode], creator: 'BendCore CAD Pro'});
  let y = margin;

  function style(size: number, bold = false): void {
    pdf.setFont(FONT_FAMILY, bold ? 'bold' : 'normal');
    pdf.setFontSize(size);
    pdf.setTextColor('#203247');
  }

  function writeLines(lines: string[], x: number, top: number): void {
    lines.forEach((line, index) => pdf.text(line, x, top + index * lineHeight));
  }

  function startPage(heading: string): void {
    if (y !== margin) pdf.addPage();
    pdf.setFillColor('#15334d');
    pdf.rect(margin, margin, width, 15, 'F');
    style(15, true);
    pdf.setTextColor('#ffffff');
    pdf.text(heading, margin + 4, margin + 10);
    y = margin + 22;
  }

  function summaryLine(text: string, bold = false): void {
    style(10, bold);
    const lines: string[] = pdf.splitTextToSize(text, width);
    for (const line of lines) {
      if (y + lineHeight > bottom) {
        startPage(title);
        style(10, bold);
      }
      pdf.text(line, margin, y);
      y += lineHeight;
    }
  }

  startPage(title);
  summaryLine(modes[report.mode], true);
  summaryLine(`Документ: ${report.documentName}`);
  if (report.limit !== undefined) summaryLine(`Минимальный зазор: ${formatValue(report.limit)} мм`);
  summaryLine(`Проверено пар: ${report.checked} из ${report.total}`);
  summaryLine(`Строк в отчёте: ${report.rows.length}` + (assessed
    ? `   ·   Нарушений: ${report.rows.filter(row => row.violation).length}` : ''));
  if (report.mode === 'all' && report.rows.length)
    summaryLine(`Наименьший измеренный зазор: ${formatValue(report.rows[0].value)} мм`, true);
  if (report.partial) summaryLine('Проверка выполнена частично.', true);
  if (report.note) summaryLine(report.note);
  if (report.rows.length > imageLimit) {
    summaryLine(`Виды приведены для первых ${imageLimit} пар. Таблица содержит все строки отчёта.`);
  }

  const columns = [margin + 3, margin + 14, margin + 69, margin + 124, margin + 156];
  function tableHeader(): void {
    pdf.setFillColor('#e3edf4');
    pdf.rect(margin, y, width, 8, 'F');
    style(9, true);
    const valueHeading = report.mode === 'interference' ? 'Объём, мм³' : 'Расст., мм';
    ['№', 'Компонент 1', 'Компонент 2', valueHeading, 'Нарушение'].forEach((label, index) =>
      pdf.text(label, columns[index], y + 5.3),
    );
    y += 8;
  }

  function continueTable(): void {
    startPage('Результаты проверки');
    tableHeader();
  }

  y += 4;
  if (y + 18 > bottom) continueTable();
  else tableHeader();

  if (!report.rows.length) {
    style(9);
    pdf.text('Нет строк для отображения.', margin + 3, y + 6);
  }

  report.rows.forEach((row, index) => {
    style(9);
    const first: string[] = pdf.splitTextToSize(row.names[0], 51);
    const second: string[] = pdf.splitTextToSize(row.names[1], 51);
    const value: string[] = pdf.splitTextToSize(formatValue(row.value), 29);
    const lines = Math.max(1, first.length, second.length, value.length);
    let offset = 0;
    while (offset < lines) {
      const rowHeight = (lines - offset) * lineHeight + 4;
      const freshPageHeight = bottom - (margin + 22 + 8);
      if (y + 9 > bottom || (rowHeight <= freshPageHeight && y + rowHeight > bottom)) continueTable();
      const chunk = Math.min(lines - offset, Math.floor((bottom - y - 4) / lineHeight));
      const height = chunk * lineHeight + 4;
      pdf.setFillColor(index % 2 ? '#f2f6f9' : '#ffffff');
      pdf.rect(margin, y, width, height, 'F');
      style(9);
      pdf.text(String(index + 1), columns[0], y + 5);
      writeLines(first.slice(offset, offset + chunk), columns[1], y + 5);
      writeLines(second.slice(offset, offset + chunk), columns[2], y + 5);
      writeLines(value.slice(offset, offset + chunk), columns[3], y + 5);
      if (row.violation) pdf.setTextColor('#a22034');
      pdf.text(!assessed ? '—' : row.violation ? 'Да' : 'Нет', columns[4], y + 5);
      y += height;
      offset += chunk;
    }
  });

  if (report.rows.length) {
    startPage('Виды проверенных пар');
    for (const [index, row] of report.rows.slice(0, imageLimit).entries()) {
      if (y + 110 > bottom) startPage('Виды проверенных пар');
      style(10, true);
      const measurement = report.mode === 'interference' ? 'Объём пересечения' : 'Зазор';
      const unit = report.mode === 'interference' ? 'мм³' : 'мм';
      pdf.text(`Пара № ${index + 1}     ${measurement}: ${formatValue(row.value)} ${unit}`, margin, y);
      pdf.setFillColor('#0891b2');
      pdf.rect(margin, y + 4, 3, 3, 'F');
      pdf.setFillColor('#ea580c');
      pdf.rect(margin + 92, y + 4, 3, 3, 'F');
      style(9);
      row.names.forEach((name, column) => {
        const label = pdf.getTextWidth(name) <= 82 ? name : pdf.splitTextToSize(name, 78)[0] + '…';
        pdf.text(label, margin + 5 + column * 92, y + 7);
      });
      const top = y + 10;
      let added = false;
      try {
        const png = await image(row);
        if (png) {
          pdf.addImage(png, 'PNG', margin, top, width, width / 2);
          added = true;
        }
      } catch {
        // Keep the table and subsequent images available if a view cannot be generated.
      }
      if (!added) {
        pdf.setFillColor('#f2f6f9');
        pdf.rect(margin, top, width, 10, 'F');
        pdf.text('Вид пары недоступен.', margin + 3, top + 6);
      }
      y = top + (added ? width / 2 : 10) + 10;
    }
  }

  const pages = pdf.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    pdf.setPage(page);
    pdf.setDrawColor('#b6c8d6');
    pdf.line(margin, 282, margin + width, 282);
    style(8);
    pdf.text('BendCore CAD Pro', margin, 287);
    pdf.text(`Страница ${page} из ${pages}`, margin + width, 287, {align: 'right'});
  }

  return pdf.output('blob');
}
