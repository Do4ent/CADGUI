const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(
  fs.readFileSync(file, 'utf8'),
  {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}},
).outputText, file);

const {assemblyReportCsv} = require('./assemblyReportCsv.ts');
const headers = '"Первое вхождение";"Идентификатор первого вхождения";' +
  '"Второе вхождение";"Идентификатор второго вхождения";';
const report = {
  documentName: '  =СУММ("1;2")',
  mode: 'interference',
  partial: true,
  note: 'Проверка остановлена\r\nИз двух пар проверена одна.',
  checked: 1,
  total: 2,
  rows: [{
    names: ['Кронштейн; "Левый"\nСталь', '\tПодшипник'],
    ids: ['@left', 'right'],
    value: 0.12345678901234566,
    violation: true,
  }],
};
assert.equal(assemblyReportCsv(report), [
  '\uFEFF"Документ";"\'  =СУММ(""1;2"")"',
  '"Режим проверки";"Проверка пересечений"',
  '"Частичная проверка";"Да"',
  '"Примечание";"Проверка остановлена\r\nИз двух пар проверена одна."',
  '"Проверено пар";1',
  '"Всего пар";2',
  '"Строк результатов";1',
  '',
  headers + '"Объём пересечения, мм³";"Нарушение"',
  '"Кронштейн; ""Левый""\nСталь";"\'@left";"\'\tПодшипник";"right";0,12345678901234566;"Да"',
  '',
].join('\r\n'));

assert.equal(assemblyReportCsv({
  ...report, documentName: 'Сборка', mode: 'limit', limit: 1.2345678901234567,
  partial: false, note: '', checked: 10, total: 10, rows: [],
}), [
  '\uFEFF"Документ";"Сборка"',
  '"Режим проверки";"Зазоры ниже минимума"',
  '"Минимальный зазор, мм";1,2345678901234567',
  '"Частичная проверка";"Нет"',
  '"Примечание";""',
  '"Проверено пар";10',
  '"Всего пар";10',
  '"Строк результатов";0',
  '',
  headers + '"Зазор, мм";"Нарушение"',
  '',
].join('\r\n'));

assert.ok(assemblyReportCsv({
  ...report, mode: 'pair', rows: [
    {names: ['＋1', '-2'], ids: ['=1', '+2'], value: 1.25e-20, violation: false},
    {names: ['Вал', 'Вал'], ids: ['one', 'two'], value: 0, violation: false},
  ],
}).endsWith([
  '"\'＋1";"\'=1";"\'-2";"\'+2";1,25e-20;"Нет"',
  '"Вал";"one";"Вал";"two";0;"Нет"',
  '',
].join('\r\n')));

console.log('PASS assembly report CSV escaping, formula safety, precision, thresholds and empty results');
