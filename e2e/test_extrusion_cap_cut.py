"""Browser acceptance for a blind cut supported by a named extrusion cap."""

import math

import pytest
from playwright.sync_api import expect

from test_curves import open_curve
from test_cuts import cut_dialog
from test_drawing import save_document
from test_kernel import prepare
from test_regression import browser, page
from test_sketch import create_sketch, extrude, inspect, panel


def test_end_cap_cut_follows_signed_extrusion_depth_and_survives_native_reopen(page, tmp_path):
    prepare(page)
    create_sketch(page, width=10, height=10)
    extrude(page, depth=4)
    base = save_document(page, tmp_path, 'cap-cut-base.json')
    extrusion, = base['sketchModel']['extrusions']

    # The cutter's original plane lies outside either extrusion, so a cut on
    # the sketch plane cannot produce the expected volume.
    profile = open_curve(page, radius=1)
    profile.get_by_label('Начало X', exact=True).fill('5')
    profile.get_by_label('Начало Y', exact=True).fill('5')
    profile.get_by_label('Начало Z', exact=True).fill('23')
    profile.get_by_role('button', name='ОК', exact=True).click()
    expect(profile).not_to_be_visible(timeout=120000)

    dialog = cut_dialog(page, extrusion['bodyId'], depth=2)
    support = dialog.get_by_label('Опора вырезания', exact=True)
    support.select_option(label='Конечная грань выдавливания')
    expect(support).to_have_value('end-cap')
    dialog.get_by_role('button', name='ОК', exact=True).click()
    expect(dialog).not_to_be_visible(timeout=120000)

    created = save_document(page, tmp_path, 'cap-cut-created.json')
    assert created['schemaVersion'] == 29
    cut, = created['sketchModel']['cuts']
    assert cut['targetBodyId'] == extrusion['bodyId']
    assert cut['targetCap'] == {'featureId': extrusion['id'], 'role': 'end-cap'}
    assert cut['depth'] == 2
    assert inspect(page, cut['bodyId'])['volume'] == pytest.approx(400 - 2 * math.pi, rel=1e-7)

    history = page.get_by_role('tree', name='Объекты истории построения', exact=True)
    history.locator(f'[data-history-id="extrusion:{extrusion["id"]}"]').click()
    panel(page).get_by_role('button', name='Изменить выдавливание', exact=True).click()
    edit = page.get_by_role('dialog', name='Выдавливание эскиза', exact=True)
    edit.get_by_label('Глубина выдавливания', exact=True).fill('-7')
    edit.get_by_role('button', name='ОК', exact=True).click()
    expect(edit).not_to_be_visible(timeout=120000)

    rebuilt = save_document(page, tmp_path, 'cap-cut-rebuilt.json')
    assert rebuilt['sketchModel']['extrusions'] == [{**extrusion, 'depth': -7}]
    assert rebuilt['sketchModel']['cuts'] == [cut]
    rebuilt_geometry = inspect(page, cut['bodyId'])
    assert rebuilt_geometry['volume'] == pytest.approx(700 - 2 * math.pi, rel=1e-7)
    assert [corner[2] for corner in rebuilt_geometry['bounds']] == pytest.approx([-7, 0], abs=1e-6)

    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    original_count = tabs.count()
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(
        str(tmp_path / 'cap-cut-rebuilt.json'),
    )
    expect(tabs).to_have_count(original_count + 1, timeout=120000)
    expect(tabs.last).to_have_attribute('aria-selected', 'true')
    reopened = save_document(page, tmp_path, 'cap-cut-reopened.json')
    assert reopened['schemaVersion'] == 29
    assert reopened['sketchModel']['cuts'] == [cut]
    assert inspect(page, cut['bodyId'])['volume'] == pytest.approx(700 - 2 * math.pi, rel=1e-7)
