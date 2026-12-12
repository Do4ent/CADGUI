"""Resolve semantic extrusion caps across exact rebuild and native reopen."""

import re

import pytest
from playwright.sync_api import expect

from test_drawing import save_document
from test_kernel import prepare
from test_regression import browser, page
from test_sketch import create_sketch, extrude, inspect, panel


def test_named_caps_resolve_through_signed_depth_edit_and_native_reopen(page, tmp_path):
    prepare(page)
    create_sketch(page, plane='XZ')
    extrude(page, depth=4)
    before = save_document(page, tmp_path, 'named-caps-before.json')
    feature = before['sketchModel']['extrusions'][0]
    feature_id = feature['id']
    history = page.get_by_role('tree', name='Объекты истории построения', exact=True)
    row = history.locator(f'[data-history-id="extrusion:{feature_id}"]')
    cap_inspector = page.get_by_role('region', name='Грани выдавливания', exact=True)
    result = cap_inspector.get_by_role('status')
    face_pattern = re.compile(r'Грань №(\d+) в текущем теле\.')

    def resolve(label, role):
        button = cap_inspector.get_by_role('button', name=label, exact=True)
        button.click()
        expect(button).to_have_attribute('aria-pressed', 'true')
        expect(result.locator('code')).to_have_text(f'{feature_id}/{role}')
        expect(result).to_contain_text(face_pattern, timeout=120000)
        return int(face_pattern.search(result.inner_text()).group(1))

    row.click()
    start = resolve('Начальная грань', 'start-cap')
    end = resolve('Конечная грань', 'end-cap')
    assert start != end

    panel(page).get_by_role('button', name='Изменить выдавливание', exact=True).click()
    dialog = page.get_by_role('dialog', name='Выдавливание эскиза', exact=True)
    dialog.get_by_label('Глубина выдавливания', exact=True).fill('-7')
    dialog.get_by_role('button', name='ОК', exact=True).click()
    expect(dialog).not_to_be_visible(timeout=120000)

    row.click()
    rebuilt_start = resolve('Начальная грань', 'start-cap')
    rebuilt_end = resolve('Конечная грань', 'end-cap')
    assert rebuilt_start != rebuilt_end
    after = save_document(page, tmp_path, 'named-caps-after.json')
    assert after['sketchModel']['extrusions'] == [{**feature, 'depth': -7}]
    assert after['exactModel']['bodies'][0]['brep'] != before['exactModel']['bodies'][0]['brep']
    assert inspect(page, feature['bodyId'])['volume'] == pytest.approx(42)

    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    original_count = tabs.count()
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(
        str(tmp_path / 'named-caps-after.json'),
    )
    expect(tabs).to_have_count(original_count + 1, timeout=120000)
    expect(tabs.last).to_have_attribute('aria-selected', 'true')
    row.click()
    reopened_start = resolve('Начальная грань', 'start-cap')
    reopened_end = resolve('Конечная грань', 'end-cap')
    assert reopened_start != reopened_end
