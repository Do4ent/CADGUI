"""Parametric annular sweep, conical loft and open STEP surface."""
import json
import math

import pytest
from playwright.sync_api import expect
from test_drawing import save_document
from test_kernel import exact, inspect_first, panel, prepare, rows, stats
from test_regression import browser, page


def tube_dialog(page, edit=False):
    title = ('Редактировать' if edit else 'Создать') + ' трубную деталь'
    panel(page).get_by_role('button', name=title, exact=True).click()
    dialog = page.get_by_role('dialog', name=title, exact=True)
    expect(dialog).to_be_visible()
    return dialog


def apply_tube(dialog, edit=False):
    dialog.get_by_role('button', name='Сохранить' if edit else 'Создать', exact=True).click()
    expect(dialog).not_to_be_visible(timeout=60000)


def test_tube_sweep_edit_history_reopen(page, tmp_path):
    prepare(page)
    dialog = tube_dialog(page)
    radius = dialog.get_by_label('Радиус гиба', exact=True)
    radius.fill('10')
    expect(dialog.get_by_role('button', name='Создать', exact=True)).to_be_disabled()
    expect(dialog.get_by_role('alert')).to_contain_text('Радиус гиба')
    radius.fill('40')
    apply_tube(dialog)
    expect(rows(page)).to_have_count(1)
    original = exact(save_document(page, tmp_path, 'original.json'))['bodies'][0]
    assert original['tube']['kind'] == 'bend'
    length = 100 + 20 * math.pi
    assert stats(page)['volume'] == pytest.approx(math.pi * 36 * length, rel=1e-6)
    dialog = tube_dialog(page, edit=True)
    dialog.get_by_label('Угол гиба', exact=True).fill('45')
    dialog.get_by_label('Длина выходного участка', exact=True).fill('30,5')
    apply_tube(dialog, edit=True)
    edited = save_document(page, tmp_path, 'edited.json')
    body = exact(edited)['bodies'][0]
    assert body['id'] == original['id'] and body['brep'] != original['brep']
    assert body['tube']['angle'] == 45 and body['tube']['outlet'] == 30.5
    new_length = 90.5 + 10 * math.pi
    assert float(panel(page).locator('[data-tube-length]').get_attribute('data-tube-length')) == pytest.approx(new_length)
    expected = math.pi * 36 * new_length
    assert stats(page)['volume'] == pytest.approx(expected, rel=1e-6)
    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    assert exact(save_document(page, tmp_path, 'undo.json'))['bodies'] == [original]
    page.keyboard.press('Control+y')
    assert exact(save_document(page, tmp_path, 'redo.json'))['bodies'] == [body]
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files({
        'name': 'tube.json', 'mimeType': 'application/json', 'buffer': json.dumps(edited).encode(),
    })
    expect(page.get_by_role('tablist', name='Документы').get_by_role('tab')).to_have_count(2)
    assert inspect_first(page)['volume'] == pytest.approx(expected, rel=1e-6)
    dialog = tube_dialog(page, edit=True)
    expect(dialog.get_by_label('Угол гиба', exact=True)).to_have_value('45')
    dialog.get_by_label('Толщина стенки', exact=True).fill('10')
    expect(dialog.get_by_role('button', name='Сохранить', exact=True)).to_be_disabled()
    dialog.get_by_role('button', name='Отмена', exact=True).click()
    assert exact(save_document(page, tmp_path, 'cancel.json'))['bodies'] == [body]


def test_reducer_loft_and_surface_step(page, tmp_path):
    prepare(page)
    dialog = tube_dialog(page)
    dialog.get_by_label('Тип детали', exact=True).select_option('reducer')
    apply_tube(dialog)
    assert stats(page)['volume'] == pytest.approx(math.pi * 56 * 60, rel=1e-6)
    dialog = tube_dialog(page, edit=True)
    dialog.get_by_label('Наружный диаметр выхода', exact=True).fill('30')
    apply_tube(dialog, edit=True)
    assert stats(page)['volume'] == pytest.approx(math.pi * 66 * 60, rel=1e-6)
    before = exact(save_document(page, tmp_path, 'reducer.json'))
    with page.expect_download() as download:
        panel(page).get_by_role('button', name='Экспорт наружной поверхности STEP', exact=True).click()
    path = tmp_path / 'skin.step'
    download.value.save_as(path)
    text = path.read_text()
    assert 'ISO-10303-21' in text and 'OPEN_SHELL' in text and 'MANIFOLD_SOLID_BREP' not in text
    assert exact(save_document(page, tmp_path, 'after-step.json')) == before


def test_mismatched_tube_snapshot_is_not_editable(page, tmp_path):
    from test_workspace_recovery import reload_workspace, replace_slots, slots

    prepare(page)
    apply_tube(tube_dialog(page))
    before = save_document(page, tmp_path, 'source.json')
    bad = json.loads(json.dumps(before))
    bad['exactModel']['bodies'][0]['tube']['angle'] = 35
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files({
        'name': 'mismatch.json', 'mimeType': 'application/json', 'buffer': json.dumps(bad).encode(),
    })
    expect(page.get_by_role('alert').filter(has_text='Параметры трубы не соответствуют')).to_be_visible(timeout=60000)
    expect(page.get_by_role('tablist', name='Документы').get_by_role('tab')).to_have_count(1)
    assert exact(save_document(page, tmp_path, 'unchanged.json')) == exact(before)
    reload_workspace(page)
    prepare(page)
    expect(rows(page)).to_have_count(1)
    assert exact(save_document(page, tmp_path, 'restored.json')) == exact(before)
    primary, backup = slots(page)
    workspace = json.loads(primary)
    workspace['tabs'][0]['document']['exactModel']['bodies'][0]['tube']['angle'] = 35
    damaged = json.dumps(workspace)
    replace_slots(page, damaged, backup)
    reload_workspace(page)
    expect(page.get_by_text('Параметры труб отключены.', exact=False)).to_be_visible(timeout=60000)
    prepare(page)
    assert inspect_first(page)['volume'] == pytest.approx(math.pi * 36 * (100 + 20 * math.pi), rel=1e-6)
    expect(panel(page).get_by_role('button', name='Редактировать трубную деталь')).to_have_count(0)
    assert slots(page) == [damaged, backup]
