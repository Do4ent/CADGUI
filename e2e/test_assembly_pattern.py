"""Linear assembly patterns preview, check, and commit world-space copies."""

from playwright.sync_api import expect

from test_assembly_instances import add_occurrence, instance_marker
from test_assembly_mates import assert_world_pose
from test_drawing import save_document
from test_kernel import create_box, prepare
from test_regression import browser, page


def test_assembly_pattern_preview_cancel_validation_and_history(page, tmp_path):
    prepare(page)
    create_box(page)
    source = save_document(page, tmp_path, 'pattern-source.json')['exactModel']
    source_id = source['bodies'][0]['id']
    page.get_by_role('button', name='Сборка', exact=True).click()
    ribbon = page.get_by_label('Контекстные команды: Сборка', exact=True)
    pattern = ribbon.locator('[data-ribbon-action="pattern"]')
    expect(pattern).to_be_disabled()

    add_occurrence(page, source_id, 'Крепление 2', [8, 3, 5], [0, 0, 90])
    before = save_document(page, tmp_path, 'pattern-before.json')
    (seed,) = before['assemblyInstances']
    seed_id = seed['id']
    assert_world_pose(page, seed_id, [8, 3, 5], 90)
    expect(pattern).to_be_enabled()

    panel = page.get_by_role('region', name='Вхождения деталей', exact=True)
    rows = panel.locator('[data-assembly-occurrence]')
    markers = page.locator('[data-assembly-instance]')
    preview = page.locator(f'[data-assembly-instance]:not([data-assembly-instance="{seed_id}"])')
    dialog = page.get_by_role('dialog', name='Линейный массив', exact=True)
    seed_field = dialog.get_by_label('Исходное вхождение', exact=True)
    axis = dialog.get_by_label('Ось массива', exact=True)
    count = dialog.get_by_label('Количество', exact=True)
    step = dialog.get_by_label('Шаг (мм)', exact=True)
    prefix = dialog.get_by_label('Префикс имени', exact=True)
    confirm = dialog.get_by_role('button', name='ОК', exact=True)
    check = dialog.get_by_role('button', name='Проверить пересечения тел', exact=True)
    overlap = dialog.get_by_text('Перекрытие габаритных рамок', exact=False)
    intersections = dialog.get_by_text('Пересечений тел: 3', exact=False)

    def fill_pattern(direction, spacing):
        seed_field.select_option(seed_id)
        axis.select_option(direction)
        count.fill('3')
        step.fill(str(spacing))
        prefix.fill('Опора')

    def assert_preview(positions):
        expect(markers).to_have_count(3, timeout=120000)
        expect(rows).to_have_count(1)
        for position in positions:
            serialized = '[' + ','.join(map(str, position)) + ']'
            marker = preview.and_(page.locator(f'[data-assembly-world-position="{serialized}"]'))
            expect(marker).to_have_count(1)
            assert_world_pose(page, marker.get_attribute('data-assembly-instance'), position, 90)
        assert_world_pose(page, seed_id, [8, 3, 5], 90)

    pattern.click()
    fill_pattern('Y', -7)
    expect(confirm).to_be_enabled()
    assert_preview([[8, -4, 5], [8, -11, 5]])
    axis.select_option('X')
    step.fill('1')
    expect(overlap).to_contain_text('пар: 3', timeout=120000)
    expect(overlap).to_contain_text('Проверка пересечений тел не выполнялась.')
    expect(confirm).to_be_enabled()
    assert_preview([[9, 3, 5], [10, 3, 5]])
    check.click()
    expect(intersections).to_be_visible(timeout=120000)
    # The first adjacent pair shares a 2 × 2 × 4 mm box.
    expect(dialog).to_contain_text('· 16 мм³.')
    expect(confirm).to_be_enabled()
    assert_preview([[9, 3, 5], [10, 3, 5]])

    prefix.fill('Черновик')
    expect(intersections).not_to_be_visible()
    expect(overlap).to_contain_text('пар: 3')
    expect(overlap).to_contain_text('Проверка пересечений тел не выполнялась.')
    prefix.fill('Опора')
    step.fill('3')
    expect(overlap).not_to_be_visible()
    assert_preview([[11, 3, 5], [14, 3, 5]])
    step.fill('6')
    assert_preview([[14, 3, 5], [20, 3, 5]])

    for field, invalid, valid in (
        (count, '1', '3'),
        (count, '2.5', '3'),
        (step, '0', '6'),
        (prefix, '', 'Опора'),
        (prefix, 'Крепление', 'Опора'),
    ):
        field.fill(invalid)
        expect(confirm).to_be_disabled()
        expect(markers).to_have_count(1)
        expect(rows).to_have_count(1)
        field.fill(valid)
        expect(confirm).to_be_enabled()

    assert_preview([[14, 3, 5], [20, 3, 5]])
    dialog.get_by_role('button', name='Отмена', exact=True).click()
    expect(dialog).not_to_be_visible()
    expect(markers).to_have_count(1)
    canceled = save_document(page, tmp_path, 'pattern-canceled.json')
    assert canceled['assemblyInstances'] == [seed]
    assert canceled['exactModel'] == source

    pattern.click()
    fill_pattern('Z', -2)
    positions = [[8, 3, 3], [8, 3, 1]]
    expect(overlap).to_contain_text('пар: 2', timeout=120000)
    expect(confirm).to_be_enabled()
    assert_preview(positions)
    confirm.click()
    expect(dialog).not_to_be_visible()
    expect(rows).to_have_count(3)
    saved = save_document(page, tmp_path, 'pattern-saved.json')
    occurrences = saved['assemblyInstances']
    assert saved['exactModel'] == source
    assert occurrences[0] == seed
    copies = occurrences[1:]
    assert len({occurrence['id'] for occurrence in occurrences}) == 3
    for index, (copy, position) in enumerate(zip(copies, positions), start=2):
        assert copy['name'] == f'Опора {index}'
        assert copy['sourceBodyId'] == source_id
        assert copy['position'] == position
        assert copy['rotation'] == seed['rotation']
        expect(rows.and_(page.locator(f'[data-assembly-occurrence="{copy["id"]}"]'))).to_contain_text(copy['name'])
        assert_world_pose(page, copy['id'], position, 90)

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    expect(rows).to_have_count(1)
    expect(markers).to_have_count(1)
    for copy in copies:
        expect(instance_marker(page, copy['id'])).not_to_be_attached()
    undone = save_document(page, tmp_path, 'pattern-undo.json')
    assert undone['assemblyInstances'] == [seed]
    assert undone['exactModel'] == source

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+y')
    expect(rows).to_have_count(3)
    redone = save_document(page, tmp_path, 'pattern-redo.json')
    assert redone['assemblyInstances'] == occurrences

    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    tab_count = tabs.count()
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(
        str(tmp_path / 'pattern-saved.json')
    )
    expect(tabs).to_have_count(tab_count + 1, timeout=120000)
    reopened = save_document(page, tmp_path, 'pattern-reopened.json')
    assert reopened['assemblyInstances'] == occurrences
    assert reopened['exactModel'] == source
    for occurrence in occurrences:
        assert_world_pose(page, occurrence['id'], occurrence['position'], 90)


