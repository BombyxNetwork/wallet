import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('../public/wallet.html',import.meta.url),'utf8');
const source=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const idl={bombyx_idl:1,name:'test',version:'1',instructions:[{tag:3,name:'transfer',accounts:[],args:[]}],events:[],errors:[]};
const program='ab'.repeat(32);
function runtime(){
  const elements=new Map();
  function element(id){
    if(elements.has(id))return elements.get(id);
    const item={id,value:'',hidden:false,disabled:false,textContent:'',dataset:{},children:[],listeners:{},classList:{add(){}},append(...items){this.children.push(...items);},removeChild(){this.children.shift();},setAttribute(){},removeAttribute(){},focus(){},scrollIntoView(){},addEventListener(name,handler){this.listeners[name]=handler;}};
    Object.defineProperty(item,'firstChild',{get(){return this.children[0];}});
    Object.defineProperty(item,'options',{get(){return this.children;}});
    elements.set(id,item);return item;
  }
  const ctx=vm.createContext({TextEncoder,Date,console,location:{hash:'',pathname:'/',search:''},history:{replaceState(){}},sessionStorage:{getItem:()=> 'test-only',setItem(){},removeItem(){}},window:{addEventListener(){}},document:{getElementById:element,querySelectorAll:()=>[],createElement:()=>element(Symbol())},setInterval:()=>1,clearInterval(){},setTimeout(){},navigator:{},fetch:()=>{throw new Error('Unexpected fetch');}});
  vm.runInContext(source.slice(0,source.indexOf('  // ---- boot ----'))+'\n globalThis.runtime={loadBalance,loadHistory,prepareOperation,loadChainIdl,readIdl,loadContractAddresses,unlockContracts:()=>{unlocked=true;currentTab="contracts";},getIdl:()=>contractIdl,getChecked:()=>checkedProgram};\n})();',ctx);
  element('call-program').value=program;
  element('idl-instruction').value='0';
  return {ctx,element,...ctx.runtime};
}
const response=(value,status=200)=>({ok:status>=200&&status<300,status,text:async()=>JSON.stringify(value)});
test('chain IDL takes precedence and reports a different local import',async()=>{
  const r=runtime();const calls=[];
  r.ctx.fetch=async(path)=>{calls.push(path);return response({idl,idl_source:'chain'});};
  r.element('idl-json').value=JSON.stringify({...idl,name:'local'});
  await r.readIdl();
  assert.deepEqual(calls,['/api/contract/idl/'+program]);
  assert.equal(r.getIdl().name,'test');
  assert.match(r.element('idl-source').textContent,/On-chain IDL.*differs/);
  assert.equal(r.element('manual-call').hidden,true);
});
test('matching local IDL does not report a conflict',async()=>{
  const r=runtime();r.ctx.fetch=async()=>response({idl,idl_source:'chain'});
  r.element('idl-json').value=JSON.stringify(idl);await r.readIdl();
  assert.equal(r.element('idl-source').textContent,'On-chain IDL');
});
test('registered IDL is accepted as on-chain and an unknown source is rejected',async()=>{
  const r=runtime();r.ctx.fetch=async()=>response({idl,idl_source:'registry'});await r.loadChainIdl();
  assert.equal(r.getIdl().name,'test');
  r.ctx.fetch=async()=>response({idl,idl_source:'operator'});await r.loadChainIdl();
  assert.equal(r.getIdl(),null);
});
test('contract call and deploy send from_index only for a selected address and review the server address',async()=>{
  for(const kind of ['call','deploy'])for(const selected of ['0','7','']){
    const r=runtime();r.unlockContracts();
    r.ctx.fetch=async()=>response({idl,idl_source:'chain'});await r.loadChainIdl();
    r.element(kind+'-from-index').value=selected;
    r.element('deploy-code').value='0061736d';
    const requests=[];
    r.ctx.fetch=async(path,init)=>{
      const body=JSON.parse(init.body);requests.push({path,body});
      return response({id:'prepared',from_index:body.from_index??null,refund_address:'server-signer-a',signers:selected===''?['server-signer-a','server-signer-b']:['server-signer-a']});
    };
    await r.element(kind+'-form').listeners.submit({preventDefault(){}});
    assert.equal(requests.length,1);
    assert.equal(requests[0].path,'/api/contract/'+kind+'/prepare');
    if(selected==='')assert.equal(Object.hasOwn(requests[0].body,'from_index'),false);
    else assert.equal(requests[0].body.from_index,Number(selected));
    assert.equal(r.element('operation-review').hidden,false);
    assert.equal(r.element('operation-signers').textContent,selected===''?'server-signer-a\nserver-signer-b':'server-signer-a');
    r.element(kind+'-form').listeners.change();
    assert.equal(r.element('operation-review').hidden,true);
    await r.element('operation-confirm').listeners.click();
    assert.equal(requests.length,1,'Changed selection must invalidate the prepared action');
  }
});
test('contract selectors list only funded addresses with exact BigInt balances',async()=>{
  const r=runtime();r.unlockContracts();
  r.ctx.fetch=async(path)=>{
    assert.equal(path,'/api/balance');
    return response({addresses:[{index:0,address:'dbx1-funded-owner',atoms:'9007199254740993'},{index:1,address:'dbx1-empty',atoms:'0'}]});
  };
  await r.loadContractAddresses();
  for(const kind of ['call','deploy']){
    const options=r.element(kind+'-from-index').children;
    assert.deepEqual(options.map(o=>o.value),['','0']);
    assert.equal(options[1].textContent,'0 · dbx1-funded-owner · 90071992.54740993 BOMX');
    assert.equal(r.element(kind+'-from-index').value,'');
  }
});
test('missing or malformed embedded IDL permits local fallback and preserves raw error',async()=>{
  for(const error of [undefined,'invalid UTF-8 <raw>']){
    const r=runtime();r.ctx.fetch=async()=>response({idl:null,...(error?{idl_error:error}:{})});
    r.element('idl-json').value=JSON.stringify(idl);await r.readIdl();
    assert.equal(r.getIdl().name,'test');
    assert.equal(r.element('idl-source').textContent,'Local IDL · Not verified on-chain');
    assert.equal(r.element('idl-status').textContent,error||'This program has no embedded IDL. You can import a local IDL.');
  }
});
test('HTTP errors show status-specific text and still permit importing local IDL',async()=>{
  for(const [status,hint] of [[400,'Invalid program ID'],[404,'Program not found or not executable'],[502,'Node unavailable']]){
    const r=runtime();r.ctx.fetch=async()=>response({error:'upstream message'},status);
    r.element('idl-json').value=JSON.stringify(idl);await r.readIdl();
    assert.equal(r.getIdl().name,'test');assert.ok(r.element('idl-status').textContent.startsWith(hint+': upstream message'));
  }
});
test('a slow response for the old program never replaces the current chain IDL',async()=>{
  const r=runtime();let finish;r.ctx.fetch=()=>new Promise(resolve=>finish=resolve);
  const old=r.loadChainIdl();r.element('call-program').value='cd'.repeat(32);
  r.ctx.fetch=async()=>response({idl:{...idl,name:'new'},idl_source:'chain'});
  await r.loadChainIdl();finish(response({idl,idl_source:'chain'}));await old;
  assert.equal(r.getIdl().name,'new');assert.equal(r.getChecked(),'cd'.repeat(32));
});
test('changing to an incomplete program clears the chain form without fetching',async()=>{
  const r=runtime();r.ctx.fetch=async()=>response({idl,idl_source:'chain'});await r.loadChainIdl();
  r.element('call-program').value='ab';r.ctx.fetch=()=>assert.fail('must not fetch invalid ID');await r.loadChainIdl();
  assert.equal(r.getIdl(),null);assert.equal(r.element('idl-form').hidden,true);assert.equal(r.getChecked(),'');
});
test('faucet links accept only test networks, exact addresses and HTTP URLs',()=>{
  const start=html.indexOf('  function faucetHref('),end=html.indexOf('  function faucetUrl()',start);
  const ctx=vm.createContext({URL});vm.runInContext(html.slice(start,end)+'globalThis.href=faucetHref;',ctx);
  const address='EF'.repeat(32);
  assert.equal(ctx.href('devnet',address,'http://127.0.0.1:3008/'),`http://127.0.0.1:3008/?address=${address}`);
  assert.equal(new URL(ctx.href('testnet',address,'https://faucet.example/?x=1')).searchParams.get('x'),'1');
  for(const network of ['mainnet','devnet · preview','unknown',''])assert.equal(ctx.href(network,address,'http://127.0.0.1:3008'),null);
  for(const url of ['javascript:alert(1)','https://secret@example.com/','bad'])assert.equal(ctx.href('devnet',address,url),null);
  assert.equal(ctx.href('devnet','bad','http://127.0.0.1:3008'),null);
  const encoded='dbx1'+'q'.repeat(59);
  assert.equal(ctx.href('bombyx-devnet',encoded,'http://127.0.0.1:3008'),`http://127.0.0.1:3008/?address=${encoded}`);
  assert.equal(ctx.href('bombyx-testnet',encoded,'http://127.0.0.1:3008'),null);
  assert.equal(ctx.href('bombyx-mainnet',encoded,'http://127.0.0.1:3008'),null);
});

