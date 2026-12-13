"""Move mixed sketch roots through history and reopen their native order."""

from playwright.sync_api import expect

from test_drawing import save_document
from test_kernel import prepare
from test_regression import browser, page
from test_revolution import open_revolution
from test_sketch import create_sketch, extrude, select_sketch


def test_move_revolution_before_extrusion_and_reset_after_reopen(page, tmp_path):
    prepare(page)
    sketch_id = create_sketch(page)
    extrude(page, depth=4)
    select_sketch(page, sketch_id)
    revolution_dialog = open_revolution(page)
    revolution_dialog.get_by_role('button', name='ОК', exact=True).click()
    expect(revolution_dialog).not_to_be_visible(timeout=120000)

    before = save_document(page, tmp_path, 'roots-before.json')
    assert before['schemaVersion'] == 31
    initial = before['sketchModel']
    assert 'rootFeatureOrder' not in initial
    extrusion, = initial['extrusions']
    revolution, = initial['revolutions']
    extrusion_row = f'extrusion:{extrusion["id"]}'
    revolution_row = f'revolution:{revolution["id"]}'
    history = page.get_by_role('tree', name='Объекты истории построения', exact=True)
    rows = history.locator('[data-history-id^="extrusion:"], [data-history-id^="revolution:"]')

    def expect_history_order(*row_ids):
        expect(rows).to_have_count(len(row_ids))
        for index, row_id in enumerate(row_ids):
            expect(rows.nth(index)).to_have_attribute('data-history-id', row_id, timeout=120000)

    expect_history_order(extrusion_row, revolution_row)
    history.locator(f'[data-history-id="{revolution_row}"]').click()
    controls = page.get_by_role('region', name='Порядок перестроения', exact=True)
    controls.get_by_role('button', name='Переместить к операции…', exact=True).click()
    dialog = page.get_by_role('dialog', name='Перемещение операции', exact=True)
    dialog.get_by_label('Целевая операция', exact=True).select_option(extrusion['id'])
    dialog.get_by_label('Положение', exact=True).select_option(label='Перед')

    # Record actual dispatches while letting the worker execute every BRep rebuild.
    page.evaluate("""() => {
        window.rootRebuildRequests = [];
        const send = Worker.prototype.postMessage;
        Worker.prototype.postMessage = function (message, ...args) {
            const request = message?.request;
            if (request?.op === 'extrude-sketch') {
                window.rootRebuildRequests.push([request.op, request.depth]);
            } else if (request?.op === 'revolve-region') {
                window.rootRebuildRequests.push([request.op, request.angle]);
            }
            return send.call(this, message, ...args);
        };
    }""")
    dialog.get_by_role('button', name='Перестроить', exact=True).click()
    expect_history_order(revolution_row, extrusion_row)
    reversed_dispatch = [['revolve-region', 360], ['extrude-sketch', 4]]
    assert page.evaluate('window.rootRebuildRequests.splice(0)') == reversed_dispatch

    reordered_path = tmp_path / 'roots-reordered.json'
    reordered = save_document(page, tmp_path, reordered_path.name)
    assert reordered['schemaVersion'] == 31
    order = [revolution['id'], extrusion['id']]
    assert reordered['sketchModel'] == {**initial, 'rootFeatureOrder': order}

    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    tab_count = tabs.count()
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(str(reordered_path))
    expect(tabs).to_have_count(tab_count + 1, timeout=120000)
    expect(tabs.last).to_have_attribute('aria-selected', 'true')
    expect_history_order(revolution_row, extrusion_row)
    assert page.evaluate('window.rootRebuildRequests.splice(0)') == reversed_dispatch
    reopened = save_document(page, tmp_path, 'roots-reopened.json')
    assert reopened['sketchModel'] == reordered['sketchModel']

    select_sketch(page, sketch_id)
    extrude(page, depth=6)
    appended = save_document(page, tmp_path, 'roots-appended.json')['sketchModel']
    original, added = appended['extrusions']
    assert original == extrusion
    assert appended['rootFeatureOrder'] == [*order, added['id']]
    added_row = f'extrusion:{added["id"]}'
    expect_history_order(revolution_row, extrusion_row, added_row)
    page.evaluate('window.rootRebuildRequests.length = 0')

    reset = controls.get_by_role('button', name='Сбросить порядок выдавливаний и вращений', exact=True)
    reset.click()
    reset_dialog = page.get_by_role('dialog', name='Сброс порядка выдавливаний и вращений', exact=True)
    reset_dialog.get_by_role('button', name='Перестроить', exact=True).click()
    expect_history_order(extrusion_row, added_row, revolution_row)
    expect(reset).to_have_count(0)
    assert page.evaluate('window.rootRebuildRequests') == [
        ['extrude-sketch', 4], ['extrude-sketch', 6], ['revolve-region', 360],
    ]
    restored = save_document(page, tmp_path, 'roots-reset.json')['sketchModel']
    assert restored == {**initial, 'extrusions': [extrusion, added]}
