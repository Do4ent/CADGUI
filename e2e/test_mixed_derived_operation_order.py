"""Order independent operations across feature kinds through the real CAD history."""

import pytest
from playwright.sync_api import expect

from test_body_booleans import boolean, cube
from test_drawing import save_document
from test_feature_suppression import history_feature
from test_fusion import fuse
from test_kernel import prepare
from test_regression import browser, page
from test_sketch import inspect


def test_reorder_mixed_operations_and_reject_adjacent_dependency(page, tmp_path):
    prepare(page)
    a, b = cube(page, tmp_path), cube(page, tmp_path, x=1)
    union = fuse(page, tmp_path, a, b)
    intersection = boolean(page, tmp_path, 'common', a, b)
    before = save_document(page, tmp_path, 'mixed-order-before.json')
    current_order = [union['id'], intersection['id']]
    reversed_order = [intersection['id'], union['id']]
    history = page.get_by_role('tree', name='Объекты истории построения', exact=True)
    derived_rows = history.locator('[data-history-id^="fusion:"], [data-history-id^="body-boolean:"]')

    def history_order():
        return derived_rows.evaluate_all('(nodes) => nodes.map(node => node.dataset.historyId.split(":")[1])')

    expect(derived_rows).to_have_count(2)
    assert history_order() == current_order
    history_feature(page, 'body-boolean', intersection['id']).click()
    controls = page.get_by_role('region', name='Порядок перестроения', exact=True)
    earlier = controls.get_by_role('button', name='Переместить раньше', exact=True)
    later = controls.get_by_role('button', name='Переместить позже', exact=True)
    dialog = page.get_by_role('dialog', name='Изменение порядка перестроения', exact=True)
    expect(earlier).to_be_enabled()
    earlier.click()
    dialog.get_by_role('button', name='Отмена', exact=True).click()
    expect(dialog).not_to_be_visible()
    assert history_order() == current_order
    assert save_document(page, tmp_path, 'mixed-order-cancel.json') == before

    earlier.click()
    dialog.get_by_role('button', name='Перестроить', exact=True).click()
    expect(later).to_be_enabled(timeout=120000)
    assert history_order() == reversed_order
    reordered_path = tmp_path / 'mixed-order-reordered.json'
    reordered = save_document(page, tmp_path, reordered_path.name)
    assert reordered['sketchModel']['derivedFeatureOrder'] == reversed_order
    for kind in ('fusions', 'bodyBooleans'):
        assert reordered['sketchModel'][kind] == before['sketchModel'][kind]
    assert {body['id'] for body in reordered['exactModel']['bodies']} == {
        body['id'] for body in before['exactModel']['bodies']
    }

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    expect(derived_rows.first).to_have_attribute('data-history-id', f'fusion:{union["id"]}')
    undone = save_document(page, tmp_path, 'mixed-order-undone.json')
    assert undone['sketchModel'] == before['sketchModel']
    assert undone['exactModel'] == before['exactModel']
    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+y')
    expect(derived_rows.first).to_have_attribute('data-history-id', f'body-boolean:{intersection["id"]}')
    redone = save_document(page, tmp_path, 'mixed-order-redone.json')
    assert redone['sketchModel'] == reordered['sketchModel']
    assert redone['exactModel'] == reordered['exactModel']

    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    tab_count = tabs.count()
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(str(reordered_path))
    expect(tabs).to_have_count(tab_count + 1, timeout=120000)
    expect(tabs.last).to_have_attribute('aria-selected', 'true')
    assert history_order() == reversed_order
    reopened = save_document(page, tmp_path, 'mixed-order-reopened.json')
    assert reopened['sketchModel'] == reordered['sketchModel']
    assert inspect(page, union['bodyId'])['volume'] == pytest.approx(12)
    assert inspect(page, intersection['bodyId'])['volume'] == pytest.approx(4)

    dependent = boolean(page, tmp_path, 'common', union['bodyId'], a)
    assert history_order() == [*reversed_order, dependent['id']]
    history_feature(page, 'body-boolean', dependent['id']).click()
    expect(earlier).to_be_disabled()
    history_feature(page, 'fusion', union['id']).click()
    expect(later).to_be_disabled()
    expect(earlier).to_be_enabled()
    expect(dialog).not_to_be_visible()
    guarded = save_document(page, tmp_path, 'mixed-order-dependent.json')
    assert guarded['sketchModel']['derivedFeatureOrder'] == [*reversed_order, dependent['id']]
    assert inspect(page, dependent['bodyId'])['volume'] == pytest.approx(8)
