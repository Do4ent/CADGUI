"""Measure placed copies and check a strict minimum without editing the assembly."""
from playwright.sync_api import expect

from test_assembly_instances import add_occurrence
from test_drawing import save_document
from test_kernel import create_box, prepare
from test_regression import browser, page


def test_clearance_pair_all_and_limit(page, tmp_path):
    prepare(page)
    create_box(page)
    source = save_document(page, tmp_path, 'clearance-source.json')['exactModel']['bodies'][0]['id']
    page.get_by_role('button', name='Сборка', exact=True).click()
    panel = page.get_by_role('region', name='Вхождения деталей', exact=True)
    launch = panel.get_by_role('button', name='Проверка зазоров', exact=True)
    for name, x in [('Плита', 0), ('Стойка', 5), ('Крышка', 8)]:
        add_occurrence(page, source, name, [x, 0, 0], [0, 0, 0])
        if not x:
            expect(launch).to_be_disabled()
    before = save_document(page, tmp_path, 'clearance-before.json')
    launch.click()
    dialog = page.get_by_role('dialog', name='Проверка зазоров', exact=True)
    check = dialog.get_by_role('button', name='Проверить', exact=True)
    mode = dialog.get_by_label('Режим проверки', exact=True)
    line = page.locator('[data-clearance-distance]')
    rows = dialog.locator('tbody tr')
    second = dialog.get_by_label('Второе вхождение', exact=True)
    second.select_option(label='Плита')
    expect(check).to_be_disabled()
    second.select_option(label='Крышка')
    check.click()
    expect(line).to_have_attribute('data-clearance-distance', '6', timeout=120000)
    expect(rows).to_have_count(1)

    mode.select_option('all')
    expect(line).to_have_count(0)
    check.click()
    expect(rows).to_have_count(3, timeout=120000)
    expect(dialog).to_contain_text('Наименьший зазор среди проверенных пар: 1 мм')
    expect(rows.locator('td:nth-child(3)')).to_have_text(['1 мм', '3 мм', '6 мм'])
    expect(line).to_have_attribute('data-clearance-distance', '1')
    dialog.get_by_role('button', name='Подсветить пару 2', exact=True).click()
    expect(line).to_have_attribute('data-clearance-distance', '3')

    mode.select_option('limit')
    threshold = dialog.get_by_label('Минимальный зазор', exact=True)
    threshold.fill('0')
    expect(check).to_be_disabled()
    threshold.fill('3,0')
    check.click()
    expect(rows).to_have_count(1, timeout=120000)
    expect(dialog).to_contain_text('Пар ниже минимума: 1')
    expect(rows).to_contain_text('Стойка')
    expect(rows).to_contain_text('Крышка')
    expect(line).to_have_attribute('data-clearance-violation', 'true')
    expect(line).to_have_attribute('data-clearance-distance', '1')
    threshold.fill('1')
    expect(line).to_have_count(0)
    check.click()
    expect(dialog).to_contain_text('Зазоров ниже минимума среди проверенных пар нет.', timeout=120000)
    dialog.get_by_role('button', name='Закрыть', exact=True).click()
    expect(dialog).not_to_be_visible()
    assert save_document(page, tmp_path, 'clearance-after.json') == before
