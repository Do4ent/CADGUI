"""Browser acceptance for large workspace migration and atomic IndexedDB recovery."""
import json
import subprocess
from pathlib import Path

import pytest
from playwright.sync_api import expect
from test_kernel import inspect_first, prepare, rows
from test_regression import browser, page
from test_workspace_recovery import add_box, reload_workspace, replace_slots, slots

THRESHOLD = 1_048_576
SOLIDS_PER_COMPOUND = 75
COMPOUNDS = 4
READ_SNAPSHOT = """async (key) => {
    const name = 'bendcore-recovery';
    if (!(await indexedDB.databases()).some(db => db.name === name)) return null;
    const db = await new Promise((resolve, reject) => {
        const open = indexedDB.open(name);
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
    });
    try {
        if (!db.objectStoreNames.contains('snapshots')) return null;
        return await new Promise((resolve, reject) => {
            const read = db.transaction('snapshots').objectStore('snapshots').get(key || 'workspace');
            read.onsuccess = () => resolve(read.result ?? null);
            read.onerror = () => reject(read.error);
        });
    } finally {
        db.close();
    }
}"""


@pytest.fixture(scope='module')
def compound_breps():
    """Generate independent solids in the same OCCT version shipped by the browser."""
    script = """
        import { OcctKernel } from 'occt-wasm';
        const kernel = await OcctKernel.init();
        const breps = [2, 3].map(width => Array.from({length: Number(process.argv[2])}, (_, group) => {
            const mark = kernel.checkpoint();
            try {
                const solids = Array.from({length: Number(process.argv[1])}, (_, index) => {
                    const box = kernel.makeBox(width + group / 10 + index / 1000, 3, 4);
                    return kernel.translate(box, group * 150 + 5 * (index % 20), 8 * Math.floor(index / 20), 0);
                });
                return kernel.toBREP(kernel.makeCompound(solids));
            } finally {
                kernel.releaseSince(mark);
            }
        }));
        console.log(JSON.stringify(breps));
    """
    result = subprocess.run(
        ['node', '--input-type=module', '-e', script, str(SOLIDS_PER_COMPOUND), str(COMPOUNDS)],
        cwd=Path(__file__).resolve().parents[1], check=True, capture_output=True, text=True, timeout=60,
    )
    breps = json.loads(result.stdout)
    assert sum(len(b) for tab in breps for b in tab) > THRESHOLD
    return breps


def document_tabs(page):
    return page.get_by_role('tablist', name='Документы').get_by_role('tab')


def await_snapshot(page, active_item_count=None):
    page.wait_for_function(
        f"""async count => {{
            const record = await ({READ_SNAPSHOT})();
            if (!record?.primary || record.primary.length <= {THRESHOLD}) return false;
            const snapshot = JSON.parse(record.primary);
            const active = snapshot.tabs.find(tab => tab.document.id === snapshot.activeId);
            return count === null || active.document.items.length === count;
        }}""",
        arg=active_item_count, timeout=30000,
    )
    return page.evaluate(READ_SNAPSHOT)


@pytest.fixture
def migrated_workspace(page, compound_breps):
    page.wait_for_function("localStorage.getItem('bendcore-documents-v1') !== null")
    small = slots(page)[0]
    assert len(small) < THRESHOLD
    legacy = json.loads(small)
    template = legacy['tabs'][0]['document']
    legacy['tabs'] = []
    for index, compounds in enumerate(compound_breps, start=1):
        document = {
            **template,
            'id': f'workspace-recovery-{index}',
            'name': f'Large BREP {index}',
            'items': [],
            'exactModel': {
                **template['exactModel'],
                'bodies': [{
                    'id': f'compound-{index}-{group}', 'name': f'Compound {index}.{group}',
                    'brep': brep, 'color': '#4477aa', 'visible': False,
                } for group, brep in enumerate(compounds)],
            },
        }
        legacy['tabs'].append({'document': document, 'saved': None})
    legacy['activeId'] = legacy['tabs'][1]['document']['id']
    primary = json.dumps(legacy, ensure_ascii=False, separators=(',', ':'))
    assert len(primary) > THRESHOLD
    replace_slots(page, primary, small)
    reload_workspace(page)
    tabs = document_tabs(page)
    expect(tabs).to_have_count(2)
    expect(tabs.nth(1)).to_have_attribute('aria-selected', 'true')
    record = await_snapshot(page, 0)
    assert slots(page) == [primary, small]
    return record, [primary, small]


