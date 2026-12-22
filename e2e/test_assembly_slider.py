"""Signed slider travel in the moving frame of a separate subassembly."""
import pytest
from playwright.sync_api import expect

from test_assembly_groups import add_subassembly
from test_assembly_mates import assert_world_pose
from test_cross_parent_assembly_mates import add_group_occurrence, reposition_group
from test_drawing import save_document
from test_kernel import create_box, prepare
from test_regression import browser, page


def test_nested_slider(page, tmp_path):
    prepare(page)
    create_box(page)
    source = save_document(page, tmp_path, 'source.json')['exactModel']
    body = source['bodies'][0]['id']
    page.get_by_role('button', name='Сборка', exact=True).click()
    base = add_subassembly(page, 'Основание', [10, 20, 3])
    frame = add_subassembly(page, 'Рама', [10, 30, 3])
    leader = add_group_occurrence(page, body, base, 'Рельс', 1, 0)
    follower = add_group_occurrence(page, body, frame, 'Каретка', 1, 30)
    assert_world_pose(page, leader, [10, 21, 3], 90)
    assert_world_pose(page, follower, [10, 31, 3], 120)
    panel = page.get_by_role('region', name='Вхождения деталей', exact=True)
    panel.get_by_role('button', name='Создать сопряжение', exact=True).click()
    page.get_by_label('Тип сопряжения', exact=True).select_option('slider')
    dialog = page.get_by_role('dialog', name='Ползун', exact=True)
    dialog.get_by_label('Ведущее вхождение', exact=True).select_option(leader)
    dialog.get_by_label('Ведомое вхождение', exact=True).select_option(follower)
    axis = dialog.get_by_label('Ось ползуна', exact=True)
    offset = dialog.get_by_label('Осевое смещение (мм)', exact=True)
    confirm = dialog.get_by_role('button', name='ОК', exact=True)
    preview = dialog.locator('[data-slider-preview]')
    expect(axis).to_have_value('X')
    expect(offset).to_have_value('0')
    offset.fill('2,5')
    expect(preview).to_contain_text('X = 12,5 мм')
    axis.select_option('custom')
    for name in 'XYZ':
        dialog.get_by_label('Направление ' + name, exact=True).fill('0')
    expect(confirm).to_be_disabled()
    expect(preview).to_have_count(0)
    dialog.get_by_label('Направление Y', exact=True).fill('3')
    dialog.get_by_label('Направление Z', exact=True).fill('4')
    dialog.get_by_label('Ограничить осевой ход', exact=True).check()
    dialog.get_by_label('Минимум (мм)', exact=True).fill('-5')
    dialog.get_by_label('Максимум (мм)', exact=True).fill('2,5')
    offset.fill('-5,1')
    expect(confirm).to_be_disabled()
    expect(preview).to_have_count(0)
    offset.fill('-5')
    expect(preview).to_contain_text('Y = -3 мм')
    expect(preview).to_contain_text('Z = -4 мм')
    assert_world_pose(page, follower, [10, 31, 3], 120)
    confirm.click()
    assert_world_pose(page, follower, [13, 31, -1], 120)
    reposition_group(page, base, 30, 180)
    assert_world_pose(page, follower, [19, 23, -1], 210)
    saved = save_document(page, tmp_path, 'slider.json')
    assert saved['schemaVersion'] == 47 and saved['exactModel'] == source
    (mate,) = saved['assemblyFixedMates']
    assert mate['sliderAxis'] == [0, 3, 4]
    assert mate['sliderOffset'] == -5 and mate['axialLimits'] == [-5, 2.5]
    assert mate['translation'] == pytest.approx([10, 0, 0], abs=1e-8)
    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    count = tabs.count()
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(str(tmp_path / 'slider.json'))
    expect(tabs).to_have_count(count + 1, timeout=120000)
    assert_world_pose(page, follower, [19, 23, -1], 210)
    edit = panel.get_by_role('button', name='Изменить смещение ползуна', exact=True)
    editor = page.get_by_role('dialog', name='Смещение ползуна', exact=True)
    edit.click()
    expect(editor.get_by_label('Ось ползуна', exact=True)).to_have_value('custom')
    field = editor.get_by_label('Осевое смещение (мм)', exact=True)
    apply = editor.get_by_role('button', name='ОК', exact=True)
    field.fill('3')
    expect(apply).to_be_disabled()
    editor.get_by_label('Ограничить осевой ход', exact=True).uncheck()
    expect(apply).to_be_enabled()
    page.keyboard.press('Escape')
    assert_world_pose(page, follower, [19, 23, -1], 210)
    edit.click()
    expect(editor.get_by_label('Ограничить осевой ход', exact=True)).to_be_checked()
    field.fill('0')
    apply.click()
    assert_world_pose(page, follower, [19, 20, 3], 210)
    edit.click()
    editor.get_by_label('Ось ползуна', exact=True).select_option('X')
    field.fill('2,5')
    apply.click()
    assert_world_pose(page, follower, [16.5, 20, 3], 210)
    panel.get_by_role('button', name='Отсоединить сопряжение', exact=True).click()
    page.get_by_role('dialog', name='Отсоединить сопряжение', exact=True).get_by_role(
        'button', name='ОК', exact=True
    ).click()
    expect(edit).to_have_count(0)
    assert_world_pose(page, follower, [16.5, 20, 3], 210)
    page.evaluate('document.activeElement?.blur()')
    page.keyboard.press('Control+z')
    expect(edit).to_have_count(1)
    assert_world_pose(page, follower, [16.5, 20, 3], 210)
