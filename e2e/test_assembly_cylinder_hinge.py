"""Use an analytic cylinder on a rotated leader as a driven hinge axis."""
import json

import pytest
from playwright.sync_api import expect

from test_assembly_instances import add_occurrence, instance_marker
from test_assembly_viewport_face_pick import click_face
from test_drawing import save_document
from test_kernel import create_cylinder, prepare, rows
from test_regression import browser, page


def rotated_cylinder_pair(page, tmp_path):
    prepare(page)
    page.get_by_title('Новый документ', exact=True).click()
    create_cylinder(page, height=4, origin=(1, 0, -2))
    source = save_document(page, tmp_path, 'shaft.json')['exactModel']['bodies'][0]
    rows(page).locator('input[type="checkbox"]').uncheck()
    page.get_by_role('button', name='Сборка', exact=True).click()
    page.locator('.multi-view-tools').get_by_role('button', name='4', exact=True).click()
    page.locator('.view-wrap').first.get_by_title('Развернуть / восстановить', exact=True).click()
    canvas = page.locator('.view-wrap .viewport canvas').first
    add_occurrence(page, source['id'], 'Вал', [-4, 0, 0], [90, 0, 0])
    add_occurrence(page, source['id'], 'Ведомый', [4, 0, 0], [90, 0, 0])
    before = save_document(page, tmp_path, 'before.json')
    leader, follower = (item['id'] for item in before['assemblyInstances'])
    for item in (leader, follower):
        expect(instance_marker(page, item)).to_be_attached(timeout=120000)
    page.get_by_role('button', name='Создать сопряжение', exact=True).click()
    return canvas, before, leader, follower


def test_cylinder_hinge_pick(page, tmp_path):
    canvas, before, leader, follower = rotated_cylinder_pair(page, tmp_path)
    page.get_by_label('Тип сопряжения', exact=True).select_option('hinge')
    dialog = page.get_by_role('dialog', name='Шарнир', exact=True)
    dialog.get_by_label('Ведущее вхождение', exact=True).select_option(leader)
    dialog.get_by_label('Ведомое вхождение', exact=True).select_option(follower)
    dialog.get_by_label('Угол шарнира (°)', exact=True).fill('90')
    dialog.get_by_label('Ось по цилиндрической грани', exact=True).check()
    confirm = dialog.get_by_role('button', name='ОК', exact=True)
    expect(confirm).to_be_disabled()
    faces = dialog.get_by_label('Цилиндрическая грань ведущего', exact=True)
    expect(faces.locator('option[value="0"]')).to_contain_text('Ø4 мм', timeout=120000)
    faces.select_option('0')
    highlight = page.locator('[data-assembly-face-highlight="leader"]').first
    expect(highlight).to_have_attribute('data-occurrence-id', leader)
    expect(dialog.locator('[data-hinge-preview]')).to_contain_text('Y = 7 мм')
    faces.select_option('')
    expect(highlight).to_have_count(0)
    pick = dialog.get_by_role('button', name='Выбрать цилиндрическую грань в 3D')
    pick.click()
    expect(dialog).not_to_be_visible()
    click_face(page, canvas, [.75, .7, .8, .65], page.get_by_text('Выбрана грань другого вхождения.'))
    click_face(page, canvas, [.25, .3, .2, .35], dialog)
    expect(faces).to_have_value('0')
    expect(highlight).to_have_attribute('data-face-index', '0')
    dialog.get_by_label('Ограничить угол поворота', exact=True).check()
    dialog.get_by_label('Минимум (°)', exact=True).fill('90')
    dialog.get_by_label('Максимум (°)', exact=True).fill('90')
    confirm.click()
    expect(dialog).not_to_be_visible()
    saved = save_document(page, tmp_path, 'shaft-hinge.json')
    (mate,) = saved['assemblyFixedMates']
    assert mate['angularLimits'] == [90, 90]
    assert mate['hingePivot'] == pytest.approx([1, 0, 0])
    assert mate['hingeAxis'] == pytest.approx([0, 0, 1])
    assert saved['exactModel'] == before['exactModel']
    marker = instance_marker(page, follower)
    assert json.loads(marker.get_attribute('data-assembly-world-position')) == pytest.approx([-3, 0, 7])
