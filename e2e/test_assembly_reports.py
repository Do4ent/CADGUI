"""Export complete measurement snapshots without changing the model or the selected pair."""
import csv
import shutil
import subprocess

from playwright.sync_api import expect
from pytest import approx

from test_assembly_instances import add_occurrence
from test_drawing import save_document
from test_kernel import create_box, prepare
from test_regression import browser, page


def test_assembly_reports(page, tmp_path):
    prepare(page)
    create_box(page)
    source = save_document(page, tmp_path, 'source.json')['exactModel']['bodies'][0]['id']
    page.get_by_role('button', name='Сборка', exact=True).click()
    panel = page.get_by_role('region', name='Вхождения деталей', exact=True)
    for name, x in [('Плита', 0), ('Стойка', 1), ('Крышка', 5)]:
        add_occurrence(page, source, name, [x, 0, 0], [0, 0, 0])
    before = save_document(page, tmp_path, 'before.json')

    for kind, title in [('interference', 'Проверка пересечений'), ('clearance', 'Проверка зазоров')]:
        panel.get_by_role('button', name=title, exact=True).click()
        dialog = page.get_by_role('dialog', name=title, exact=True)
        download_csv = dialog.get_by_role('button', name='Скачать CSV', exact=True)
        download_pdf = dialog.get_by_role('button', name='Скачать PDF', exact=True)
        expect(download_pdf).to_have_count(0)
        if kind == 'clearance':
            dialog.get_by_label('Режим проверки', exact=True).select_option('limit')
            dialog.get_by_label('Минимальный зазор', exact=True).fill('2,5')
        dialog.get_by_role('button', name='Проверить', exact=True).click()
        expect(download_csv).to_be_visible(timeout=120000)
        with page.expect_download() as downloaded:
            download_csv.click()
        filename = f'assembly-{kind}'
        assert downloaded.value.suggested_filename == filename + '.csv'
        target = tmp_path / (filename + '.csv')
        downloaded.value.save_as(target)
        assert target.read_bytes().startswith(b'\xef\xbb\xbf')
        with target.open(encoding='utf-8-sig', newline='') as stream:
            records = list(csv.reader(stream, delimiter=';'))
        metadata = dict(records[:records.index([])])
        assert metadata['Проверено пар'] == metadata['Всего пар'] == '3'
        assert metadata['Частичная проверка'] == 'Нет'
        rows = records[records.index([]) + 2:]
        assert {rows[0][0], rows[0][2]} == {'Стойка', 'Плита'}
        if kind == 'clearance':
            assert metadata['Минимальный зазор, мм'] == '2,5'
            assert [row[-2:] for row in rows] == [['0', 'Да'], ['2', 'Да']]
        else:
            assert len(rows) == 1 and rows[0][-1] == 'Да'
            assert float(rows[0][-2].replace(',', '.')) == approx(12, abs=1e-10)

        with page.expect_download(timeout=90000) as downloaded:
            download_pdf.click()
        assert downloaded.value.suggested_filename == filename + '.pdf'
        target = tmp_path / (filename + '.pdf')
        downloaded.value.save_as(target)
        data = target.read_bytes()
        assert data.startswith(b'%PDF-') and b'/ToUnicode' in data
        assert data.count(b'/Subtype /Image') >= len(rows)
        if shutil.which('pdftotext'):
            text = subprocess.check_output(['pdftotext', str(target), '-'], text=True)
            assert 'Плита' in text and 'Стойка' in text
            assert 'Вид пары недоступен' not in text
            assert ('2,5 мм' if kind == 'clearance' else 'мм³') in text
        if kind == 'clearance':
            dialog.get_by_label('Минимальный зазор', exact=True).fill('1')
            expect(download_csv).to_have_count(0)
        dialog.get_by_role('button', name='Закрыть', exact=True).click()
    assert save_document(page, tmp_path, 'after.json') == before