test('Next faucet configuration takes precedence over embedded browser settings',()=>{
  const start=html.indexOf('  function faucetUrl()'),end=html.indexOf('  function settings()',start);
  const config={dataset:{deployment:'next'},content:'https://configured.example/'};
  const ctx=vm.createContext({document:{querySelector:()=>config},localStorage:{getItem:()=>{throw new Error('Next must not read storage');}}});
  vm.runInContext(html.slice(start,end)+'globalThis.url=faucetUrl;',ctx);
  assert.equal(ctx.url(),'https://configured.example/');
  config.dataset.deployment='embedded';assert.equal(ctx.url(),'http://127.0.0.1:3008');
  ctx.localStorage.getItem=()=> 'http://127.0.0.1:4008';assert.equal(ctx.url(),'http://127.0.0.1:4008');
});

test('timed outputs stay separate from the server spendable total', async()=>{
  const r=runtime();
  const timed={lock:'timed',value_atoms:'250000000',unlock_height:50};
  r.ctx.fetch=async()=>response({total:{atoms:'100000000'},mining_height:49,utxos:[timed,{...timed,spent_by:'tx'}, {...timed,lock:'pay'}]});
  await r.loadBalance();
  assert.equal(r.element('bal-total').textContent,'1.00000000');
  assert.deepEqual(r.element('bal-timed').children.map(x=>x.textContent),['Timed outputs · Not spendable','2.50000000 BOMX · Locked until mining height 50']);
  r.ctx.fetch=async()=>response({total:{atoms:'100000000'}});
  await r.loadBalance();
  assert.equal(r.element('bal-timed').children.length,0);
});

test('contract entry, review and history use the program ID and keep the raw response',async()=>{
  const r=runtime();r.unlockContracts();
  const program='f13698677daa5b3b9c68d2b0974677648981bbe5a9eb396134d6dea8e3bcae67';
  r.element('call-program').value=program.toUpperCase();
  r.ctx.fetch=async()=>response({idl:null});
  await r.loadChainIdl();
  assert.equal(r.element('call-system').textContent,'System: Escrow');
  const prepared={id:'prepared',program,signers:['signer']};
  r.ctx.fetch=async()=>response(prepared);
  await r.prepareOperation('/api/contract/call',{program},r.element('call-btn'));
  assert.equal(r.element('operation-system').textContent,'System: Escrow');
  assert.equal(r.element('operation-summary').textContent,JSON.stringify(prepared));
  r.ctx.fetch=async()=>response({txs:[{txid:'ff'.repeat(48),contract:{program_id:program}}]});
  await r.loadHistory();
  assert.equal(r.element('hist-rows').children[0].dataset.system,'System: Escrow');
});
