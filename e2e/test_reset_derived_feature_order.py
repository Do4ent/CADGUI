"""Reset a native mixed-operation order through the modeling history."""

import pytest
from playwright.sync_api import expect

from test_body_booleans import boolean, cube
from test_drawing import save_document
from test_feature_suppression import confirm_action, history_feature
from test_fusion import fuse
from test_kernel import prepare
from test_regression import browser, page
from test_sketch import inspect


def test_reset_order_rebuilds_and_is_undoable_unless_suppressed(page, tmp_path):
    prepare(page)
    a, b = cube(page, tmp_path), cube(page, tmp_path, x=1)
    union = fuse(page, tmp_path, a, b)
    intersection = boolean(page, tmp_path, 'common', a, b)
    union_row = history_feature(page, 'fusion', union['id'])
    common_row = history_feature(page, 'body-boolean', intersection['id'])
    first = page.locator('[data-history-id^="fusion:"], [data-history-id^="body-boolean:"]').first
    controls = page.get_by_role('region', name='Порядок перестроения', exact=True)
    reset = controls.get_by_role('button', name='Сбросить порядок', exact=True)
    reset_dialog = page.get_by_role('dialog', name='Сброс порядка перестроения', exact=True)

    def history_shortcut(key):
        page.evaluate('document.activeElement?.blur()')
        page.keyboard.press(key)

    common_row.click()
    expect(controls).to_be_visible()
    expect(reset).to_have_count(0)
    controls.get_by_role('button', name='Переместить раньше', exact=True).click()
    page.get_by_role('dialog', name='Изменение порядка перестроения', exact=True).get_by_role(
        'button', name='Перестроить', exact=True
    ).click()
    expect(reset).to_be_enabled(timeout=120000)
    custom = save_document(page, tmp_path, 'custom-order.json')
    assert custom['sketchModel']['derivedFeatureOrder'] == [intersection['id'], union['id']]

    confirm_action(page, 'Подавить операцию', 'Подавление операции', 'Подавить')
    expect(common_row).to_contain_text('Подавлено', timeout=120000)
    union_row.click()
    expect(reset).to_be_disabled()
    expect(reset_dialog).not_to_be_visible()
    history_shortcut('Control+z')
    expect(common_row).not_to_contain_text('Подавлено')
    common_row.click()
    expect(reset).to_be_enabled()

    # Observe the real rebuild requests without intercepting the kernel results.
    page.evaluate("""() => {
        window.derivedRebuildOps = [];
        const send = Worker.prototype.postMessage;
        Worker.prototype.postMessage = function (message, ...args) {
            const op = message?.request?.op;
            if (op === 'boolean' || op === 'body-boolean') window.derivedRebuildOps.push(op);
            return send.call(this, message, ...args);
        };
    }""")
    reset.click()
    reset_dialog.get_by_role('button', name='Отмена', exact=True).click()
    expect(reset_dialog).not_to_be_visible()
    assert page.evaluate('window.derivedRebuildOps') == []
    cancelled = save_document(page, tmp_path, 'cancel-reset.json')
    assert cancelled['sketchModel'] == custom['sketchModel']
    assert cancelled['exactModel'] == custom['exactModel']

    reset.click()
    reset_dialog.get_by_role('button', name='Перестроить', exact=True).click()
    expect(first).to_have_attribute('data-history-id', f'fusion:{union["id"]}', timeout=120000)
    expect(reset).to_have_count(0)
    assert page.evaluate('window.derivedRebuildOps') == ['boolean', 'body-boolean']
    restored_path = tmp_path / 'reset-order.json'
    restored = save_document(page, tmp_path, restored_path.name)
    assert 'derivedFeatureOrder' not in restored['sketchModel']
    for key in ('fusions', 'bodyBooleans'):
        assert restored['sketchModel'][key] == custom['sketchModel'][key]
    assert inspect(page, union['bodyId'])['volume'] == pytest.approx(12)
    assert inspect(page, intersection['bodyId'])['volume'] == pytest.approx(4)

    history_shortcut('Control+z')
    expect(first).to_have_attribute('data-history-id', f'body-boolean:{intersection["id"]}')
    undone = save_document(page, tmp_path, 'undo-reset.json')
    assert undone['sketchModel'] == custom['sketchModel']
    assert undone['exactModel'] == custom['exactModel']
    history_shortcut('Control+y')
    expect(first).to_have_attribute('data-history-id', f'fusion:{union["id"]}')

    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    tab_count = tabs.count()
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(str(restored_path))
    expect(tabs).to_have_count(tab_count + 1, timeout=120000)
    expect(tabs.last).to_have_attribute('aria-selected', 'true')
    expect(first).to_have_attribute('data-history-id', f'fusion:{union["id"]}')
    common_row.click()
    expect(controls).to_be_visible()
    expect(reset).to_have_count(0)
    reopened = save_document(page, tmp_path, 'reopened-reset.json')
    assert reopened['sketchModel'] == restored['sketchModel']
