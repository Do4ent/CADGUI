"""Whole-assembly interference checks the current placements without editing them."""

from playwright.sync_api import expect

from test_assembly_instances import add_occurrence
from test_drawing import save_document
from test_kernel import create_box, prepare
from test_regression import browser, page


def test_assembly_interference_reports_overlap_and_rechecks_after_move(page, tmp_path):
    prepare(page)
    create_box(page)
    source = save_document(page, tmp_path, 'interference-source.json')
    source_id = source['exactModel']['bodies'][0]['id']
    page.get_by_role('button', name='Сборка', exact=True).click()
    panel = page.get_by_role('region', name='Вхождения деталей', exact=True)
    launcher = panel.get_by_role('button', name='Проверка пересечений', exact=True)
    expect(launcher).to_be_disabled()
    add_occurrence(page, source_id, 'Основание', [8, 3, 5], [0, 0, 0])
    expect(launcher).to_be_disabled()
    add_occurrence(page, source_id, 'Опора', [9, 3, 5], [0, 0, 0])
    expect(launcher).to_be_enabled()
    add_occurrence(page, source_id, 'Дальняя деталь', [20, 3, 5], [0, 0, 0])
    before = save_document(page, tmp_path, 'interference-before.json')

    report = page.get_by_role('dialog', name='Проверка пересечений', exact=True)
    check = report.get_by_role('button', name='Проверить', exact=True)
    close = report.get_by_role('button', name='Закрыть', exact=True)
    launcher.click()
    check.click()
    expect(report.get_by_text('Пересечений: 1', exact=True)).to_be_visible(timeout=120000)
    expect(report).to_contain_text('Основание')
    expect(report).to_contain_text('Опора')
    # The common solid has dimensions 1 × 3 × 4 mm.
    expect(report).to_contain_text('12 мм³')
    close.click()
    expect(report).not_to_be_visible()
    assert save_document(page, tmp_path, 'interference-after.json') == before

    moving_row = panel.locator('[data-assembly-occurrence]').filter(has_text='Опора')
    moving_row.get_by_role('button', name='Изменить вхождение', exact=True).click()
    editor = page.get_by_role('dialog', name='Вхождение детали', exact=True)
    editor.get_by_label('Смещение X', exact=True).fill('12')
    editor.get_by_role('button', name='ОК', exact=True).click()
    expect(editor).not_to_be_visible()
    expect(moving_row).to_have_attribute('data-assembly-world-position', '[12,3,5]')
    moved = save_document(page, tmp_path, 'interference-moved.json')

    launcher.click()
    check.click()
    expect(report.get_by_text('Пересечений: 0', exact=True)).to_be_visible(timeout=120000)
    close.click()
    expect(report).not_to_be_visible()
    assert save_document(page, tmp_path, 'interference-rechecked.json') == moved

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    expect(moving_row).to_have_attribute('data-assembly-world-position', '[9,3,5]')
    undone = save_document(page, tmp_path, 'interference-undo.json')
    assert undone['assemblyInstances'] == before['assemblyInstances']
    assert undone['exactModel'] == before['exactModel']
