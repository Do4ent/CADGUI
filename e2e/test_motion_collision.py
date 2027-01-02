"""Collision checks while driving an exact assembly slider."""

import re

from playwright.sync_api import expect

from test_assembly_instances import add_occurrence, instance_marker
from test_assembly_mates import assert_world_pose
from test_drawing import save_document
from test_kernel import create_box, prepare, rows
from test_regression import browser, page


def adaptive_hit_bounds(hit):
    expect(hit).to_be_visible(timeout=120000)
    last_clear = float(hit.get_attribute('data-motion-safe'))
    first_hit = float(hit.get_attribute('data-motion-hit'))
    contact = 2.25
    resolution = 10 / 4096
    assert contact - resolution <= last_clear <= contact < first_hit <= contact + resolution
    assert first_hit - last_clear <= resolution
    expect(hit).to_contain_text('2,248535 → 2,250977 мм')
    return last_clear, first_hit


def test_slider_warns_at_target_stops_at_last_clear_and_inspects_path(page, tmp_path):
    prepare(page)
    page.get_by_title('Новый документ', exact=True).click()
    create_box(page, size=(2, 3, 4))
    source = save_document(page, tmp_path, 'motion-source.json')['exactModel']['bodies'][0]['id']
    rows(page).locator('input[type="checkbox"]').uncheck()
    page.get_by_role('button', name='Сборка', exact=True).click()

    for name, x in [('Рельс', -6), ('Каретка', 0), ('Препятствие', 4.25)]:
        add_occurrence(page, source, name, [x, 0, 0], [0, 0, 0])
    occurrences = save_document(page, tmp_path, 'motion-occurrences.json')['assemblyInstances']
    ids = {item['name']: item['id'] for item in occurrences}
    rail, carriage, obstacle = (ids[name] for name in ['Рельс', 'Каретка', 'Препятствие'])

    panel = page.get_by_role('region', name='Вхождения деталей', exact=True)
    panel.get_by_role('button', name='Создать сопряжение', exact=True).click()
    page.get_by_label('Тип сопряжения', exact=True).select_option('slider')
    dialog = page.get_by_role('dialog', name='Ползун', exact=True)
    dialog.get_by_label('Ведущее вхождение', exact=True).select_option(rail)
    dialog.get_by_label('Ведомое вхождение', exact=True).select_option(carriage)
    dialog.get_by_label('Ось ползуна', exact=True).select_option('X')
    dialog.get_by_label('Ограничить осевой ход', exact=True).check()
    dialog.get_by_label('Минимум (мм)', exact=True).fill('0')
    dialog.get_by_label('Максимум (мм)', exact=True).fill('10')
    dialog.get_by_role('button', name='ОК', exact=True).click()
    expect(dialog).not_to_be_visible()
    assert_world_pose(page, carriage, [0, 0, 0], 0)
    before = save_document(page, tmp_path, 'motion-before.json')
    (mate,) = before['assemblyFixedMates']
    assert mate['sliderOffset'] == 0

    row = panel.locator(f'[data-assembly-occurrence="{carriage}"]')
    drive = row.get_by_role('button', name='Перетащить компонент', exact=True)
    mode = panel.get_by_role('combobox', name='Контроль столкновений', exact=True)
    target = panel.get_by_label('Значение перемещения', exact=True)
    intervals = panel.get_by_role('spinbutton', name='Число интервалов', exact=True)
    adaptive = panel.get_by_role('checkbox', name='Адаптивное уточнение', exact=True)
    apply = panel.get_by_role('button', name='Применить перемещение', exact=True)
    cancel = panel.get_by_role('button', name='Отменить перемещение', exact=True)
    hit = panel.locator('[data-motion-status="hit"]')
    highlight = re.compile('^(first|second)$')

    drive.click()
    expect(mode).to_have_value('off')
    mode.select_option('warn')
    target.fill('4')
    expect(hit).to_have_attribute('data-motion-hit', '4', timeout=120000)
    assert_world_pose(page, carriage, [4, 0, 0], 0)
    for occurrence in (carriage, obstacle):
        expect(instance_marker(page, occurrence)).to_have_attribute('data-interference-role', highlight)
    expect(apply).to_be_enabled()

    # The target at X=10 is clear although the carriage crosses the obstacle en route.
    target.fill('10')
    expect(panel.locator('[data-motion-status="clear"]')).to_be_visible(timeout=120000)
    assert_world_pose(page, carriage, [10, 0, 0], 0)
    expect(page.locator('[data-interference-role]')).to_have_count(0)

    mode.select_option('stop')
    expect(intervals).to_have_value('20')
    expect(adaptive).not_to_be_checked()
    intervals.fill('10')
    expect(hit).to_have_attribute('data-motion-hit', '3', timeout=120000)
    expect(hit).to_have_attribute('data-motion-safe', '2')
    assert_world_pose(page, carriage, [2, 0, 0], 0)
    apply.click()
    expect(mode).to_have_count(0)
    assert_world_pose(page, carriage, [2, 0, 0], 0)
    committed = save_document(page, tmp_path, 'motion-stopped.json')
    assert committed['assemblyFixedMates'] == [{**mate, 'sliderOffset': 2}]
    assert committed['exactModel'] == before['exactModel']

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    assert_world_pose(page, carriage, [0, 0, 0], 0)

    drive.click()
    mode.select_option('path')
    panel.get_by_label('Начало диапазона', exact=True).fill('0')
    panel.get_by_label('Конец диапазона', exact=True).fill('10')
    intervals.fill('10')
    expect(apply).to_be_disabled()
    analyze = panel.get_by_role('button', name='Проверить траекторию', exact=True)
    analyze.click()
    expect(hit).to_have_attribute('data-motion-hit', '3', timeout=120000)
    assert_world_pose(page, carriage, [3, 0, 0], 0)
    for occurrence in (carriage, obstacle):
        expect(instance_marker(page, occurrence)).to_have_attribute('data-interference-role', highlight)
    expect(apply).to_be_disabled()
    during_path = save_document(page, tmp_path, 'motion-during-path.json')
    for key in ('assemblyInstances', 'assemblyFixedMates', 'exactModel'):
        assert during_path[key] == before[key]

    # One coarse interval samples only the clear poses at X=0 and X=10.
    intervals.fill('1')
    analyze.click()
    clear = panel.locator('[data-motion-status="clear"]')
    expect(clear).to_be_visible(timeout=120000)
    adaptive.check()
    expect(clear).to_have_count(0)
    analyze.click()
    _, first_hit = adaptive_hit_bounds(hit)
    assert_world_pose(page, carriage, [first_hit, 0, 0], 0)
    expect(apply).to_be_disabled()

    cancel.click()
    expect(mode).to_have_count(0)
    expect(page.locator('[data-interference-role]')).to_have_count(0)
    assert_world_pose(page, carriage, [0, 0, 0], 0)

    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+y')
    assert_world_pose(page, carriage, [2, 0, 0], 0)

    page.keyboard.press('Control+z')
    assert_world_pose(page, carriage, [0, 0, 0], 0)
    drive.click()
    mode.select_option('stop')
    intervals.fill('1')
    adaptive.check()
    target.fill('10')
    last_clear, _ = adaptive_hit_bounds(hit)
    assert_world_pose(page, carriage, [last_clear, 0, 0], 0)
    apply.click()
    expect(mode).to_have_count(0)
    assert_world_pose(page, carriage, [last_clear, 0, 0], 0)
    refined = save_document(page, tmp_path, 'motion-adaptive-stopped.json')
    assert refined['assemblyFixedMates'] == [{**mate, 'sliderOffset': last_clear}]
