const {test}=require('node:test');
const assert=require('node:assert/strict');
const {allowed,canAccessOrder,rolesOf}=require('../dist/access.js');

test('every combination computes the union of the selected grants, independent of role order',()=>{
 const all=['ADMIN','DIRECTOR','ACCOUNTANT','WAREHOUSE','SALES','TRADE'];
 for(let mask=1;mask<64;mask++){
  const selected=all.filter((_,i)=>mask&(1<<i));
  const user={role:selected[0],additionalRoles:selected.slice(1)};
  assert.deepEqual(rolesOf(user),selected);
  for(const area of ['products','partners','trade','warehouse','finance','settings','users','audit']){
   for(const action of ['read','write']){
    assert.equal(allowed(user,area,action),selected.some(role=>allowed(role,area,action)));
   }
  }
  for(const direction of ['IMPORT','DOMESTIC_PURCHASE','EXPORT','DOMESTIC']){
   for(const action of ['read','write']){
    assert.equal(canAccessOrder(user,direction,action),selected.some(role=>canAccessOrder({role},direction,action)));
   }
  }
 }
});
test('a read-only grant never broadens a sales or trade write grant',()=>{
 const sales={role:'ACCOUNTANT',additionalRoles:['SALES']};
 assert.equal(canAccessOrder(sales,'IMPORT','read'),true);
 assert.equal(canAccessOrder(sales,'IMPORT','write'),false);
 assert.equal(canAccessOrder(sales,'DOMESTIC','write'),true);
 assert.equal(allowed(sales,'finance','write'),true);
 assert.equal(allowed(sales,'users','write'),false);
 const trade={role:'DIRECTOR',additionalRoles:['TRADE']};
 assert.equal(canAccessOrder(trade,'DOMESTIC','read'),true);
 assert.equal(canAccessOrder(trade,'DOMESTIC','write'),false);
 assert.equal(allowed(trade,'finance','write'),false);
 assert.equal(allowed(trade,'audit','read'),true);
});
test('a warehouse and sales account has neither finance nor administration access',()=>{
 const user={role:'WAREHOUSE',additionalRoles:['SALES']};
 assert.equal(allowed(user,'warehouse','write'),true);
 assert.equal(allowed(user,'partners','write'),true);
 assert.equal(allowed(user,'finance','read'),false);
 assert.equal(allowed(user,'users','read'),false);
 assert.equal(canAccessOrder(user,'EXPORT','read'),false);
 assert.equal(canAccessOrder(user,'DOMESTIC','write'),true);
});
