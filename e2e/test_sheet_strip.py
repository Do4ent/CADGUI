"""Ordered sheet bends, exact fold/unfold, DXF and native document round-trip."""
import math

import pytest
from playwright.sync_api import expect
from test_drawing import save_document
from test_kernel import inspect_first, panel, prepare, rows, stats
from test_regression import browser, page
from test_sheet_metal import apply_sheet


def strip_dialog(page, edit=False):
    title = ('Редактировать' if edit else 'Создать') + ' многосгибную деталь'
    panel(page).get_by_role('button', name=title, exact=True).click()
    return page.get_by_role('dialog', name=title, exact=True)


def bend_group(dialog, number):
    return dialog.get_by_role('group', name=f'Сгиб {number}', exact=True)


def test_sheet_strip_order_fold_dxf_and_reopen(page, tmp_path):
    prepare(page)
    apply_sheet(strip_dialog(page))
    expect(rows(page)).to_have_count(1)
    original = save_document(page, tmp_path, 'strip-original.json')
    assert original['schemaVersion'] == 50
    original_body, = original['exactModel']['bodies']
    recipe = {
        'width': 50, 'thickness': 2, 'inlet': 60, 'kFactor': 0.4,
        'bends': [
            {'radius': 4, 'angle': 90, 'straight': 30},
            {'radius': 4, 'angle': -90, 'straight': 40},
        ],
        'flat': False,
    }
    assert original_body['sheetStrip'] == recipe

    dialog = strip_dialog(page, edit=True)
    dialog.get_by_role('button', name='Добавить сгиб', exact=True).click()
    third = bend_group(dialog, 3)
    for label, value in [
        ('Радиус сгиба', '4'),
        ('Длина прямого участка', '25'),
        ('Угол сгиба', '0'),
    ]:
        third.get_by_label(label, exact=True).fill(value)
    expect(dialog.get_by_role('button', name='Сохранить', exact=True)).to_be_disabled()
    third.get_by_label('Угол сгиба', exact=True).fill('45')
    apply_sheet(dialog, edit=True)

    recipe['bends'].append({'radius': 4, 'angle': 45, 'straight': 25})
    formed, = save_document(page, tmp_path, 'strip-formed.json')['exactModel']['bodies']
    assert formed['id'] == original_body['id']
    assert formed['sheetStrip'] == recipe
    assert formed['brep'] != original_body['brep']
    straight_length = 60 + 30 + 40 + 25
    total_angle = math.radians(90 + 90 + 45)
    formed_volume = 50 * 2 * (straight_length + (4 + 2 / 2) * total_angle)
    flat_length = straight_length + (4 + 0.4 * 2) * total_angle
    assert stats(page)['volume'] == pytest.approx(formed_volume)

    exact_panel = panel(page)
    unfold = exact_panel.get_by_role('button', name='Развернуть деталь', exact=True)
    fold = exact_panel.get_by_role('button', name='Свернуть деталь', exact=True)
    unfold.click()
    expect(fold).to_be_enabled(timeout=60000)
    flat_document = save_document(page, tmp_path, 'strip-flat.json')
    flat, = flat_document['exactModel']['bodies']
    assert flat_document['schemaVersion'] == 50
    assert flat['id'] == formed['id']
    assert flat['sheetStrip'] == {**recipe, 'flat': True}
    assert flat['brep'] != formed['brep']
    assert stats(page)['volume'] == pytest.approx(50 * 2 * flat_length)

    with page.expect_download() as download:
        exact_panel.get_by_role('button', name='Развёртка DXF', exact=True).click()
    lines = download.value.path().read_text().splitlines()
    pairs = list(zip(map(str.strip, lines[::2]), map(str.strip, lines[1::2])))
    outline = pairs.index(('0', 'LWPOLYLINE'))
    marks = [index for index, pair in enumerate(pairs) if pair == ('0', 'LINE')]
    assert len(marks) == 3
    assert ('8', 'CUT') in pairs[outline:marks[0]]
    assert max(float(value) for code, value in pairs[outline:marks[0]] if code == '10') == pytest.approx(flat_length)
    end = pairs.index(('0', 'ENDSEC'), marks[-1])
    quarter_allowance = (4 + 0.4 * 2) * math.pi / 2
    centers = [
        60 + quarter_allowance / 2,
        60 + 30 + 1.5 * quarter_allowance,
        60 + 30 + 40 + 2.25 * quarter_allowance,
    ]
    for start, stop, center in zip(marks, [*marks[1:], end], centers):
        bend_line = dict(pairs[start:stop])
        assert bend_line['8'] == 'BEND'
        assert (float(bend_line['10']), float(bend_line['11'])) == pytest.approx((center, center))
        assert (float(bend_line['20']), float(bend_line['21'])) == pytest.approx((0, 50))

    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(tmp_path / 'strip-flat.json')
    expect(page.get_by_role('tablist', name='Документы').get_by_role('tab')).to_have_count(2)
    assert inspect_first(page)['volume'] == pytest.approx(50 * 2 * flat_length)
    reopened, = save_document(page, tmp_path, 'strip-reopened.json')['exactModel']['bodies']
    assert reopened == flat

    fold.click()
    expect(unfold).to_be_enabled(timeout=60000)
    refolded, = save_document(page, tmp_path, 'strip-refolded.json')['exactModel']['bodies']
    assert refolded['id'] == formed['id']
    assert refolded['sheetStrip'] == recipe
    assert stats(page)['volume'] == pytest.approx(formed_volume)

    dialog = strip_dialog(page, edit=True)
    for number, bend in enumerate(recipe['bends'], 1):
        group = bend_group(dialog, number)
        expect(group.get_by_label('Угол сгиба', exact=True)).to_have_value(str(bend['angle']))
        expect(group.get_by_label('Длина прямого участка', exact=True)).to_have_value(str(bend['straight']))
