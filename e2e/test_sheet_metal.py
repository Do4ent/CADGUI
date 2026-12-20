"""One bend, stock calibration, DXF and editable document history."""
import json
import math

import pytest
from playwright.sync_api import expect
from test_drawing import save_document
from test_kernel import exact, inspect_first, panel, prepare, rows, stats
from test_regression import browser, page


def sheet_dialog(page, edit=False):
    title = ('Редактировать' if edit else 'Создать') + ' листовую деталь'
    panel(page).get_by_role('button', name=title, exact=True).click()
    return page.get_by_role('dialog', name=title, exact=True)


def apply_sheet(dialog, edit=False):
    dialog.get_by_role('button', name='Сохранить' if edit else 'Создать', exact=True).click()
    expect(dialog).not_to_be_visible(timeout=60000)


def test_sheet_flat_pattern(page, tmp_path):
    prepare(page)
    dialog = sheet_dialog(page)
    k = dialog.get_by_label('K-фактор (ANSI)', exact=True)
    k.fill('1.2')
    expect(dialog.get_by_role('button', name='Создать', exact=True)).to_be_disabled()
    expect(dialog.locator('.sheet-dialog-preview svg')).to_have_count(0)
    k.fill('0,4')
    expect(dialog.locator('.sheet-dialog-preview svg')).to_be_visible()
    assert dialog.locator('.sheet-dialog-center').evaluate('el => el.getTotalLength() > 0 && getComputedStyle(el).stroke !== "none"')
    apply_sheet(dialog)
    expect(rows(page)).to_have_count(1)
    original = exact(save_document(page, tmp_path, 'original.json'))['bodies'][0]
    assert stats(page)['volume'] == pytest.approx(100 * (100 + 2.5 * math.pi))
    dialog = sheet_dialog(page, True)
    dialog.get_by_label('K-фактор (ANSI)', exact=True).fill('0,3')
    apply_sheet(dialog, True)
    calibrated = exact(save_document(page, tmp_path, 'calibrated.json'))['bodies'][0]
    assert calibrated['brep'] == original['brep']
    assert calibrated['sheetMetal']['kFactor'] == 0.3
    length = 100 + 2.3 * math.pi
    assert float(panel(page).locator('[data-flat-length]').get_attribute('data-flat-length')) == pytest.approx(length)
    with page.expect_download() as download:
        panel(page).get_by_role('button', name='Развёртка DXF', exact=True).click()
    lines = download.value.path().read_text().splitlines()
    pairs = list(zip(map(str.strip, lines[::2]), map(str.strip, lines[1::2])))
    start = pairs.index(('0', 'LWPOLYLINE'))
    split = pairs.index(('0', 'LINE'), start)
    assert ('8', 'CUT') in pairs[start:split] and ('8', 'BEND') in pairs[split:]
    assert max(float(v) for c, v in pairs[start:split] if c == '10') == pytest.approx(length)
    assert float(dict(pairs[split:pairs.index(('0', 'ENDSEC'), split)])['10']) == pytest.approx(60 + 1.15 * math.pi)
    dialog = sheet_dialog(page, True)
    dialog.get_by_label('Угол гиба', exact=True).fill('45')
    apply_sheet(dialog, True)
    edited = save_document(page, tmp_path, 'edit.json')
    body = exact(edited)['bodies'][0]
    assert body['id'] == original['id'] and body['brep'] != original['brep']
    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    assert exact(save_document(page, tmp_path, 'undo.json'))['bodies'] == [calibrated]
    page.keyboard.press('Control+y')
    assert exact(save_document(page, tmp_path, 'redo.json'))['bodies'] == [body]
    damaged = json.loads(json.dumps(edited))
    exact(damaged)['bodies'][0]['sheetMetal']['angle'] = 35
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files({
        'name': 'damaged.json', 'mimeType': 'application/json', 'buffer': json.dumps(damaged).encode(),
    })
    expect(page.get_by_role('alert').filter(has_text='Параметры листовой детали не соответствуют')).to_be_visible(timeout=60000)
    expect(page.get_by_role('tablist', name='Документы').get_by_role('tab')).to_have_count(1)
    assert exact(save_document(page, tmp_path, 'unchanged.json'))['bodies'] == [body]
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files({
        'name': 'sheet.json', 'mimeType': 'application/json', 'buffer': json.dumps(edited).encode(),
    })
    expect(page.get_by_role('tablist', name='Документы').get_by_role('tab')).to_have_count(2)
    assert inspect_first(page)['volume'] == pytest.approx(100 * (100 + 1.25 * math.pi))
    expect(sheet_dialog(page, True).get_by_label('Угол гиба', exact=True)).to_have_value('45')
