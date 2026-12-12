"""Reorder native derived features by choosing another operation as the target."""

import pytest
from playwright.sync_api import expect

from test_body_booleans import boolean, cube
from test_drawing import save_document
from test_feature_suppression import history_feature
from test_fusion import fuse
from test_kernel import prepare
from test_regression import browser, page
from test_sketch import inspect


def test_move_derived_operation_to_target_across_two_positions(page, tmp_path):
    prepare(page)
    a, b = cube(page, tmp_path), cube(page, tmp_path, x=1)
    union = fuse(page, tmp_path, a, b)
    intersection = boolean(page, tmp_path, 'common', a, b)
    subtraction = boolean(page, tmp_path, 'cut', a, b)
    current_order = [union['id'], intersection['id'], subtraction['id']]
    moved_order = [subtraction['id'], union['id'], intersection['id']]
    history = page.get_by_role('tree', name='Объекты истории построения', exact=True)
    rows = history.locator('[data-history-id^="fusion:"], [data-history-id^="body-boolean:"]')
    expect(rows).to_have_count(3)

    def history_order():
        return rows.evaluate_all('(nodes) => nodes.map(node => node.dataset.historyId.split(":")[1])')

    def history_shortcut(key):
        page.evaluate('document.activeElement?.blur()')
        page.keyboard.press(key)

    assert history_order() == current_order
    history_feature(page, 'body-boolean', subtraction['id']).click()
    controls = page.get_by_role('region', name='Порядок перестроения', exact=True)
    move = controls.get_by_role('button', name='Переместить к операции…', exact=True)
    dialog = page.get_by_role('dialog', name='Перемещение операции', exact=True)
    target = dialog.get_by_label('Целевая операция', exact=True)
    position = dialog.get_by_label('Положение', exact=True)
    rebuild = dialog.get_by_role('button', name='Перестроить', exact=True)

    # Record the actual OCCT dispatch sequence while keeping the worker unmodified.
    page.evaluate("""() => {
        window.anchoredRebuildOps = [];
        const send = Worker.prototype.postMessage;
        Worker.prototype.postMessage = function (message, ...args) {
            const request = message?.request;
            if (request?.op === 'boolean') window.anchoredRebuildOps.push('fusion');
            if (request?.op === 'body-boolean') window.anchoredRebuildOps.push(request.kind);
            return send.call(this, message, ...args);
        };
    }""")

    move.click()
    expect(rebuild).to_be_disabled()
    target.select_option(intersection['id'])
    position.select_option(label='После')
    expect(rebuild).to_be_disabled()
    target.select_option(union['id'])
    position.select_option(label='Перед')
    expect(rebuild).to_be_enabled()
    dialog.get_by_role('button', name='Отмена', exact=True).click()
    expect(dialog).not_to_be_visible()
    assert history_order() == current_order
    assert page.evaluate('window.anchoredRebuildOps') == []

    move.click()
    target.select_option(union['id'])
    position.select_option(label='Перед')
    rebuild.click()
    expect(rows.first).to_have_attribute('data-history-id', f'body-boolean:{subtraction["id"]}', timeout=120000)
    assert history_order() == moved_order
    assert page.evaluate('window.anchoredRebuildOps') == ['cut', 'fusion', 'common']

    moved_path = tmp_path / 'anchored-order.json'
    moved = save_document(page, tmp_path, moved_path.name)
    assert moved['sketchModel']['derivedFeatureOrder'] == moved_order
    assert [feature['id'] for feature in moved['sketchModel']['bodyBooleans']] == [
        intersection['id'], subtraction['id']
    ]

    history_shortcut('Control+z')
    expect(rows.first).to_have_attribute('data-history-id', f'fusion:{union["id"]}')
    assert history_order() == current_order
    history_shortcut('Control+y')
    expect(rows.first).to_have_attribute('data-history-id', f'body-boolean:{subtraction["id"]}')
    assert history_order() == moved_order

    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    tab_count = tabs.count()
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(str(moved_path))
    expect(tabs).to_have_count(tab_count + 1, timeout=120000)
    expect(tabs.last).to_have_attribute('aria-selected', 'true')
    assert history_order() == moved_order
    reopened = save_document(page, tmp_path, 'reopened-anchored-order.json')
    assert reopened['sketchModel'] == moved['sketchModel']
    assert inspect(page, union['bodyId'])['volume'] == pytest.approx(12)
    assert inspect(page, intersection['bodyId'])['volume'] == pytest.approx(4)
    assert inspect(page, subtraction['bodyId'])['volume'] == pytest.approx(4)
