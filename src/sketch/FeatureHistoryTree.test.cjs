const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript'),React=require('react'),{renderToStaticMarkup}=require('react-dom/server');
function loader(manual=false){const cache=new Map(),refs=[],document={activeElement:null,body:{}};function load(file){file=path.resolve(__dirname,file);if(cache.has(file))return cache.get(file);const module={exports:{}};cache.set(file,module.exports);const req=id=>{if(id.endsWith('.css'))return {};if(id==='react'&&manual)return {...React,useId:()=>':history-test:',useEffect:()=>{},useMemo:factory=>factory(),useRef:value=>{const ref={current:value};refs.push(ref);return ref;},useState:value=>[typeof value==='function'?value():value,()=>{}]};if(!id.startsWith('.'))return require(id);const base=path.resolve(path.dirname(file),id);return load(['.ts','.tsx','.js'].map(ext=>base+ext).find(fs.existsSync));};vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,{require:req,module,exports:module.exports,console,document});cache.set(file,module.exports);return module.exports;}return {load,refs,document};}
const {FeatureHistoryTree}=loader().load('./FeatureHistoryTree.tsx');
const node=(kind,sourceId,label,upstream=[],downstream=[],patch={})=>({id:kind+':'+sourceId,sourceId,kind,label,upstream,downstream,status:'ready',...patch});
const nodes=[node('sketch','s','Профиль <script>',[],['extrusion:e']),node('extrusion','e','Выдавливание',['sketch:s'],['body-boolean:b'],{bodyId:'solid'}),node('revolution','r','Вращение'),node('cut','c','Вырезание'),node('fusion','f','Объединение'),node('body-boolean','b','Вычитание',['extrusion:e'],[],{bodyId:'out'}),node('body','static','Независимое тело')],history={nodes,diagnostics:[]};
const snapshot=JSON.stringify(history),props={history,selectedId:'body-boolean:b',onSelect:()=>{throw Error('SSR must not select')}};
const html=renderToStaticMarkup(React.createElement(FeatureHistoryTree,props));
for(const text of ['role="tree"','aria-label="История построения"','Порядок списка не означает хронологию','role="treeitem"','aria-selected="true"','Профиль &lt;script&gt;','через другие операции','прямая связь','Результирующее тело','Зависимые объекты'])assert.ok(html.includes(text),text);
assert.equal((html.match(/role="treeitem"/g)||[]).length,7);assert.equal((html.match(/tabindex="0"/g)||[]).length,1);assert.ok(!html.includes('aria-expanded'));assert.ok(!html.includes('<script>'));assert.ok(!html.includes('Подавить'));assert.ok(!html.includes('Переместить выше'));assert.equal(JSON.stringify(history),snapshot);
const empty=renderToStaticMarkup(React.createElement(FeatureHistoryTree,{...props,history:{nodes:[],diagnostics:[]},selectedId:null}));assert.ok(empty.includes('История построения пуста'));assert.equal((empty.match(/role="treeitem"/g)||[]).length,0);
const badHistory={nodes:[{...nodes[1],status:'broken'},nodes[1]],diagnostics:[{code:'missing-source',nodeId:nodes[1].id,sourceId:'gone',message:'Источник отсутствует <unsafe>'}]};
const broken=renderToStaticMarkup(React.createElement(FeatureHistoryTree,{...props,history:badHistory,selectedId:nodes[1].id}));assert.equal((broken.match(/role="treeitem"/g)||[]).length,1);assert.ok(broken.includes('Связь нарушена'));assert.ok(broken.includes('Источник отсутствует &lt;unsafe&gt; (gone)'));assert.ok(!broken.includes('aria-disabled="true"'));
const disabled=renderToStaticMarkup(React.createElement(FeatureHistoryTree,{...props,disabled:true}));assert.ok(disabled.includes('aria-disabled="true"'));assert.equal((disabled.match(/tabindex="0"/g)||[]).length,0);
function descendants(element,type){if(!element||typeof element!=='object')return [];return [...(element.type===type?[element]:[]),...React.Children.toArray(element.props?.children).flatMap(child=>descendants(child,type))];}
const manual=loader(true),Tree=manual.load('./FeatureHistoryTree.tsx').FeatureHistoryTree,calls=[],focused=[],element=Tree({...props,onSelect:(...args)=>calls.push(args)}),buttons=descendants(element,'button'),rows=buttons.filter(button=>button.props.role==='treeitem');
manual.refs[0].current={querySelector:selector=>({focus:()=>focused.push(Number(selector.match(/\d+/)[0]))})};
for(const [key,index] of [['ArrowDown',2],['ArrowUp',0],['Home',0],['End',6]]){let prevented=0,stopped=0;rows[1].props.onKeyDown({key,preventDefault:()=>prevented++,stopPropagation:()=>stopped++});assert.equal(focused.at(-1),index,key);assert.equal(prevented,1);assert.equal(stopped,1);}assert.equal(calls.length,0,'navigation does not mutate controlled selection');
for(const key of ['Enter',' '])rows[1].props.onKeyDown({key,preventDefault:()=>{},stopPropagation:()=>{}});assert.deepEqual(calls,[['extrusion:e','solid'],['extrusion:e','solid']]);
const relation=buttons.find(button=>button.props.role!== 'treeitem'&&String(button.props.children?.[0]).includes('Выдавливание'));assert.ok(relation);relation.props.onClick();assert.deepEqual(calls.at(-1),['extrusion:e','solid']);assert.equal(focused.at(-1),1);
const locked=Tree({...props,disabled:true,onSelect:()=>{throw Error('disabled selection')}});for(const button of descendants(locked,'button'))button.props.onClick?.();
assert.equal(JSON.stringify(history),snapshot);
console.log('PASS unified feature history semantics, unique nodes, escaped diagnostics, transitive inspection, controlled keyboard navigation and disabled selection');

