import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const html = readFileSync(new URL('../public/wallet.html', import.meta.url), 'utf8');
const source = html.match(/<script>([\s\S]*?)<\/script>/)[1];
function pure(start, end) { return source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start))); }
const context = vm.createContext({ TextEncoder });
vm.runInContext([
  pure('  function wireJson(', '  // ---- helpers ----'),
  pure('const MAX_IDL_BYTES', '  // One pending action'),
  pure('  function hash(', '  async function loadOrders'),
  pure('  function encodeArg(', '  function renderInstruction'),
  'globalThis.fn={wireJson,atomsToBomx,unsigned,parseIdl,encodeArg};',
].join('\n'), context);
const {fn} = context;
const idl = { bombyx_idl: 1, name:'test', version:'1', instructions:[{tag:3,name:'transfer',accounts:[{name:'from',writable:true,signer:true}],args:[{name:'amount',type:'u64'}]}], events:[],errors:[] };
test('atom conversion and wire integers preserve full u64 values',()=>{
  assert.equal(fn.atomsToBomx('18446744073709551615'),'184467440737.09551615');
  assert.equal(fn.wireJson({seq:fn.unsigned('18446744073709551615'),amount:'18446744073709551615'}),'{"seq":18446744073709551615,"amount":"18446744073709551615"}');
  for (const invalid of ['1.1','-1','1e2','']) assert.throws(()=>fn.atomsToBomx(invalid));
  assert.throws(()=>fn.unsigned('18446744073709551616'));
});
test('IDL input encoding uses exact little endian and length prefixes',()=>{
  assert.equal(fn.encodeArg('u64','18446744073709551615'),'ffffffffffffffff');
  assert.equal(fn.encodeArg('u32','258'),'02010000');
  assert.equal(fn.encodeArg('bool','true'),'01');
  assert.equal(fn.encodeArg('bytes(3)','aabb'),'02aabb');
  assert.equal(fn.encodeArg('bytes(3)',''),'00');
  assert.equal(fn.encodeArg('array(2)','aabb'),'aabb');
  assert.equal(fn.encodeArg('id','ab'.repeat(32)),'ab'.repeat(32));
  for(const [type,value] of [['u8','256'],['bool','1'],['array(2)','aa'],['bytes(1)','aabb'],['id','ab']]) assert.throws(()=>fn.encodeArg(type,value));
});
test('IDL rejects invalid schema, unknown versions, duplicate tags and variable events',()=>{
  assert.equal(fn.parseIdl(JSON.stringify(idl)).instructions[0].tag,3);
  const v2={...idl,bombyx_idl:2,accounts:[{name:'Vault',tag:86,trailing:true,fields:[{name:'owner',type:'id'},{name:'note',type:'bytes(4)'}]}]};
  assert.deepEqual(JSON.parse(JSON.stringify(fn.parseIdl(JSON.stringify(v2)).accounts)),v2.accounts);
  assert.deepEqual(JSON.parse(JSON.stringify(fn.parseIdl(JSON.stringify(idl)).accounts)),[]);
  for(const bad of [{...idl,bombyx_idl:2},{...idl,bombyx_idl:3},{...idl,accounts:[]},{...v2,accounts:[{...v2.accounts[0],tag:256}]},{...v2,accounts:[v2.accounts[0],v2.accounts[0]]},{...idl,extra:true},{...idl,instructions:[...idl.instructions,...idl.instructions]},{...idl,events:[{name:'x',topic:'7800000000000000',fields:[{name:'v',type:'bytes(1)'}]}]}]) assert.throws(()=>fn.parseIdl(JSON.stringify(bad)));
});

function walletRuntime() {
  const elements=new Map();
  function element(id) {
    if(elements.has(id))return elements.get(id);
    const item={id,value:'',hidden:false,disabled:false,textContent:'',dataset:{},listeners:{},classList:{add(){}},append(){},removeChild(){},setAttribute(){},removeAttribute(){},focus(){},scrollIntoView(){},addEventListener(name,handler){this.listeners[name]=handler;}};
    elements.set(id,item);return item;
  }
  const timers=[];
  const ctx=vm.createContext({TextEncoder,Date,console,location:{hash:'',pathname:'/',search:''},history:{replaceState(){}},sessionStorage:{getItem:()=> 'test-only',setItem(){},removeItem(){}},window:{addEventListener(){}},document:{getElementById:element,querySelectorAll:()=>[],createElement:()=>element(Symbol())},setInterval:fn=>{timers.push(fn);return timers.length;},clearInterval(){},setTimeout(){},navigator:{},fetch:()=>{throw new Error('Unexpected fetch');}});
  const script=source.slice(0,source.indexOf('  // ---- boot ----'))+'\n globalThis.runtime={prepareOperation,discardOperation,showLocked,openTab,getOperation:()=>operation,activate:()=>{unlocked=true;fatal=false;}};\n})();';
  vm.runInContext(script,ctx);ctx.runtime.activate();
  return {ctx,element,runtime:ctx.runtime};
}
const response=value=>({ok:true,status:200,text:async()=>JSON.stringify(value)});
test('input changes and locking discard an in-flight prepare',async()=>{
  for(const invalidate of ['discardOperation','showLocked']){
    const {ctx,element,runtime}=walletRuntime();let finish;
    ctx.fetch=()=>new Promise(resolve=>finish=resolve);
    const prepare=runtime.prepareOperation('/api/contract/call',{},element('call-btn'));
    runtime[invalidate]();finish(response({id:'old',expires_in_secs:120}));await prepare;
    assert.equal(runtime.getOperation(),null);assert.equal(element('operation-review').hidden,true);
  }
});
test('a late confirm response does not hide the next prepared action',async()=>{
  const {ctx,element,runtime}=walletRuntime();
  ctx.fetch=async()=>response({id:'first',expires_in_secs:120});
  await runtime.prepareOperation('/api/contract/call',{},element('call-btn'));
  let finish;ctx.fetch=()=>new Promise(resolve=>finish=resolve);
  const confirm=element('operation-confirm').listeners.click();
  runtime.discardOperation();
  ctx.fetch=async()=>response({id:'second',expires_in_secs:120});
  await runtime.prepareOperation('/api/contract/call',{},element('call-btn'));
  finish(response({txid:'first-tx'}));await confirm;
  assert.equal(runtime.getOperation().id,'second');assert.equal(element('operation-review').hidden,false);assert.equal(element('operation-result').hidden,true);
});
test('loading WASM invalidates preparations made while the file was reading',async()=>{
  const {ctx,element,runtime}=walletRuntime();let finish;
  element('wasm-file').files=[{arrayBuffer:()=>new Promise(resolve=>finish=resolve)}];
  const reading=element('wasm-file').listeners.change();
  ctx.fetch=async()=>response({id:'stale-code',expires_in_secs:120});
  await runtime.prepareOperation('/api/contract/deploy',{},element('deploy-btn'));
  finish(new Uint8Array([0,97,115,109]).buffer);await reading;
  assert.equal(runtime.getOperation(),null);assert.equal(element('deploy-code').value,'0061736d');
});
test('prepare summary preserves raw large numeric sequences without rounding',async()=>{
  const {ctx,element,runtime}=walletRuntime();
  const raw='{"id":"exact","preview":{"seq":18446744073709551615,"cumulative":"18446744073709551615"},"expires_in_secs":120}';
  ctx.fetch=async()=>({ok:true,status:200,text:async()=>raw});
  await runtime.prepareOperation('/api/order/test/authorize',{},element('authorize-btn'));
  assert.equal(element('operation-summary').textContent,raw);
});
