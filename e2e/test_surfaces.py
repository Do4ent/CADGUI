"""Browser acceptance for editable open OCCT loft and sweep surfaces."""
import math

import pytest
from playwright.sync_api import expect
from test_drawing import save_document
from test_kernel import panel, prepare, rows
from test_regression import browser, page


def apply_surface(page, title, action, field=None, value=None):
    panel(page).get_by_role('button', name=title, exact=True).click()
    dialog = page.get_by_role('dialog', name=title, exact=True)
    if field is not None:
        dialog.get_by_label(field, exact=True).fill(str(value))
    dialog.get_by_role('button', name=action, exact=True).click()
    expect(dialog).not_to_be_visible(timeout=120000)


def check_area(page, expected):
    area = panel(page).locator('[data-exact-area]')
    expect(area).to_be_visible(timeout=120000)
    assert float(area.get_attribute('data-exact-area')) == pytest.approx(expected, rel=1e-5)
    expect(panel(page).locator('[data-exact-volume]')).to_have_count(0)
    expect(panel(page).locator('[data-exact-solids]')).to_have_attribute('data-exact-solids', '0')


def test_open_surface_loft_trim_sew_step_reopen_and_sweep(page, tmp_path):
    prepare(page)
    apply_surface(page, 'Поверхность по сечениям', 'Создать')
    expect(rows(page)).to_have_count(1)
    check_area(page, math.pi * (10 + 20) * math.hypot(60, 10))
    initial = save_document(page, tmp_path, 'loft.json')
    assert initial['schemaVersion'] == 51
    loft, = initial['exactModel']['bodies']
    assert loft['surface'] == {
        'kind': 'loft', 'radius': 10, 'endRadius': 20, 'length': 60, 'keep': 100, 'extension': 0,
    }

    apply_surface(page, 'Обрезать поверхность', 'Сохранить', 'Сохранить длину', 50)
    trimmed_area = math.pi * (10 + 15) * math.hypot(30, 5)
    check_area(page, trimmed_area)
    trimmed, = save_document(page, tmp_path, 'loft-trimmed.json')['exactModel']['bodies']
    assert trimmed['id'] == loft['id']
    assert trimmed['brep'] != loft['brep']
    assert trimmed['surface'] == {**loft['surface'], 'keep': 50}

    apply_surface(page, 'Сшить поверхности', 'Сохранить', 'Длина продолжения', 20)
    sewn_area = trimmed_area + 2 * math.pi * 15 * 20
    check_area(page, sewn_area)
    native_path = tmp_path / 'loft-sewn.json'
    saved = save_document(page, tmp_path, native_path.name)
    assert saved['schemaVersion'] == 51
    sewn, = saved['exactModel']['bodies']
    assert sewn['id'] == loft['id']
    assert sewn['brep'] != trimmed['brep']
    assert sewn['surface'] == {**trimmed['surface'], 'extension': 20}

    with page.expect_download(timeout=120000) as download:
        panel(page).get_by_role('button', name='Экспорт STEP', exact=True).click()
    step_path = tmp_path / 'loft-sewn.step'
    download.value.save_as(step_path)
    step = step_path.read_text()
    assert 'ISO-10303-21;' in step and 'END-ISO-10303-21;' in step
    assert 'OPEN_SHELL' in step
    assert 'MANIFOLD_SOLID_BREP' not in step

    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(str(native_path))
    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    expect(tabs).to_have_count(2, timeout=120000)
    expect(rows(page)).to_have_count(1)
    rows(page).first.get_by_role('button').click()
    panel(page).get_by_role('button', name='Проверить тело', exact=True).click()
    check_area(page, sewn_area)
    reopened = save_document(page, tmp_path, 'loft-reopened.json')
    assert reopened['schemaVersion'] == 51
    assert reopened['exactModel'] == saved['exactModel']

    apply_surface(page, 'Поверхность по траектории', 'Создать')
    expect(rows(page)).to_have_count(2)
    check_area(page, (2 * math.pi * 10) * (math.pi * 40 / 2))
    after = save_document(page, tmp_path, 'loft-and-sweep.json')
    assert after['schemaVersion'] == 51
    preserved, sweep = after['exactModel']['bodies']
    assert preserved == sewn
    assert sweep['id'] != sewn['id']
    assert sweep['surface'] == {
        'kind': 'sweep', 'radius': 10, 'pathRadius': 40, 'angle': 90, 'keep': 100, 'extension': 0,
    }

    with page.expect_file_chooser() as picker:
        panel(page).get_by_role('button', name='Импорт поверхности STEP', exact=True).click()
    picker.value.set_files(step_path)
    expect(rows(page)).to_have_count(3, timeout=60000)
    check_area(page, sewn_area)
    expect(panel(page).get_by_role('button', name='Редактировать поверхность')).to_have_count(0)
    expect(panel(page).get_by_role('button', name='Булева операция', exact=True)).to_be_disabled()
    imported = save_document(page, tmp_path, 'imported-shell.json')
    assert imported['exactModel']['bodies'][-1]['surface'] == 'snapshot'
