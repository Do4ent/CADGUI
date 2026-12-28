"""Z-profile geometry, two bend axes, document round-trip and edit history."""
import json
import math

import pytest
from playwright.sync_api import expect
from test_drawing import save_document
from test_kernel import inspect_first, panel, prepare, rows, stats
from test_regression import browser, page


def z_dialog(page, edit=False):
    title = ('Редактировать' if edit else 'Создать') + ' Z-профиль'
    panel(page).get_by_role('button', name=title, exact=True).click()
    return page.get_by_role('dialog', name=title, exact=True)


def apply_z(dialog, edit=False):
    dialog.get_by_role('button', name='Сохранить' if edit else 'Создать', exact=True).click()
    expect(dialog).not_to_be_visible(timeout=60000)


def test_z_sheet_edit_and_reopen(page, tmp_path):
    prepare(page)
    dialog = z_dialog(page)
    angle = dialog.get_by_label('Угол гиба', exact=True)
    angle.fill('91')
    expect(dialog.get_by_role('button', name='Создать', exact=True)).to_be_disabled()
    expect(dialog.get_by_role('img', name='Предпросмотр развёртки')).to_have_count(0)
    angle.fill('90')
    web = dialog.get_by_label('Длина стенки', exact=True)
    web.fill('0')
    expect(dialog.get_by_role('button', name='Создать', exact=True)).to_be_disabled()
    web.fill('25,5')
    expect(dialog.get_by_role('img', name='Предпросмотр развёртки')).to_be_visible()
    expect(dialog.locator('.sheet-dialog-center')).to_have_count(2)
    apply_z(dialog)
    expect(rows(page)).to_have_count(1)
    original = save_document(page, tmp_path, 'z-original.json')['exactModel']['bodies'][0]
    assert original['sheetZ']['web'] == 25.5
    initial_allowance = (4 + 0.4 * 2) * math.pi / 2
    initial_length = 60 + 25.5 + 40 + 2 * initial_allowance
    initial_centers = [60 + initial_allowance / 2, 60 + 25.5 + 1.5 * initial_allowance]
    assert stats(page)['volume'] == pytest.approx(50 * 2 * (60 + 25.5 + 40 + 5 * math.pi))
    assert float(panel(page).locator('[data-flat-length]').get_attribute('data-flat-length')) == pytest.approx(initial_length)

    with page.expect_download() as download:
        panel(page).get_by_role('button', name='Развёртка DXF', exact=True).click()
    lines = download.value.path().read_text().splitlines()
    pairs = list(zip(map(str.strip, lines[::2]), map(str.strip, lines[1::2])))
    outline = pairs.index(('0', 'LWPOLYLINE'))
    bends = [index for index, pair in enumerate(pairs) if pair == ('0', 'LINE')]
    assert len(bends) == 2
    assert ('8', 'CUT') in pairs[outline:bends[0]]
    assert max(float(value) for code, value in pairs[outline:bends[0]] if code == '10') == pytest.approx(initial_length)
    end = pairs.index(('0', 'ENDSEC'), bends[1])
    for start, stop, center in zip(bends, [bends[1], end], initial_centers):
        assert ('8', 'BEND') in pairs[start:stop]
        coordinates = dict(pairs[start:stop])
        assert float(coordinates['10']) == pytest.approx(center)
        assert float(coordinates['11']) == pytest.approx(center)
        assert float(coordinates['20']) == pytest.approx(0)
        assert float(coordinates['21']) == pytest.approx(50)

    dialog = z_dialog(page, edit=True)
    expect(dialog.get_by_label('Длина стенки', exact=True)).to_have_value('25.5')
    dialog.get_by_label('Угол гиба', exact=True).fill('45')
    dialog.get_by_label('Длина стенки', exact=True).fill('32')
    apply_z(dialog, edit=True)
    edited = save_document(page, tmp_path, 'z-edited.json')
    body = edited['exactModel']['bodies'][0]
    assert body['id'] == original['id']
    assert body['brep'] != original['brep']
    assert body['sheetZ'] == {**original['sheetZ'], 'angle': 45, 'web': 32}

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    assert save_document(page, tmp_path, 'z-undo.json')['exactModel']['bodies'] == [original]
    page.keyboard.press('Control+y')
    assert save_document(page, tmp_path, 'z-redo.json')['exactModel']['bodies'] == [body]

    page.get_by_label('Импорт документа JSON', exact=True).set_input_files({
        'name': 'z-edited.json', 'mimeType': 'application/json', 'buffer': json.dumps(edited).encode(),
    })
    expect(page.get_by_role('tablist', name='Документы').get_by_role('tab')).to_have_count(2)
    assert inspect_first(page)['volume'] == pytest.approx(50 * 2 * (60 + 32 + 40 + 2.5 * math.pi))
    reopened = z_dialog(page, edit=True)
    expect(reopened.get_by_label('Угол гиба', exact=True)).to_have_value('45')
    expect(reopened.get_by_label('Длина стенки', exact=True)).to_have_value('32')
