"""Rebuild a dependent cut before an independent extrusion through the history."""

import math

import pytest
from playwright.sync_api import expect

from test_curves import open_curve
from test_cuts import cut_dialog
from test_drawing import save_document
from test_kernel import prepare
from test_regression import browser, page
from test_sketch import create_sketch, extrude, inspect, start_sketch


def test_cut_moves_between_extrusions_and_unified_order_survives_native_reopen(page, tmp_path):
    prepare(page)
    create_sketch(page, width=10, height=10)
    extrude(page, depth=4)
    other_profile = start_sketch(page, plane='XZ')
    other_profile.get_by_role('button', name='ОК', exact=True).click()
    expect(other_profile).not_to_be_visible(timeout=120000)
    extrude(page, depth=6)
    roots = save_document(page, tmp_path, 'before-cut.json')['sketchModel']
    producer, independent = roots['extrusions']

    cutter = open_curve(page, radius=1)
    cutter.get_by_label('Начало X', exact=True).fill('5')
    cutter.get_by_label('Начало Y', exact=True).fill('5')
    cutter.get_by_label('Начало Z', exact=True).fill('4')
    cutter.get_by_role('button', name='ОК', exact=True).click()
    expect(cutter).not_to_be_visible(timeout=120000)
    create_cut = cut_dialog(page, producer['bodyId'], depth=-2)
    create_cut.get_by_role('button', name='ОК', exact=True).click()
    expect(create_cut).not_to_be_visible(timeout=120000)

    before = save_document(page, tmp_path, 'before-unified-move.json')
    cut, = before['sketchModel']['cuts']
    assert cut['targetBodyId'] == producer['bodyId']
    producer_row = f'extrusion:{producer["id"]}'
    independent_row = f'extrusion:{independent["id"]}'
    cut_row = f'cut:{cut["id"]}'
    default_order = (producer_row, independent_row, cut_row)
    moved_order = (producer_row, cut_row, independent_row)
    history = page.get_by_role('tree', name='Объекты истории построения', exact=True)
    rows = history.locator('[data-history-id^="extrusion:"], [data-history-id^="cut:"]')

    def expect_order(order):
        expect(rows).to_have_count(len(order))
        for index, row_id in enumerate(order):
            expect(rows.nth(index)).to_have_attribute('data-history-id', row_id, timeout=120000)

    def history_shortcut(key):
        page.evaluate('document.activeElement?.blur()')
        page.keyboard.press(key)

    expect_order(default_order)
    rows.last.click()

    # Different extrusion depths identify each operation in the real OCCT worker requests.
    page.evaluate("""() => {
        window.unifiedRebuildRequests = [];
        const send = Worker.prototype.postMessage;
        Worker.prototype.postMessage = function (message, ...args) {
            const request = message?.request;
            if (request?.op === 'extrude-sketch' || request?.op === 'cut-region') {
                window.unifiedRebuildRequests.push([request.op, request.depth]);
            }
            return send.call(this, message, ...args);
        };
    }""")

    controls = page.get_by_role('region', name='Порядок перестроения', exact=True)
    controls.get_by_role('button', name='Переместить к операции…', exact=True).click()
    move = page.get_by_role('dialog', name='Перемещение операции', exact=True)
    target = move.get_by_label('Целевая операция', exact=True)
    move.get_by_label('Положение', exact=True).select_option(label='Перед')
    rebuild = move.get_by_role('button', name='Перестроить', exact=True)

    target.select_option(producer['id'])
    expect(rebuild).to_be_disabled()
    expect_order(default_order)
    assert page.evaluate('window.unifiedRebuildRequests') == []

    target.select_option(independent['id'])
    expect(rebuild).to_be_enabled()
    rebuild.click()
    expect_order(moved_order)
    assert page.evaluate('window.unifiedRebuildRequests') == [
        ['extrude-sketch', 4], ['cut-region', -2], ['extrude-sketch', 6],
    ]

    moved_path = tmp_path / 'unified-order.json'
    moved = save_document(page, tmp_path, moved_path.name)
    assert moved['schemaVersion'] == 44
    assert moved['sketchModel'] == {
        **before['sketchModel'],
        'featureRebuildOrder': [producer['id'], cut['id'], independent['id']],
    }

    history_shortcut('Control+z')
    expect_order(default_order)
    undone = save_document(page, tmp_path, 'unified-order-undone.json')
    assert undone['sketchModel'] == before['sketchModel']
    assert undone['exactModel'] == before['exactModel']
    history_shortcut('Control+y')
    expect_order(moved_order)
    redone = save_document(page, tmp_path, 'unified-order-redone.json')
    assert redone['sketchModel'] == moved['sketchModel']
    assert redone['exactModel'] == moved['exactModel']

    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    tab_count = tabs.count()
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(str(moved_path))
    expect(tabs).to_have_count(tab_count + 1, timeout=120000)
    expect(tabs.last).to_have_attribute('aria-selected', 'true')
    expect_order(moved_order)
    reopened = save_document(page, tmp_path, 'unified-order-reopened.json')
    assert reopened['schemaVersion'] == 44
    assert reopened['sketchModel'] == moved['sketchModel']
    assert inspect(page, cut['bodyId'])['volume'] == pytest.approx(400 - 2 * math.pi)
    assert inspect(page, independent['bodyId'])['volume'] == pytest.approx(36)

    rows.nth(1).click()
    reset = controls.get_by_role('button', name='Сбросить общий порядок', exact=True)
    page.evaluate('window.unifiedRebuildRequests.length = 0')
    reset.click()
    reset_dialog = page.get_by_role('dialog', name='Сброс общего порядка', exact=True)
    reset_dialog.get_by_role('button', name='Перестроить', exact=True).click()
    expect_order(default_order)
    expect(reset).to_have_count(0)
    assert page.evaluate('window.unifiedRebuildRequests') == [
        ['extrude-sketch', 4], ['extrude-sketch', 6], ['cut-region', -2],
    ]
    restored = save_document(page, tmp_path, 'unified-order-reset.json')
    assert restored['sketchModel'] == before['sketchModel']
