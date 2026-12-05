"""A confirmed pipe keeps its bore in undo, redo, and native JSON."""
from playwright.sync_api import expect

from test_drawing import save_document
from test_regression import browser, page, items


def test_pipe_bore_survives_native_reopen(page, tmp_path):
    before = len(items(page))
    search = page.get_by_label('Поиск команд', exact=True)
    search.fill('Добавить трубу')
    search.press('Enter')
    dialog = page.get_by_role('dialog', name='Добавить трубу', exact=True)
    dialog.get_by_label('Внешний радиус', exact=True).fill('3')
    inner = dialog.get_by_label('Внутренний радиус', exact=True)
    inner.fill('3')
    confirm = dialog.get_by_role('button', name='ОК', exact=True)
    expect(confirm).to_be_disabled()
    inner.fill('2')
    assert len(items(page)) == before
    confirm.click()
    expect(dialog).not_to_be_visible()
    page.wait_for_function('(count) => JSON.parse(localStorage.getItem("bendcore-items")).length === count', arg=before + 1)
    pipe = items(page)[-1]
    assert pipe['kind'] == 'pipe'
    assert pipe['size'] == [6, 1, 6]
    assert pipe['innerRadius'] == 2

    search.blur()
    page.keyboard.press('Control+z')
    page.wait_for_function('(count) => JSON.parse(localStorage.getItem("bendcore-items")).length === count', arg=before)
    page.keyboard.press('Control+y')
    page.wait_for_function('(count) => JSON.parse(localStorage.getItem("bendcore-items")).length === count', arg=before + 1)
    assert items(page)[-1] == pipe

    saved = save_document(page, tmp_path, 'pipe-with-bore.json')
    assert saved['items'][-1] == pipe
    tabs = page.get_by_role('tablist', name='Документы').get_by_role('tab')
    count = tabs.count()
    page.get_by_label('Импорт документа JSON', exact=True).set_input_files(str(tmp_path / 'pipe-with-bore.json'))
    expect(tabs).to_have_count(count + 1)
    assert save_document(page, tmp_path, 'pipe-reopened.json')['items'][-1] == pipe

    page.reload(wait_until='domcontentloaded')
    expect(tabs).to_have_count(count + 1)
    assert save_document(page, tmp_path, 'pipe-recovered.json')['items'][-1] == pipe