def test_migrated_large_brep_tabs_reload_and_corrupt_primary_uses_indexed_backup(page, migrated_workspace, compound_breps):
    _, legacy_slots = migrated_workspace
    reload_workspace(page)
    prepare(page)
    tabs = document_tabs(page)
    expect(tabs).to_have_count(2)
    expect(tabs.nth(1)).to_have_attribute('aria-selected', 'true')

    for index in (1, 0):
        tabs.nth(index).click()
        expect(rows(page)).to_have_count(COMPOUNDS)
        expect(rows(page).first).to_contain_text(f'Compound {index + 1}.0')
        expected_volume = 12 * sum(2 + index + solid / 1000 for solid in range(SOLIDS_PER_COMPOUND))
        assert inspect_first(page)['volume'] == pytest.approx(expected_volume, rel=1e-8)
        expect(page.locator('[data-exact-solids]')).to_have_attribute('data-exact-solids', str(SOLIDS_PER_COMPOUND))

    # Both indexed generations must differ from the original legacy snapshot.
    add_box(page)
    previous = await_snapshot(page, 1)
    add_box(page)
    committed = await_snapshot(page, 2)
    assert committed['backup'] == previous['primary']
    assert committed['revision'] > previous['revision']
    persisted = json.loads(committed['primary'])
    assert [[body['brep'] for body in tab['document']['exactModel']['bodies']] for tab in persisted['tabs']] == compound_breps
    assert slots(page) == legacy_slots

    damaged = {**committed, 'primary': '{broken-indexed-primary'}
    page.evaluate("""record => new Promise((resolve, reject) => {
        const open = indexedDB.open('bendcore-recovery');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
            const db = open.result;
            const tx = db.transaction('snapshots', 'readwrite');
            tx.oncomplete = () => { db.close(); resolve(); };
            tx.onabort = () => { db.close(); reject(tx.error); };
            tx.objectStore('snapshots').put(record, 'workspace');
        };
    })""", damaged)
    reload_workspace(page)
    expect(page.get_by_role('alert').filter(has_text='Вкладки восстановлены из резервной записи')).to_be_visible()
    expect(tabs.nth(0)).to_have_attribute('aria-selected', 'true')
    expect(page.get_by_role('treeitem')).to_have_count(COMPOUNDS + 1)
    add_box(page)
    expect(page.get_by_role('treeitem')).to_have_count(COMPOUNDS + 2)
    assert page.evaluate(READ_SNAPSHOT) == damaged
    assert slots(page) == legacy_slots
    page.get_by_role('button', name='Возобновить автосохранение', exact=True).click()
    expect(page.get_by_role('alert').filter(has_text='Вкладки восстановлены')).to_have_count(0)
    resumed = await_snapshot(page, 2)
    assert resumed['primary'] == resumed['backup']
    assert page.evaluate(READ_SNAPSHOT, f"archive:{damaged['revision']}") == damaged
    assert slots(page) == legacy_slots


@pytest.mark.parametrize('fault', ['abort', 'quota'])
def test_failed_indexed_write_preserves_committed_generations(page, migrated_workspace, fault):
    _, legacy_slots = migrated_workspace
    add_box(page)
    committed = await_snapshot(page, 1)
    assert committed['backup'] is not None
    page.evaluate("""fault => {
        const put = IDBObjectStore.prototype.put;
        window.recoveryFaults = 0;
        IDBObjectStore.prototype.put = function (...args) {
            if (this.name !== 'snapshots' || this.transaction.db.name !== 'bendcore-recovery' ||
                    args[1] !== 'workspace') return put.apply(this, args);
            if (fault === 'quota') {
                window.recoveryFaults++;
                throw new DOMException('Injected IndexedDB quota failure', 'QuotaExceededError');
            }
            const request = put.apply(this, args);
            request.addEventListener('success', () => {
                window.recoveryFaults++;
                this.transaction.abort();
            }, {once: true});
            return request;
        };
    }""", fault)
    add_box(page)
    expect(page.get_by_role('treeitem')).to_have_count(COMPOUNDS + 2)
    expect(page.get_by_role('alert').filter(has_text='Автоматическое сохранение недоступно')).to_be_visible()
    assert page.evaluate('window.recoveryFaults') >= 1
    assert page.evaluate(READ_SNAPSHOT) == committed
    assert slots(page) == legacy_slots
    reload_workspace(page)
    expect(document_tabs(page).nth(1)).to_have_attribute('aria-selected', 'true')
    expect(page.get_by_role('treeitem')).to_have_count(COMPOUNDS + 1)
    assert page.evaluate(READ_SNAPSHOT) == committed


def test_interrupted_initial_migration_requires_explicit_resume(page):
    page.wait_for_function("localStorage.getItem('bendcore-documents-v1') !== null")
    original = slots(page)
    page.evaluate("localStorage.setItem('bendcore-documents-v1-indexed', 'pending:interrupted')")
    reload_workspace(page)
    warning = page.get_by_role('alert').filter(has_text='Перенос вкладок в IndexedDB не завершён')
    expect(warning).to_be_visible()
    add_box(page)
    assert slots(page) == original
    assert page.evaluate(READ_SNAPSHOT) is None
    warning.get_by_role('button', name='Возобновить автосохранение').click()
    expect(warning).not_to_be_visible()
    committed = page.evaluate(READ_SNAPSHOT)
    assert committed['primary'] == committed['backup']
    assert len(json.loads(committed['primary'])['tabs'][0]['document']['items']) == 9
    reload_workspace(page)
    expect(page.get_by_role('treeitem')).to_have_count(9)
    assert slots(page) == original
