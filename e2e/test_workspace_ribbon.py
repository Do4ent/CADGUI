"""Workspace command acceptance through Ribbon controls."""
import re

from playwright.sync_api import expect

from test_drawing import save_document, sheet
from test_regression import browser, page
from test_sketch import sketch_rows


def context_ribbon(page, environment):
    return page.get_by_label(f'Контекстные команды: {environment}', exact=True)


def ribbon_action(ribbon, action):
    return ribbon.locator(f'button[data-ribbon-action="{action}"]')


def test_sketch_launch_and_cancel_from_ribbon_and_context(page):
    page.keyboard.press('Alt+1')
    model = context_ribbon(page, 'Модель')
    page.get_by_title('Настроить Ribbon', exact=True).click()
    editor = page.get_by_role('dialog', name='Редактор Ribbon · Модель', exact=True)
    editor.get_by_role('button', name='Сбросить раскладку', exact=True).click()
    reset = page.get_by_role('dialog', name='Сбросить раскладку Ribbon', exact=True)
    reset.get_by_role('button', name='ОК', exact=True).click()
    editor.get_by_role('button', name='ОК', exact=True).click()

    sketch = ribbon_action(page.locator('.ribbon-v3'), 'sketch')
    expect(sketch).to_be_enabled()
    sketch.focus()
    page.keyboard.press('Enter')
    dialog = page.get_by_role('dialog', name='Редактор эскиза', exact=True)
    expect(dialog).to_be_visible()
    dialog.get_by_label('Название эскиза', exact=True).fill('Отменённый эскиз')
    page.keyboard.press('Escape')
    expect(dialog).to_be_hidden()
    expect(sketch_rows(page)).to_have_count(0)

    ribbon_action(model, 'sketch').click()
    expect(dialog).to_be_visible()
    dialog.get_by_role('button', name='Отмена', exact=True).click()
    expect(dialog).to_be_hidden()
    expect(sketch_rows(page)).to_have_count(0)
    expect(page.get_by_title('Отменить Ctrl+Z', exact=True)).to_be_disabled()


def test_model_ribbon_gives_reasons_for_disabled_commands(page):
    page.keyboard.press('Alt+1')
    model = context_ribbon(page, 'Модель')
    extrude = ribbon_action(model, 'extrude')
    expect(extrude).to_be_disabled()
    expect(extrude).to_have_attribute('title', re.compile('Выберите эскиз'))
    hole = ribbon_action(model, 'hole')
    expect(hole).to_be_disabled()
    expect(hole).to_have_attribute('title', re.compile('Отдельная команда отверстия недоступна'))


def test_assembly_context_ribbon_toggles_section(page):
    page.keyboard.press('Alt+2')
    section = page.locator('.section-selector select')
    toggle = ribbon_action(context_ribbon(page, 'Сборка'), 'section')
    expect(section).to_have_value('off')
    toggle.click()
    expect(section).to_have_value('XY')
    toggle.click()
    expect(section).to_have_value('off')


def test_context_ribbon_adds_a_drawing_sheet_with_history_and_reopen(page, tmp_path):
    page.keyboard.press('Alt+2')
    ribbon_action(context_ribbon(page, 'Сборка'), 'sheet').click()
    selector = page.get_by_label('Лист чертежа', exact=True)
    options = selector.locator('option')
    expect(options).to_have_text(['Лист 1', 'Лист 2'])
    second_id = options.nth(1).get_attribute('value')
    expect(selector).to_have_value(second_id)
    expect(sheet(page)).to_have_attribute('data-sheet-id', second_id)

    page.keyboard.press('Control+z')
    expect(options).to_have_text(['Лист 1'])
    expect(sheet(page)).to_have_attribute('data-sheet-id', options.first.get_attribute('value'))
    page.keyboard.press('Control+y')
    expect(options).to_have_text(['Лист 1', 'Лист 2'])
    expect(selector).to_have_value(second_id)
    expect(sheet(page)).to_have_attribute('data-sheet-id', second_id)

    filename = 'ribbon-sheet.json'
    saved = save_document(page, tmp_path, filename)['drawing']
    assert [entry['name'] for entry in saved['sheets']] == ['Лист 1', 'Лист 2']
    assert saved['activeSheetId'] == second_id

    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    expect(tabs).to_have_count(1)
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(str(tmp_path / filename))
    expect(tabs).to_have_count(2)
    expect(tabs.last).to_have_attribute('aria-selected', 'true')
    expect(options).to_have_text(['Лист 1', 'Лист 2'])
    expect(selector).to_have_value(second_id)
    expect(sheet(page)).to_have_attribute('data-sheet-id', second_id)


def test_surface_picker_and_weld_ribbon_use_real_dialogs(page, tmp_path):
    tabs = page.get_by_role('navigation', name='Рабочие среды')
    tabs.get_by_role('button', name='Поверхности', exact=True).click()
    surfaces = context_ribbon(page, 'Поверхности')
    ribbon_action(surfaces, 'surface').click()
    picker = page.get_by_role('dialog', name='Поверхность', exact=True)
    picker.get_by_role('button', name='Поверхность по сечениям', exact=True).click()
    loft = page.get_by_role('dialog', name='Поверхность по сечениям', exact=True)
    expect(loft).to_be_visible()
    page.keyboard.press('Escape')
    expect(loft).to_be_hidden()
    ribbon_action(surfaces, 'sweep').click()
    sweep = page.get_by_role('dialog', name='Поверхность по траектории', exact=True)
    expect(sweep).to_be_visible()
    page.keyboard.press('Escape')
    expect(sweep).to_be_hidden()
    tabs.get_by_role('button', name='Сварка', exact=True).click()
    ribbon_action(context_ribbon(page, 'Сварка'), 'weld').click()
    weld = page.get_by_role('dialog', name='Обозначение сварного шва', exact=True)
    weld.get_by_label('Значение обозначения', exact=True).fill('a6')
    weld.get_by_role('button', name='ОК', exact=True).click()
    expect(weld).to_be_hidden()
    expect(sheet(page).locator('[data-annotation-type="weld"]')).to_have_count(1)
    saved = save_document(page, tmp_path, 'ribbon-weld.json')
    assert saved['drawing']['sheets'][0]['entities'][0]['annotation']['type'] == 'weld'
    page.keyboard.press('Control+z')
    expect(sheet(page).locator('[data-annotation-type="weld"]')).to_have_count(0)
