"""Whole-assembly interference checks the current placements without editing them."""

from playwright.sync_api import expect
from pytest import approx

from test_assembly_instances import add_occurrence, instance_marker
from test_drawing import save_document
from test_kernel import create_box, prepare
from test_regression import browser, page


def test_assembly_interference_highlights_pairs_and_rechecks_after_move(page, tmp_path):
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
    add_occurrence(page, source_id, 'Крышка', [10, 3, 5], [0, 0, 0])
    before = save_document(page, tmp_path, 'interference-before.json')
    markers = {
        item['name']: instance_marker(page, item['id']) for item in before['assemblyInstances']
    }
    for marker in markers.values():
        expect(marker).to_be_attached(timeout=120000)
    highlighted = page.locator('[data-assembly-instance][data-interference-role]')
    isolated = page.locator('[data-assembly-instance][data-interference-isolated="true"]')
    volume_preview = page.locator('[data-interference-volume]')
    zoom_preview = page.locator('[data-interference-zoom="true"]')

    report = page.get_by_role('dialog', name='Проверка пересечений', exact=True)
    check = report.get_by_role('button', name='Проверить', exact=True)
    close = report.get_by_role('button', name='Закрыть', exact=True)
    result = report.get_by_text('Пересечений: 2', exact=True)
    table = report.get_by_role('table', name='Пересекающиеся пары', exact=True)
    first_pair = page.get_by_role('button', name='Подсветить пару 1', exact=True)
    second_pair = page.get_by_role('button', name='Подсветить пару 2', exact=True)
    isolate = report.get_by_role('button', name='Изолировать пару', exact=True)
    show_volume = report.get_by_role('button', name='Показать объём пересечения', exact=True)
    zoom = report.get_by_role('button', name='Приблизить к пересечению', exact=True)
    controls = (isolate, show_volume, zoom)
    previews = (isolated, volume_preview, zoom_preview)

    def expect_inspection_cleared(pair_selected=False):
        for control in controls:
            if pair_selected:
                expect(control).to_be_visible()
                expect(control).to_have_attribute('aria-pressed', 'false')
            else:
                expect(control).not_to_be_visible()
        for preview in previews:
            expect(preview).to_have_count(0)

    def expect_highlight(pair):
        cells = table.get_by_role('row').filter(has=pair).get_by_role('cell')
        first_name, second_name = cells.nth(0).inner_text(), cells.nth(1).inner_text()
        expect(highlighted).to_have_count(2)
        expect(markers[first_name]).to_have_attribute('data-interference-role', 'first')
        expect(markers[second_name]).to_have_attribute('data-interference-role', 'second')
        return {first_name, second_name}

    launcher.click()
    check.click()
    expect(result).to_be_visible(timeout=120000)
    # Each common solid has dimensions 1 × 3 × 4 mm.
    expect(table.get_by_role('cell', name='12 мм³', exact=True)).to_have_count(2)
    expect(first_pair).to_have_attribute('aria-pressed', 'false')
    expect(second_pair).to_have_attribute('aria-pressed', 'false')
    expect(highlighted).to_have_count(0)
    expect_inspection_cleared()

    first_pair.click()
    expect(first_pair).to_have_attribute('aria-pressed', 'true')
    expect(second_pair).to_have_attribute('aria-pressed', 'false')
    first_names = expect_highlight(first_pair)
    assert first_names == {'Основание', 'Опора'}
    expect_inspection_cleared(pair_selected=True)

    isolate.click()
    expect(isolate).to_have_attribute('aria-pressed', 'true')
    expect(isolated).to_have_count(2)
    for name, marker in markers.items():
        expect(marker).to_be_attached()
        if name in first_names:
            expect(marker).to_have_attribute('data-interference-isolated', 'true')
        else:
            expect(marker).not_to_have_attribute('data-interference-isolated', 'true')
    isolate.click()
    expect(isolate).to_have_attribute('aria-pressed', 'false')
    expect(isolated).to_have_count(0)

    show_volume.click()
    expect(show_volume).to_have_attribute('aria-pressed', 'true')
    expect(volume_preview).to_have_count(1, timeout=120000)
    assert float(volume_preview.get_attribute('data-interference-volume')) == approx(12)
    show_volume.click()
    expect(show_volume).to_have_attribute('aria-pressed', 'false')
    expect(volume_preview).to_have_count(0)

    zoom.click()
    expect(zoom).to_have_attribute('aria-pressed', 'true')
    expect(zoom_preview).to_have_count(1, timeout=120000)
    zoom.click()
    expect(zoom).to_have_attribute('aria-pressed', 'false')
    expect(zoom_preview).to_have_count(0)

    isolate.click()
    show_volume.click()
    zoom.click()
    expect(isolated).to_have_count(2)
    expect(volume_preview).to_have_count(1, timeout=120000)
    expect(zoom_preview).to_have_count(1, timeout=120000)

    second_pair.click()
    expect(first_pair).to_have_attribute('aria-pressed', 'false')
    expect(second_pair).to_have_attribute('aria-pressed', 'true')
    assert expect_highlight(second_pair) == {'Опора', 'Крышка'}
    expect_inspection_cleared(pair_selected=True)
    second_pair.press('Space')
    expect(second_pair).to_have_attribute('aria-pressed', 'false')
    expect(highlighted).to_have_count(0)
    expect_inspection_cleared()

    first_pair.click()
    expect(highlighted).to_have_count(2)
    check.click()
    expect(result).to_be_visible(timeout=120000)
    expect(first_pair).to_have_attribute('aria-pressed', 'false')
    expect(second_pair).to_have_attribute('aria-pressed', 'false')
    expect(highlighted).to_have_count(0)
    expect_inspection_cleared()

    second_pair.click()
    expect(highlighted).to_have_count(2)
    close.click()
    expect(report).not_to_be_visible()
    expect(highlighted).to_have_count(0)
    expect_inspection_cleared()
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
