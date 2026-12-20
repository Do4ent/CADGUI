"""Check large history navigation and clipped assembly picking in Chromium."""
from pathlib import Path
import subprocess

from playwright.sync_api import expect
from test_regression import browser


def bundle_fixture(tmp_path, name):
    root = Path(__file__).resolve().parents[1]
    bundle = tmp_path / (name + '.js')
    subprocess.run([str(root / 'node_modules/.bin/esbuild'), f'tests/scale/{name}.tsx',
                    '--bundle', '--minify', '--jsx=automatic', '--outfile=' + str(bundle)],
                   cwd=root, check=True)
    return bundle


def mount(browser, tmp_path):
    bundle = bundle_fixture(tmp_path, 'history')
    page = browser.new_page(viewport={'width': 380, 'height': 850})
    page.set_content('<main id="root"></main>')
    page.add_style_tag(path=bundle.with_suffix('.css'))
    page.add_script_tag(path=bundle)
    page.wait_for_selector('[role=treeitem]')
    print(page.evaluate("""() => ({
        mountMs: performance.measure('mounted', 'mount').duration,
        rows: document.querySelectorAll('[role=treeitem]').length,
        elements: document.querySelectorAll('*').length
    })"""))
    return page


def test_large_history_keyboard(browser, tmp_path):
    page = mount(browser, tmp_path)
    try:
        tree = page.get_by_role('tree')
        rows = tree.get_by_role('treeitem')
        assert 0 < rows.count() < 100
        tree.focus()

        def active(index):
            row = tree.locator(f'[data-history-index="{index}"]')
            expect(row).to_be_in_viewport()
            expect(row).to_have_attribute('aria-posinset', str(index + 1))
            expect(row).to_have_attribute('aria-setsize', '10000')
            expect(tree).to_have_attribute('aria-activedescendant', row.get_attribute('id'))
            expect(tree).to_be_focused()
            return row

        active(0)
        tree.press('End')
        last = active(9999)
        tree.press('Enter')
        expect(last).to_have_attribute('aria-selected', 'true')
        page.locator('.feature-history-relations button').click()
        expect(active(0)).to_have_attribute('aria-selected', 'true')
        tree.press('End')
        active(9999)
        tree.press('ArrowUp')
        active(9998)
        tree.press('Home')
        active(0)
        tree.press('ArrowDown')
        active(1)
        tree.press('z')
        found = active(7123)
        tree.press('Space')
        expect(found).to_have_attribute('aria-selected', 'true')
        tree.evaluate('el => { el.scrollTop = 0 }')
        expect(tree.locator('[data-history-index="0"]')).to_be_in_viewport()
        expect(found).to_be_attached()
        tree.press('ArrowDown')
        active(7124)
        assert rows.count() < 100
    finally:
        page.close()


def test_clipped_assembly_picks(browser, tmp_path):
    page = browser.new_page()
    try:
        page.add_script_tag(path=bundle_fixture(tmp_path, 'picking'))
        result = page.evaluate('window.measurement')
        assert result['native']['picks'] == result['accelerated']['picks']
        assert len({hit[0] for hit in result['native']['picks']}) == 64
        assert result['firstHitOnly'] and result['remaining'] == 0
        assert 0 < result['bytes'] < result['triangles'] * 64
        print(result['native']['ms'], result['accelerated']['ms'],
              result['buildMs'], result['bytes'])
    finally:
        page.close()
