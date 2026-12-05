"""Confirmation, keyboard and visual acceptance for shared CAD dialogs."""
from pathlib import Path

import pytest
from playwright.sync_api import expect

from test_regression import browser, page, items


def open_box(page):
    search = page.locator('.command-search input')
    search.fill('Добавить блок')
    search.press('Enter')
    dialog = page.get_by_role('dialog', name='Добавить блок', exact=True)
    expect(dialog).to_be_visible()
    return dialog


def test_open_and_escape_do_not_mutate_model(page):
    before = items(page)
    dialog = open_box(page)
    assert items(page) == before
    dialog.get_by_label('Ширина', exact=True).fill('25')
    page.keyboard.press('Escape')
    expect(dialog).not_to_be_visible()
    expect(page.locator('.command-search input')).to_be_focused()
    assert items(page) == before


def test_confirm_creates_one_part_and_supports_undo_redo(page):
    before = items(page)
    dialog = open_box(page)
    dialog.get_by_label('Ширина', exact=True).fill('2')
    dialog.get_by_label('Высота', exact=True).fill('3')
    dialog.get_by_label('Глубина', exact=True).fill('4')
    dialog.get_by_role('button', name='ОК', exact=True).click()
    expect(dialog).not_to_be_visible()
    page.wait_for_function('(n) => JSON.parse(localStorage.getItem("bendcore-items")).length === n', arg=len(before) + 1)
    added = items(page)[-1]
    assert added['kind'] == 'box'
    assert added['size'] == [2, 3, 4]
    page.locator('.command-search input').blur()
    page.keyboard.press('Control+z')
    page.wait_for_function('(n) => JSON.parse(localStorage.getItem("bendcore-items")).length === n', arg=len(before))
    page.keyboard.press('Control+y')
    page.wait_for_function('(n) => JSON.parse(localStorage.getItem("bendcore-items")).length === n', arg=len(before) + 1)
    assert items(page)[-1] == added


def test_invalid_dimension_cannot_confirm_and_shortcuts_stay_in_dialog(page):
    before = items(page)
    dialog = open_box(page)
    width = dialog.get_by_label('Ширина', exact=True)
    width.fill('-1')
    expect(dialog.get_by_role('button', name='ОК', exact=True)).to_be_disabled()
    width.press('Delete')
    width.press('Control+d')
    assert items(page) == before
    expect(dialog).to_be_visible()
    dialog.get_by_role('button', name='Отмена', exact=True).click()
    assert items(page) == before


def test_each_history_shortcut_moves_exactly_one_transaction(page):
    count = len(items(page))
    for expected in [count + 1, count + 2]:
        dialog = open_box(page)
        dialog.get_by_role('button', name='ОК', exact=True).click()
        page.wait_for_function('(n) => JSON.parse(localStorage.getItem("bendcore-items")).length === n', arg=expected)
    page.locator('.command-search input').blur()
    for shortcut, expected in [
        ('Control+z', count + 1),
        ('Control+z', count),
        ('Control+y', count + 1),
        ('Control+y', count + 2),
    ]:
        page.keyboard.press(shortcut)
        page.wait_for_function('(n) => JSON.parse(localStorage.getItem("bendcore-items")).length === n', arg=expected)


@pytest.mark.parametrize('theme', ['dark', 'light'])
def test_dialog_square_controls_and_keyboard_focus_in_both_themes(page, theme):
    # The page fixture clears the saved theme on every navigation. Switch via
    # the UI and assert the live theme so both parameterizations test real CSS.
    app = page.locator('.app')
    if not app.evaluate('(el, theme) => el.classList.contains(theme)', theme):
        page.get_by_title('Переключить тему', exact=True).click()
    expect(page.locator(f'.app.{theme}')).to_be_visible()
    page.locator('.multi-view-tools').get_by_role('button', name='1', exact=True).click()
    dialog = open_box(page)
    assert dialog.evaluate('(el) => getComputedStyle(el).borderRadius') == '0px'
    assert dialog.locator('input, button').evaluate_all('(elements) => elements.every(el => getComputedStyle(el).borderRadius === "0px")')
    assert dialog.locator('.bc-parameter label svg').count() == 3
    assert dialog.locator('.bc-parameter-unit').all_text_contents() == ['мм'] * 3
    assert dialog.evaluate('(el) => el.contains(document.activeElement)')
    for _ in range(10):
        page.keyboard.press('Tab')
        assert dialog.evaluate('(el) => el.contains(document.activeElement)')

    snapshots = Path('test-results/dialog-snapshots')
    dialog.screenshot(path=snapshots / f'box-{theme}.png', animations='disabled', caret='hide')
    width = dialog.get_by_label('Ширина', exact=True)
    width.fill('-1')
    expect(width).to_have_attribute('aria-invalid', 'true')
    expect(dialog.get_by_role('alert')).to_be_visible()
    colors = dialog.evaluate(r'''el => {
        const linear = channel => {
            const s = channel / 255;
            return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        };
        const luminance = color => {
            const [r, g, b] = color.match(/[\d.]+/g).map(Number).map(linear);
            return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const background = luminance(getComputedStyle(el).backgroundColor);
        const contrast = color => {
            const foreground = luminance(color);
            return (Math.max(background, foreground) + 0.05)
                / (Math.min(background, foreground) + 0.05);
        };
        return {
            background,
            text: contrast(getComputedStyle(el).color),
            error: contrast(getComputedStyle(el.querySelector('.bc-parameter-error')).color),
        };
    }''')
    assert colors['background'] < 0.2 if theme == 'dark' else colors['background'] > 0.7
    assert colors['text'] >= 4.5, colors
    assert colors['error'] >= 4.5, colors
    expect(dialog.get_by_role('button', name='ОК', exact=True)).to_be_disabled()
    dialog.screenshot(path=snapshots / f'box-{theme}-invalid.png', animations='disabled', caret='hide')

    page.keyboard.press('Escape')
    expect(dialog).not_to_be_visible()
    expect(page.locator('.command-search input')).to_be_focused()
