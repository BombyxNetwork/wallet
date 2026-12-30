import { session } from '@/lib/preview';
import { isPreviewAddress } from '@/lib/address.mjs';
import type { NextRequest } from 'next/server';
export const dynamic = 'force-dynamic';
const sampleOrder = 'a1'.repeat(48);
const address = '1a'.repeat(32);
const balance = 1000000000n;
const amount = (atoms: bigint) => ({ atoms: atoms.toString(), bomx: `${atoms / 100000000n}.${(atoms % 100000000n).toString().padStart(8, '0')}` });
const transfer = (prefix: string, suffix: string, height: number, delta: bigint) => ({
  txid: prefix + '0'.repeat(82) + suffix, height, delta_atoms: delta.toString(),
  delta_bomx: delta < 0n ? '-' + amount(-delta).bomx : amount(delta).bomx,
});
const timed = { lock: 'timed', address, unlock_height: 1500, value_atoms: '250000000', index: 0 };
const transfers = [
  { ...transfer('f73a8e39', '471b1c', 1020, BigInt(timed.value_atoms)), outputs: [timed] },
  transfer('9366c97a', '1dad4d', 1016, -1221035n),
  transfer('4e859b7f', '83a6ac', 1014, -1221035n),
  transfer('1d62c59b', '9aaef5', 1013, -1510963n),
  transfer('64df5d1c', '0b73c2', 1010, -125007367n),
  transfer('ca8b6032', 'ef1542', 1002, 1000000000n),
];
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
export async function GET(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const state=session(req); if(!state) return json({error:'Preview session required'},401);
  const route = (await ctx.params).path.join('/');
  const locked = state.locked;
  if (route === 'status') return json({network:'bombyx-devnet',node_reachable:false,node_height:null,locked,watch_only:false});
  if (locked) return json({error:'Wallet locked'},423);
  if (route === 'balance') return json({total:amount(balance),addresses:[{index:0,address,...amount(balance),coins:3}],mining_height:1200,utxos:[timed]});
  if (route === 'addresses') return json({addresses:[{index:0,address},...(state.newAddress ? [{index:1,address:'2b'.repeat(32)}] : [])]});
  if (route === 'history') return json({available:true,truncated:false,txs:transfers});
  if (route === 'orders') return json({height:1284,orders:[{order_id:sampleOrder,roles:['customer'],terms:{customer:address,provider:'b2'.repeat(32),gateway:'c3'.repeat(32),budget:'100000000'},settled:'0',seq:0,signed:{receipt:null,batch:null}}]});
  if (route === 'bridge/pairings') return json({pairings:state.pairings});
  if (route === 'bridge/pending') return json({pending:state.pending && state.pairings.length ? [{id:'sample-pending',pairing:state.pairings[0],request:{op:'authorize',preview:{order:sampleOrder,seq:1,cumulative:'200000000'}},cost:'200000000',allowance_left:'0',age_secs:10}] : []});
  if (route.startsWith('contract/idl/')) {
    const program = route.slice('contract/idl/'.length);
    if (!/^[0-9a-f]{64}$/i.test(program)) return json({ error: 'program: invalid 64-hex ID' }, 400);
    return json({ program: program.toLowerCase(), authority: null, idl: null });
  }
  return json({error:'Preview endpoint not found'},404);
}
export async function POST(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const state=session(req); if(!state) return json({error:'Preview session required'},401);
  const route = (await ctx.params).path.join('/');
  if (Number(req.headers.get('content-length')) > 65536) return json({error:'Preview request too large'},413);
  const raw = await req.text();
  if (Buffer.byteLength(raw) > 65536) return json({error:'Preview request too large'},413);
  let body;
  try { body = JSON.parse(raw); } catch { return json({error:'Invalid JSON'},400); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return json({error:'Expected a JSON object'},400);
  if (route === 'lock') { state.locked=true;state.payment=undefined;state.action=undefined;return json({ok:true}); }
  if (route === 'unlock') { if (body.password !== 'demo') return json({error:'Use demo for this preview'},403);state.locked=false;return json({ok:true}); }
  if (state.locked) return json({error:'Wallet locked'},423);
  if (route === 'address/new') { state.newAddress=true;return json({ok:true}); }
  if (route === 'send/prepare') {
    if (!isPreviewAddress(body.to) || typeof body.amount !== 'string' || !/^\d+(\.\d{1,8})?$/.test(body.amount)) return json({error:'Enter a recipient and valid amount'},400);
    const [whole,frac=''] = body.amount.split('.');
    const value = BigInt(whole)*100000000n+BigInt(frac.padEnd(8,'0'));
    if (body.fee_atoms !== undefined && !/^\d+$/.test(body.fee_atoms)) return json({error:'Invalid fee'},400);
    const fee = BigInt(body.fee_atoms ?? '1000');
    if (value <= 0n || value + fee > balance) return json({error:'Amount exceeds the sample spendable balance'},400);
    const id = crypto.randomUUID();state.payment={id,expires:Date.now()+120000};
    return json({id,to:body.to,amount:amount(value),fee:amount(fee),change:amount(balance-value-fee),change_address:address,inputs:3,inputs_total:amount(balance),size:240,txid:'15'.repeat(48),expires_in_secs:120});
  }
  if (route === 'send/confirm') { if (!state.payment || !body.id || state.payment.id !== body.id || state.payment.expires < Date.now()) return json({error:'Preview expired; review again'},404);state.payment=undefined;return json({txid:'15'.repeat(48)}); }
  if (route === 'contract/simulate') {
    const validId = (id: unknown) => typeof id === 'string' && /^[0-9a-f]{64}$/i.test(id);
    if (!validId(body.program) || !Array.isArray(body.accounts) || !body.accounts.every((a: {id?: unknown}) => validId(a?.id))) {
      return json({error:'Program and account IDs require 64 hexadecimal characters'},400);
    }
    return json({ok:true,gas_used:1000,exit_code:0,error:null,return_hex:'',logs_hex:[],log_programs:[],changed_accounts:[],notice:'Sample simulation only'});
  }
  if (route === `order/${sampleOrder}/authorize/prepare` || ['contract/call/prepare','contract/deploy/prepare'].includes(route)) {
    const id=crypto.randomUUID();
    if (route === 'contract/call/prepare') {
      const validId = (id: unknown) => typeof id === 'string' && /^[0-9a-f]{64}$/i.test(id);
      if (!validId(body.program) || !Array.isArray(body.accounts) || !body.accounts.every((a: {id?: unknown}) => validId(a?.id))) {
        return json({error:'Program and account IDs require 64 hexadecimal characters'},400);
      }
    }
    const preview=route.startsWith('order/') ? {...body,order:sampleOrder,delta:body.cumulative ?? '0',notice:'Sample authorization only'} : {...body,fee:amount(1000n),locked:amount(10000n),program_id:route.includes('/deploy/')?'d4'.repeat(32):undefined,simulation:route.includes('/call/')?{ok:true,gas_used:1000}:undefined,notice:'Sample only: no signing, simulation or broadcast occurs'};
    state.action={id,path:route.replace(/prepare$/, 'confirm'),expires:Date.now()+120000,preview};
    return json({id,preview,expires_in_secs:120});
  }
  if (/^(order\/[a-f0-9]+\/authorize|contract\/(call|deploy))\/confirm$/.test(route)) {
    const action=state.action;
    if(!action || action.id!==body.id || action.path!==route || action.expires<Date.now())return json({error:'Preview expired; prepare again'},410);
    state.action=undefined;
    return json(route.startsWith('order/')?{auth:'Design preview only — not a usable authorization',preview:action.preview}:{txid:'15'.repeat(48)});
  }
  if(route==='bridge/pair'){
    if(state.pairings.length>=4)return json({error:'At most four sample pairings'},429);
    if(!isPreviewAddress(body.gateway) || typeof body.cap !== 'string' || body.cap.length > 20 || !/^\d+$/.test(body.cap) || ![0,...(state.newAddress?[1]:[])].includes(body.index) || !Number.isInteger(body.ttl_secs) || body.ttl_secs<60 || body.ttl_secs>2592000)return json({error:'Invalid sample pairing'},400);
    const pairing={id:crypto.randomUUID(),address,index:body.index,gateway:body.gateway,cap:body.cap,spent:'0',expires_in_secs:body.ttl_secs,orders:0};
    state.pairings.push(pairing);state.pending=true;
    return json({token:'design-preview-bridge-token-not-usable',pairing});
  }
  if(route==='bridge/unpair'){state.pairings=state.pairings.filter(p=>p.id!==body.id);return json({unpaired:body.id});}
  if(route==='bridge/approve'){
    if(!state.pending || body.id!=='sample-pending' || !state.pairings.length)return json({error:'Sample request no longer pending'},404);
    state.pending=false;return json({result:body.approve?'approved':'rejected'});
  }
  if (route.startsWith('contract/idl/')) {
    const program = route.slice('contract/idl/'.length);
    if (!/^[0-9a-f]{64}$/i.test(program)) return json({ error: 'program: invalid 64-hex ID' }, 400);
    return json({ program: program.toLowerCase(), authority: null, idl: null });
  }
  return json({error:'Preview endpoint not found'},404);
}