const largeNodes = Array.from({length: 10000}, (_, index) =>
 node('body', String(index), index === 9999 ? 'Zinc bracket' : `Body ${index}`));
const largeHistory = {nodes: [...largeNodes, {...largeNodes[0], label: 'Duplicate'}], diagnostics: []};
const largeHtml = renderToStaticMarkup(React.createElement(FeatureHistoryTree, {
 ...props, history: largeHistory, selectedId: 'body:9999',
}));
const renderedRows = largeHtml.match(/role="treeitem"/g).length;
assert.ok(renderedRows > 1 && renderedRows < 30, `mounted ${renderedRows} out of 10000 rows`);
assert.equal((largeHtml.match(/tabindex="0"/g)||[]).length, 1);
const activeDescendant = largeHtml.match(/aria-activedescendant="([^"]+)"/)[1];
assert.ok(largeHtml.includes(`id="${activeDescendant}"`), 'focused row stays mounted outside the initial visible range');
assert.ok(largeHtml.includes('aria-posinset="10000" aria-setsize="10000"'));
assert.ok(largeHtml.includes('data-history-index="9999"'));
assert.ok(!largeHtml.includes('Duplicate'));

const {findHistoryTypeaheadMatch, indexFeatureHistory} = loader().load('./featureHistoryNavigation.ts');
const {labels} = indexFeatureHistory(largeHistory.nodes);
let search = findHistoryTypeaheadMatch(labels, 0, 'z', 1, {text:'', time:-Infinity});
assert.equal(search.match, 9999);
search = findHistoryTypeaheadMatch(labels, 9999, 'i', 10, search.state);
assert.equal(search.match, 9999);
search = findHistoryTypeaheadMatch(labels, 9999, 'b', 600, search.state);
assert.equal(search.match, 0);
assert.equal(findHistoryTypeaheadMatch(labels, 0, 'b', 605, search.state).match, 1);
console.log('PASS 10000-row virtualization, stable accessible focus, unique indices and wrapping typeahead');
