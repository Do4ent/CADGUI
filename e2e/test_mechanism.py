"""Interactive slider drive in the assembly viewport."""

from playwright.sync_api import expect

from test_assembly_instances import add_occurrence
from test_assembly_mates import assert_world_pose
from test_drawing import save_document
from test_kernel import create_box, prepare, rows
from test_regression import browser, page


def test_slider_drive_previews_stops_cancels_and_commits_one_undo_step(page, tmp_path):
    prepare(page)
    page.get_by_title('Новый документ', exact=True).click()
    create_box(page)
    source = save_document(page, tmp_path, 'mechanism-source.json')['exactModel']
    source_id = source['bodies'][0]['id']
    rows(page).locator('input[type="checkbox"]').uncheck()
    page.get_by_role('button', name='Сборка', exact=True).click()
    page.locator('.multi-view-tools').get_by_role('button', name='4', exact=True).click()
    page.locator('.view-wrap').first.get_by_title('Развернуть / восстановить', exact=True).click()
    view = page.locator('.view-wrap')
    expect(view).to_have_count(1)
    expect(view.locator('.filetab')).to_contain_text('Спереди')
    canvas = view.locator('.viewport canvas').first
    add_occurrence(page, source_id, 'Рельс', [-5, 0, 0], [0, 0, 90])
    add_occurrence(page, source_id, 'Каретка', [5, 0, 0], [0, 0, 120])
    occurrences = save_document(page, tmp_path, 'mechanism-occurrences.json')['assemblyInstances']
    by_name = {item['name']: item['id'] for item in occurrences}
    leader, follower = by_name['Рельс'], by_name['Каретка']

    panel = page.get_by_role('region', name='Вхождения деталей', exact=True)
    panel.get_by_role('button', name='Создать сопряжение', exact=True).click()
    page.get_by_label('Тип сопряжения', exact=True).select_option('slider')
    dialog = page.get_by_role('dialog', name='Ползун', exact=True)
    dialog.get_by_label('Ведущее вхождение', exact=True).select_option(leader)
    dialog.get_by_label('Ведомое вхождение', exact=True).select_option(follower)
    dialog.get_by_label('Ось ползуна', exact=True).select_option('Y')
    dialog.get_by_label('Ограничить осевой ход', exact=True).check()
    dialog.get_by_label('Минимум (мм)', exact=True).fill('-3')
    dialog.get_by_label('Максимум (мм)', exact=True).fill('5')
    dialog.get_by_role('button', name='ОК', exact=True).click()
    expect(dialog).not_to_be_visible()
    assert_world_pose(page, follower, [5, 0, 0], 120)
    before = save_document(page, tmp_path, 'mechanism-before.json')
    (mate,) = before['assemblyFixedMates']
    assert mate['sliderOffset'] == 0
    assert mate['axialLimits'] == [-3, 5]

    row = panel.locator(f'[data-assembly-occurrence="{follower}"]')
    drive = row.get_by_role('button', name='Перетащить компонент', exact=True)
    travel = panel.get_by_role('slider', name='Перемещение механизма', exact=True)
    value = panel.locator('[data-mechanism-value]')
    apply = panel.get_by_role('button', name='Применить перемещение', exact=True)
    cancel = panel.get_by_role('button', name='Отменить перемещение', exact=True)

    drive.click()
    expect(panel.get_by_text('Свободное скольжение', exact=True)).to_be_visible()
    expect(value).to_have_attribute('data-mechanism-value', '0')
    travel.press('End')
    expect(value).to_have_attribute('data-mechanism-value', '5')
    assert_world_pose(page, follower, [0, 0, 0], 120)
    travel.press('ArrowRight')
    expect(value).to_have_attribute('data-mechanism-value', '5')
    travel.press('Home')
    expect(value).to_have_attribute('data-mechanism-value', '-3')
    assert_world_pose(page, follower, [8, 0, 0], 120)
    travel.press('ArrowLeft')
    expect(value).to_have_attribute('data-mechanism-value', '-3')
    assert_world_pose(page, leader, [-5, 0, 0], 90)
    panel.get_by_role('button', name='Проверить механизм', exact=True).click()
    expect(panel.locator('[data-mechanism-check]')).to_have_attribute('data-mechanism-check', 'ok')
    cancel.click()
    expect(travel).to_have_count(0)
    assert_world_pose(page, follower, [5, 0, 0], 120)
    cancelled = save_document(page, tmp_path, 'mechanism-cancelled.json')
    assert cancelled['assemblyFixedMates'] == [mate]
    assert cancelled['assemblyInstances'] == before['assemblyInstances']

    drive.click()
    expect(value).to_have_attribute('data-mechanism-value', '0')
    # The front view fits the two box meshes. Probe the right half for the
    # carriage while the orthographic camera settles, as in face picking.
    for fraction in [.75, .67, .83, .59, .9, .75, .67, .83]:
        box = canvas.bounding_box()
        assert box
        x = box['x'] + box['width'] * fraction
        y = box['y'] + box['height'] * .5
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x + 20, y, steps=4)
        page.mouse.up()
        if value.get_attribute('data-mechanism-value') == '2':
            break
    expect(value).to_have_attribute('data-mechanism-value', '2')
    assert_world_pose(page, follower, [3, 0, 0], 120)
    page.keyboard.press('Escape')
    expect(travel).to_have_count(0)
    assert_world_pose(page, follower, [5, 0, 0], 120)

    drive.click()
    expect(value).to_have_attribute('data-mechanism-value', '0')
    travel.press('End')
    assert_world_pose(page, follower, [0, 0, 0], 120)
    apply.click()
    expect(travel).to_have_count(0)
    assert_world_pose(page, follower, [0, 0, 0], 120)
    committed = save_document(page, tmp_path, 'mechanism-applied.json')
    assert committed['assemblyFixedMates'] == [{**mate, 'sliderOffset': 5}]
    assert committed['exactModel'] == before['exactModel']

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    assert_world_pose(page, follower, [5, 0, 0], 120)
    page.keyboard.press('Control+y')
    assert_world_pose(page, follower, [0, 0, 0], 120)