def test_assembly_pattern_exact_check_rejects_rotated_box_bounds_false_positive(page, tmp_path):
    prepare(page)
    create_box(page)
    source = save_document(page, tmp_path, 'pattern-oblique-source.json')['exactModel']
    source_id = source['bodies'][0]['id']
    page.get_by_role('button', name='Сборка', exact=True).click()
    add_occurrence(page, source_id, 'Повернутая опора', [8, 3, 5], [0, 0, 45])
    before = save_document(page, tmp_path, 'pattern-oblique-before.json')

    ribbon = page.get_by_label('Контекстные команды: Сборка', exact=True)
    ribbon.locator('[data-ribbon-action="pattern"]').click()
    dialog = page.get_by_role('dialog', name='Линейный массив', exact=True)
    dialog.get_by_label('Ось массива', exact=True).select_option('X')
    dialog.get_by_label('Количество', exact=True).fill('2')
    dialog.get_by_label('Префикс имени', exact=True).fill('Новая опора')
    # 3.2 mm is below the rotated AABB's X span (5/sqrt(2)), while its
    # projection onto the box's local X exceeds the 2 mm solid width.
    dialog.get_by_label('Шаг (мм)', exact=True).fill('3.2')
    overlap = dialog.get_by_text('Перекрытие габаритных рамок', exact=False)
    expect(overlap).to_contain_text('пар: 1', timeout=120000)

    dialog.get_by_role('button', name='Проверить пересечения тел', exact=True).click()
    expect(dialog.get_by_text('Пересечений тел: 0', exact=False)).to_be_visible(timeout=120000)
    expect(overlap).to_contain_text('пар: 1')
    expect(dialog.get_by_role('button', name='ОК', exact=True)).to_be_enabled()
    dialog.get_by_role('button', name='Отмена', exact=True).click()
    expect(dialog).not_to_be_visible()
    expect(page.locator('[data-assembly-instance]')).to_have_count(1)
    canceled = save_document(page, tmp_path, 'pattern-oblique-canceled.json')
    assert canceled['assemblyInstances'] == before['assemblyInstances']
    assert canceled['exactModel'] == source
