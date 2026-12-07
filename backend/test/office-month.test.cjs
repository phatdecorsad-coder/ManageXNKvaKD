const {test}=require('node:test');
const assert=require('node:assert/strict');
const {attendanceMinutes,attendanceMonthAllocation}=require('../dist/office-time');
test('overnight within month',()=>assert.deepEqual(attendanceMonthAllocation(new Date('2026-11-05T22:00:00+07:00'),new Date('2026-11-06T06:00:00+07:00'),0),[{month:'2026-11',minutes:480}]));
test('cross month with proportional break',()=>assert.deepEqual(attendanceMonthAllocation(new Date('2026-11-30T22:00:00+07:00'),new Date('2026-12-01T06:00:00+07:00'),60),[{month:'2026-11',minutes:105},{month:'2026-12',minutes:315}]));
test('year boundary and rounding conserve total',()=>{const a=new Date('2026-12-31T23:41:00+07:00'),b=new Date('2027-01-01T02:46:00+07:00');assert.deepEqual(attendanceMonthAllocation(a,b,0),[{month:'2027-01',minutes:180}]);assert.equal(attendanceMonthAllocation(a,b,0).reduce((s,p)=>s+p.minutes,0),attendanceMinutes(a,b,0));});

test('allocation validation rejects invalid months duplicate months negative fractional and mismatched minutes',()=>{
 const {validateAttendanceAllocation}=require('../dist/office-time');
 const a=new Date('2026-11-30T22:00:00+07:00'),b=new Date('2026-12-01T06:00:00+07:00');
 const valid=[{month:'2026-11',minutes:105},{month:'2026-12',minutes:315}];
 assert.deepEqual(validateAttendanceAllocation(a,b,60,valid),valid);
 for(const bad of [[valid[0],{month:'2027-01',minutes:315}],[valid[0],valid[0]],[{...valid[0],minutes:-1},valid[1]],[{...valid[0],minutes:105.5},valid[1]],[{...valid[0],minutes:106},valid[1]],[valid[0]]])assert.throws(()=>validateAttendanceAllocation(a,b,60,bad));
});

test('rounded checkout at midnight belongs to preceding month',()=>{
 const a=new Date('2026-11-30T22:00:00+07:00'),b=new Date('2026-11-30T23:46:00+07:00');
 assert.deepEqual(attendanceMonthAllocation(a,b,0),[{month:'2026-11',minutes:120}]);
});
test('zero-minute rounded interval across midnight has empty allocation',()=>{
 const a=new Date('2026-12-31T23:50:00+07:00'),b=new Date('2027-01-01T00:10:00+07:00');
 assert.equal(attendanceMinutes(a,b,0),0);
 assert.deepEqual(attendanceMonthAllocation(a,b,0),[]);
 assert.deepEqual(require('../dist/office-time').validateAttendanceAllocation(a,b,0,[]),[]);
});
test('leap-year February boundary conserves payable minutes',()=>{
 const a=new Date('2028-02-29T23:00:00+07:00'),b=new Date('2028-03-01T01:00:00+07:00');
 assert.deepEqual(attendanceMonthAllocation(a,b,30),[{month:'2028-02',minutes:45},{month:'2028-03',minutes:45}]);
});