def test_hinge_closure_holds_output_and_undo_restores_both_drives(page, tmp_path):
    prepare(page)
    page.get_by_title('Новый документ', exact=True).click()
    create_box(page)
    source = save_document(page, tmp_path, 'hinge-source.json')['exactModel']['bodies'][0]['id']
    rows(page).locator('input[type="checkbox"]').uncheck()
    page.get_by_role('button', name='Сборка', exact=True).click()
    names = ['Основание', 'Ротор', 'Выход']
    for name in names:
        add_occurrence(page, source, name, [0, 0, 0], [0, 0, 0])
    occurrences = save_document(page, tmp_path, 'rotors.json')['assemblyInstances']
    ids = {item['name']: item['id'] for item in occurrences}
    base, rotor, output = [ids[name] for name in names]
    panel = page.get_by_role('region', name='Вхождения деталей', exact=True)
    for leader, follower in [(base, rotor), (rotor, output)]:
        panel.get_by_role('button', name='Создать сопряжение', exact=True).click()
        page.get_by_label('Тип сопряжения', exact=True).select_option('hinge')
        dialog = page.get_by_role('dialog', name='Шарнир', exact=True)
        dialog.get_by_label('Ведущее вхождение', exact=True).select_option(leader)
        dialog.get_by_label('Ведомое вхождение', exact=True).select_option(follower)
        dialog.get_by_label('Угол шарнира (°)', exact=True).fill('0')
        dialog.get_by_role('button', name='ОК', exact=True).click()
        expect(dialog).not_to_be_visible()

    row = panel.locator(f'[data-assembly-occurrence="{rotor}"]')
    row.get_by_role('button', name='Перетащить компонент', exact=True).click()
    angle = panel.get_by_label('Значение перемещения', exact=True)
    angle.fill('181')
    expect(panel.get_by_role('button', name='Применить перемещение', exact=True)).to_be_disabled()
    angle.fill('')
    angle.press_sequentially('-45')
    assert_world_pose(page, rotor, [0, 0, 0], -45)
    angle.fill('90')
    assert_world_pose(page, output, [0, 0, 0], 90)
    panel.get_by_label('Замкнуть кинематическую цепь').check()
    assert_world_pose(page, rotor, [0, 0, 0], 90)
    assert_world_pose(page, output, [0, 0, 0], 0)
    panel.get_by_role('button', name='Проверить механизм', exact=True).click()
    expect(panel.locator('[data-mechanism-check="ok"]')).to_contain_text('Невязка замыкания')
    panel.get_by_role('button', name='Применить перемещение', exact=True).click()
    applied = save_document(page, tmp_path, 'closed.json')['assemblyFixedMates']
    assert [round(m['hingeAngle'], 6) for m in applied] == [90, -90]
    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    restored = save_document(page, tmp_path, 'restored.json')['assemblyFixedMates']
    assert [m['hingeAngle'] for m in restored] == [0, 0]
