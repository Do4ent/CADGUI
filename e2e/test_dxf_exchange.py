"""Drawing DXF import, undo, redo and editable download."""
from pathlib import Path

from playwright.sync_api import expect
from test_drawing import entities, save_document, sheet, workspace
from test_regression import browser, page


def test_editable_planar_dxf(page, tmp_path):
    workspace(page)
    before = entities(page).count()
    source = Path(__file__).resolve().parents[1] / 'tests/fixtures/dxf/planar.dxf'
    with page.expect_file_chooser() as picker:
        page.get_by_role('button', name='Импорт DXF', exact=True).click()
    picker.value.set_files(source)
    expect(entities(page)).to_have_count(5)
    expect(sheet(page)).to_contain_text('Ось')
    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    expect(entities(page)).to_have_count(before)
    page.keyboard.press('Control+y')
    expect(entities(page)).to_have_count(5)
    saved = save_document(page, tmp_path)['drawing']
    active = next(s for s in saved['sheets'] if s['id'] == saved['activeSheetId'])
    circle, arc, slanted, linear, table = active['entities']
    assert circle['geometry']['type'] == 'ellipse' and circle['width'] == 20
    assert arc['geometry']['type'] == 'arc' and arc['geometry']['radius'] == 20
    assert slanted['dimension']['kind'] == 'rotated'
    assert linear['dimension']['kind'] == 'horizontal'
    assert table['rows'][1][0][0]['runs'][0]['text'] == 'Ось'
    with page.expect_download() as download:
        page.get_by_role('button', name='Экспорт DXF', exact=True).click()
    path = tmp_path / 'exchange.dxf'
    download.value.save_as(path)
    text = path.read_text()
    for kind, count in [('CIRCLE', 1), ('ARC', 1), ('DIMENSION', 2), ('ACAD_TABLE', 1)]:
        assert text.count(f'\n0\n{kind}\n') == count
    with page.expect_file_chooser() as picker:
        page.get_by_role('button', name='Импорт DXF', exact=True).click()
    picker.value.set_files(path)
    expect(page.locator(f'[data-drawing-id="{table["id"]}"]')).to_have_count(0)
    expect(entities(page)).to_have_count(5)
    expect(sheet(page)).to_contain_text('Ось')
    page.locator('[data-drawing-command="TXT-089"]').click()
    dialog = page.get_by_role('dialog', name='Обмен DXF / DWG', exact=True)
    dialog.get_by_label('Действие DXF', exact=True).select_option('compatible')
    with page.expect_download() as compatible:
        dialog.get_by_role('button', name='ОК', exact=True).click()
    legacy = tmp_path / 'compatible.dxf'
    compatible.value.save_as(legacy)
    flat = legacy.read_text()
    assert 'AC1015' in flat and '\n0\nLINE\n' in flat
    assert all(f'\n0\n{kind}\n' not in flat for kind in ('ARC', 'CIRCLE', 'DIMENSION', 'ACAD_TABLE'))
