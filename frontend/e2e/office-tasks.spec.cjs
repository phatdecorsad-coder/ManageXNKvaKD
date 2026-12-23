const {test,expect}=require('@playwright/test');

test('admin assigns all departments and an employee supports another department',async({page,request})=>{
 const api='http://127.0.0.1:3001/api/';
 const password='Browser-CI-password-123';
 const admin='browser-ci@example.invalid';
 const suffix=Date.now().toString(36);
 const employee='task-'+suffix+'@example.invalid';
 async function login(email){
  const response=await request.post(api+'auth/login',{data:{email,password}});
  expect(response.ok()).toBeTruthy();
  return (await response.json()).token;
 }
 const token=await login(admin);
 async function apiCall(path,data,method='POST',identity=token){
  const response=await request.fetch(api+path,{method,data,headers:{Authorization:'Bearer '+identity}});
  expect(response.ok(),await response.text()).toBeTruthy();
  return response.json();
 }
 const sales=await apiCall('office/departments',{code:'TASK1-'+suffix,name:'Kinh doanh '+suffix,active:true});
 const support=await apiCall('office/departments',{code:'TASK2-'+suffix,name:'Kỹ thuật '+suffix,active:true});
 const user=await apiCall('users',{email:employee,password,role:'SALES'});
 const member=await apiCall('office/members',{departmentId:support.id,userId:user.id,employeeCode:'NV01',employeeName:'Nhân viên hỗ trợ',approved:true,manager:false,hourlyRate:'30000'});
 async function open(target,email){
  await target.goto('http://127.0.0.1:3000/?office=tasks');
  await target.getByLabel('Email').fill(email);
  await target.getByLabel('Mật khẩu',{exact:true}).fill(password);
  await target.getByRole('button',{name:'Đăng nhập',exact:true}).click();
  await expect(target.getByRole('heading',{name:'Bảng phân công'})).toBeVisible();
 }
 const title='Công việc toàn công ty '+suffix;
 await open(page,admin);
 await page.getByRole('button',{name:'+ Giao việc',exact:true}).click();
 const assignment=page.getByRole('dialog',{name:'Giao việc'});
 await assignment.getByLabel('Tiêu đề').fill(title);
 await assignment.getByLabel('Mô tả').fill('Mỗi phòng ban xác nhận tiến độ.');
 const due=new Date(Date.now()+86400000+25200000).toISOString().slice(0,16);
 await assignment.getByLabel('Hạn hoàn thành').fill(due);
 await assignment.getByRole('button',{name:'Giao việc',exact:true}).click();
 await expect(assignment).toHaveCount(0);
 const board=await apiCall('office/task-board',undefined,'GET');
 const copies=board.tasks.filter(task=>task.title===title);
 expect(copies.map(task=>task.team.departmentId).sort()).toEqual(board.departments.filter(d=>d.active).map(d=>d.id).sort());
 const task=copies.find(task=>task.team.departmentId===sales.id);
 expect(task.assigneeId).toBeNull();

 const employeePage=await page.context().newPage();
 await open(employeePage,employee);
 await employeePage.getByLabel('Phòng ban trên bảng').selectOption(sales.id);
 await employeePage.getByRole('button',{name:new RegExp(title)}).click();
 const details=employeePage.getByRole('dialog',{name:title});
 await details.getByRole('button',{name:'Tham gia hỗ trợ'}).click();
 await expect(details.getByText('Nhân viên hỗ trợ · '+support.name)).toBeVisible();
 const employeeToken=await login(employee);
 const changed=await request.post(api+'office/tasks/'+task.id+'/status',{data:{status:'DONE'},headers:{Authorization:'Bearer '+employeeToken}});
 expect(changed.status()).toBe(403);
 const own=copies.find(task=>task.team.departmentId===support.id);
 await apiCall('office/tasks/'+own.id+'/status',{status:'DOING'},'POST',employeeToken);
 expect((await apiCall('office/tasks/'+task.id+'/details',undefined,'GET')).collaborators[0].membership.id).toBe(member.id);
 await apiCall('office/tasks/'+task.id,{title:title+' đã sửa',description:'Nội dung cập nhật',priority:'HIGH',dueAt:task.dueAt},'PUT');
 await apiCall('office/tasks/'+task.id,undefined,'DELETE');
 expect((await apiCall('office/task-board',undefined,'GET')).tasks.some(row=>row.id===task.id)).toBeFalsy();
});
