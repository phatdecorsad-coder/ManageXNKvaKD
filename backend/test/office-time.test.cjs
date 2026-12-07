const test=require('node:test'),assert=require('node:assert/strict');
const {roundedTime,attendanceMinutes,requiresApproval}=require('../dist/office-time');
const d=s=>new Date('2026-12-07T'+s+'+07:00');
test('entry and exit thresholds including seconds',()=>{
 for(const [kind,inputs] of [['IN',{'08:10:59':'08:00:00','08:11:00':'08:30:00','08:29:59':'08:30:00','08:30:00':'08:30:00','08:39:59':'08:30:00','08:40:00':'09:00:00','08:59:59':'09:00:00'}],['OUT',{'17:15:59':'17:00:00','17:16:00':'17:30:00','17:45:59':'17:30:00','17:46:00':'18:00:00'}]])for(const [input,expected] of Object.entries(inputs))assert.equal(roundedTime(d(input),kind),d(expected).getTime()/60000);
});
test('duration and approval',()=>{
 assert.equal(attendanceMinutes(d('08:10:59'),d('17:15:59'),60),480);
 assert.equal(attendanceMinutes(d('08:00:00'),d('09:00:00'),15),60);
 assert.equal(attendanceMinutes(d('08:11:00'),d('08:15:00'),0),0);
 assert.equal(requiresApproval(d('17:15:00'),d('17:00:00')),false);
 assert.equal(requiresApproval(d('17:15:01'),d('17:00:00')),true);
});
