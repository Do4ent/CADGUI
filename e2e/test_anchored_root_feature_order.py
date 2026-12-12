"""Reorder independent extrusions through the modeling history."""

from playwright.sync_api import expect

from test_drawing import save_document
from test_kernel import prepare
from test_regression import browser, page
from test_sketch import create_sketch, extrude


def test_move_extrusion_before_anchor_across_two_positions(page, tmp_path):
    prepare(page)
    create_sketch(page)
    for depth in (4, 6, 8):
        extrude(page, depth=depth)

    before = save_document(page, tmp_path, 'extrusions-before.json')
    first, middle, last = before['sketchModel']['extrusions']
    history = page.get_by_role('tree', name='Объекты истории построения', exact=True)
    rows = history.locator('[data-history-id^="extrusion:"]')

    def expect_history_order(*features):
        expect(rows).to_have_count(len(features))
        for index, feature in enumerate(features):
            expect(rows.nth(index)).to_have_attribute(
                'data-history-id', f'extrusion:{feature["id"]}', timeout=120000
            )

    expect_history_order(first, middle, last)
    rows.last.click()

    # Each extrusion has a distinct depth, so the real worker requests identify its order.
    page.evaluate("""() => {
        window.extrusionRebuildDepths = [];
        const send = Worker.prototype.postMessage;
        Worker.prototype.postMessage = function (message, ...args) {
            if (message?.request?.op === 'extrude-sketch') {
                window.extrusionRebuildDepths.push(message.request.depth);
            }
            return send.call(this, message, ...args);
        };
    }""")

    controls = page.get_by_role('region', name='Порядок перестроения', exact=True)
    controls.get_by_role('button', name='Переместить к операции…', exact=True).click()
    dialog = page.get_by_role('dialog', name='Перемещение операции', exact=True)
    target = dialog.get_by_label('Целевая операция', exact=True)
    position = dialog.get_by_label('Положение', exact=True)
    rebuild = dialog.get_by_role('button', name='Перестроить', exact=True)
    expect(rebuild).to_be_disabled()
    target.select_option(middle['id'])
    position.select_option(label='После')
    expect(rebuild).to_be_disabled()
    target.select_option(first['id'])
    position.select_option(label='Перед')
    rebuild.click()

    expect_history_order(last, first, middle)
    assert page.evaluate('window.extrusionRebuildDepths') == [8, 4, 6]
    reordered = save_document(page, tmp_path, 'extrusions-reordered.json')
    assert reordered['sketchModel']['extrusions'] == [last, first, middle]

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    expect_history_order(first, middle, last)
    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+y')
    expect_history_order(last, first, middle)
