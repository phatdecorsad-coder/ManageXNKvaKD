const {test}=require('node:test');
const assert=require('node:assert/strict');
const ts=require('typescript');
const fs=require('node:fs');
const vm=require('node:vm');
const exportsObject={};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('app/vietqr.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports:exportsObject,TextEncoder});
const {crc16,vietqr}=exportsObject;
test('CRC16 CCITT-FALSE standard check vector',()=>assert.equal(crc16('123456789'),'29B1'));
test('VietQR preserves leading zeros and encodes amount',()=>{
 const p=vietqr('970436','001234567890','8500000.00','LUONG 202611 NV001');
 assert.ok(p.includes('0112001234567890'));
 assert.ok(p.includes('54078500000'));
 assert.equal(p.slice(-4),crc16(p.slice(0,-4)));
});
test('reject invalid amounts and unsupported content',()=>{
 for(const amount of ['0','-1','1.25','1e6'])assert.throws(()=>vietqr('970436','001234567890',amount,'LUONG'));
 assert.throws(()=>vietqr('123456','001234567890','1000','LUONG'));
 assert.throws(()=>vietqr('970436','001234567890','1000','LƯƠNG'));
});
