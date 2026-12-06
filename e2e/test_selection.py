"""Set-based tree selection and single-transaction mutation regressions."""
from playwright.sync_api import expect
from test_regression import browser, page, items


def row(page, identifier):
    return page.locator(f'[role="treeitem"][data-tree-id="{identifier}"]')


def selected(page):
    return page.locator('[role="treeitem"][aria-selected="true"]').evaluate_all('(nodes) => nodes.map(n => n.dataset.treeId)')


def command(page, name):
    search = page.locator('.command-search input')
    search.fill(name)
    search.press('Enter')
    search.blur()


def select_pair(page):
    row(page, 'body').click()
    row(page, 'cover').click(modifiers=['Control'])
    assert set(selected(page)) == {'body', 'cover'}


def test_ctrl_toggle_and_shift_range_follow_visible_tree_order(page):
    select_pair(page)
    row(page, 'body').click(modifiers=['Control'])
    assert selected(page) == ['cover']
    order = page.locator('[role="treeitem"]').evaluate_all('(nodes) => nodes.map(n => n.dataset.treeId)')
    row(page, order[1]).click()
    row(page, order[4]).click(modifiers=['Shift'])
    assert set(selected(page)) == set(order[1:5])


def test_hide_set_and_isolate_each_undo_as_one_transaction(page):
    before = items(page)
    select_pair(page)
    command(page, 'Скрыть')
    page.wait_for_function('() => JSON.parse(localStorage.getItem("bendcore-items")).filter(x => !x.visible).length === 2')
    assert {x['id'] for x in items(page) if not x['visible']} == {'body', 'cover'}
    page.keyboard.press('Control+z')
    page.wait_for_function('() => JSON.parse(localStorage.getItem("bendcore-items")).every(x => x.visible)')
    assert items(page) == before
    select_pair(page)
    command(page, 'Изолировать')
    page.wait_for_function('() => JSON.parse(localStorage.getItem("bendcore-items")).filter(x => x.visible).length === 2')
    assert {x['id'] for x in items(page) if x['visible']} == {'body', 'cover'}
    page.keyboard.press('Control+z')
    page.wait_for_function('() => JSON.parse(localStorage.getItem("bendcore-items")).every(x => x.visible)')
    assert items(page) == before


def test_duplicate_and_delete_apply_to_entire_selection(page):
    page.locator('.multi-view-tools').get_by_role('button', name='1', exact=True).click()
    before = items(page)
    select_pair(page)
    command(page, 'Дублировать')
    duplicate = page.get_by_role('dialog', name='Дублирование компонентов')
    expect(duplicate.get_by_role('listitem')).to_have_text(['Корпус редуктора', 'Верхняя крышка'])
    assert items(page) == before
    duplicate.get_by_role('button', name='Отмена', exact=True).click()
    assert items(page) == before
    assert set(selected(page)) == {'body', 'cover'}

    command(page, 'Дублировать')
    duplicate.get_by_role('button', name='Дублировать', exact=True).click()
    page.wait_for_function('(n) => JSON.parse(localStorage.getItem("bendcore-items")).length === n', arg=len(before) + 2)
    copies = set(selected(page))
    assert len(copies) == 2
    assert copies.isdisjoint({x['id'] for x in before})
    row(page, next(iter(copies))).focus()
    page.keyboard.press('Delete')
    delete = page.get_by_role('dialog', name='Удаление компонентов')
    expect(delete.get_by_role('listitem')).to_have_text(['Корпус редуктора (копия)', 'Верхняя крышка (копия)'])
    after_duplicate = items(page)
    page.keyboard.press('Escape')
    expect(delete).to_have_count(0)
    assert items(page) == after_duplicate
    assert set(selected(page)) == copies

    command(page, 'Удалить')
    delete.get_by_role('button', name='Удалить', exact=True).click()
    page.wait_for_function('(n) => JSON.parse(localStorage.getItem("bendcore-items")).length === n', arg=len(before))
    assert items(page) == before
    row(page, 'body').focus()
    page.keyboard.press('Control+z')
    page.wait_for_function('(n) => JSON.parse(localStorage.getItem("bendcore-items")).length === n', arg=len(before) + 2)
    assert items(page) == after_duplicate
    page.keyboard.press('Control+z')
    page.wait_for_function('(n) => JSON.parse(localStorage.getItem("bendcore-items")).length === n', arg=len(before))
    assert items(page) == before


def test_viewport_box_updates_tree_and_hide_is_one_history_step(page):
    viewport = page.locator('.cad-view-section').first
    tool = viewport.get_by_role('button', name='Рамочное выделение')
    surface = viewport.get_by_role('group', name='Область рамочного выделения')
    tool.click()
    expect(tool).to_have_attribute('aria-pressed', 'true')
    page.keyboard.press('Escape')
    expect(surface).to_have_count(0)
    expect(tool).to_be_focused()

    def drag_across_view(modifier=None):
        tool.click()
        bounds = surface.bounding_box()
        assert bounds is not None
        page.mouse.move(bounds['x'] + bounds['width'] - 3, bounds['y'] + 3)
        if modifier:
            page.keyboard.down(modifier)
        page.mouse.down()
        if modifier:
            page.keyboard.up(modifier)
        page.mouse.move(bounds['x'] + 3, bounds['y'] + bounds['height'] - 3, steps=6)
        expect(surface.locator('.viewport-box-selection-rect')).to_have_class(
            'viewport-box-selection-rect crossing'
        )
        page.mouse.up()
        expect(surface).to_have_count(0)

    drag_across_view()
    before = items(page)
    all_ids = {part['id'] for part in before}
    assert set(selected(page)) == all_ids
    drag_across_view('Control')
    assert selected(page) == []
    row(page, 'body').click()
    drag_across_view('Shift')
    assert set(selected(page)) == all_ids
    command(page, 'Скрыть')
    page.wait_for_function('() => JSON.parse(localStorage.getItem("bendcore-items")).every(x => !x.visible)')
    drag_across_view()
    assert selected(page) == []
    page.keyboard.press('Control+z')
    page.wait_for_function('() => JSON.parse(localStorage.getItem("bendcore-items")).every(x => x.visible)')
    assert items(page) == before
