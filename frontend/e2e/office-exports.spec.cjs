const {test,expect}=require('@playwright/test');
const {readFile}=require('node:fs/promises');
const {Workbook}=require('exceljs');

test('office admin edits attendance, grants one edit and downloads branded attendance and salary files',async({page,request})=>{
 test.setTimeout(75000);
 const api='http://127.0.0.1:3001/api/';
 const email='browser-ci@example.invalid',password='Browser-CI-password-123';
 const runId=Date.now().toString(36);
 const employeeEmail='office-export-'+runId+'@example.invalid';
 const accountantEmail='finance-export-'+runId+'@example.invalid';
 const auth=await request.post(api+'auth/login',{data:{email,password}});
 expect(auth.ok()).toBeTruthy();
 const {token}=await auth.json();
 async function post(path,data,method='POST'){
  const response=await request.fetch(api+path,{method,data,headers:{Authorization:'Bearer '+token}});
  expect(response.ok(),await response.text()).toBeTruthy();
  return response.json();
 }
 const employee=await post('users',{email:employeeEmail,password,role:'SALES'});
 await post('users',{email:accountantEmail,password,role:'ACCOUNTANT'});
 await post('office/company-links',{title:'Hồ sơ '+runId,url:'https://example.invalid/company',viewerIds:[employee.id]});
 const department=await post('office/departments',{code:'E2E-'+runId,name:'Bộ phận xuất phiếu',active:true});
 const member=await post('office/members',{departmentId:department.id,userId:employee.id,employeeCode:'NV-XUAT',employeeName:'Nguyễn Thị Mai',approved:true,manager:false,hourlyRate:'32000'});
 const today=new Date(Date.now()+25200000);
 const month=new Date(Date.UTC(today.getUTCFullYear(),today.getUTCMonth()-1,1)).toISOString().slice(0,7);
 const record=await post('office/attendance/supplement',{
  membershipId:member.id,actualIn:month+'-05T08:00:00+07:00',actualOut:month+'-05T17:00:00+07:00',breakMinutes:60,reason:'Dữ liệu thử',
 });
 async function openOffice(target,emailAddress=email){
  await target.goto('http://127.0.0.1:3000');
  await target.getByLabel('Email').fill(emailAddress);
  await target.getByLabel('Mật khẩu',{exact:true}).fill(password);
  await target.getByRole('button',{name:'Đăng nhập',exact:true}).click();
  await target.getByRole('complementary',{name:'Điều hướng chính'}).getByRole('button',{name:'Quản lý văn phòng',exact:true}).click();
 }
 async function download(button,extension,target=page){
  const completed=target.waitForEvent('download',{timeout:15000});
  await button.click();
  const file=await completed;
  expect(file.suggestedFilename()).toMatch(new RegExp('\\.'+extension+'$'));
  const path=await file.path();
  if(extension==='pdf')expect((await readFile(path)).subarray(0,5).toString()).toBe('%PDF-');
  if(extension==='xlsx'){
   const book=new Workbook();
   await book.xlsx.readFile(path);
   expect(book.getWorksheet(1).getImages()).toHaveLength(1);
   expect(book.getWorksheet(1).getCell('B1').value).toContain('PHAT DECORS');
  }
  if(extension==='docx')expect((await readFile(path)).subarray(0,2).toString()).toBe('PK');
 }
 await openOffice(page);
 const officeNav=page.getByRole('navigation',{name:'Chức năng văn phòng'});
 await officeNav.getByRole('link',{name:'Chấm công',exact:true}).click();
 await page.getByRole('combobox',{name:'Phòng ban',exact:true}).selectOption(department.id);
 await page.getByLabel('Tháng',{exact:true}).fill(month);
 await page.getByRole('button',{name:'Sửa chấm công',exact:true}).click();
 const edit=page.getByRole('dialog',{name:'Sửa chấm công'});
 await edit.getByLabel('Lý do').fill('Admin kiểm tra giờ công');
 await edit.getByRole('button',{name:'Lưu chỉnh sửa'}).click();
 await expect(edit).toHaveCount(0);
 await page.getByRole('button',{name:'Cho phép sửa 1 lần',exact:true}).click();
 const grant=page.getByRole('dialog',{name:'Cho phép nhân viên sửa 1 lần'});
 await grant.getByLabel('Lý do').fill('Sửa giờ thực tế một lần');
 await grant.getByRole('button',{name:'Cấp quyền sửa 1 lần'}).click();
 await expect(page.getByText('Đã cấp 1 lượt sửa')).toBeVisible();

 await page.context().grantPermissions(['geolocation']);
 await page.context().setGeolocation({latitude:10.8,longitude:106.7,accuracy:10});
 const employeePage=await page.context().newPage();
 await employeePage.addInitScript(()=>{
  navigator.mediaDevices.getUserMedia=async()=>{
   const canvas=document.createElement('canvas');
   canvas.width=320;canvas.height=240;
   const context=canvas.getContext('2d');
   const stream=canvas.captureStream();
   function render(){
    if(stream.getVideoTracks()[0].readyState==='ended')return;
    context.fillStyle='#17456d';context.fillRect(0,0,320,240);
    requestAnimationFrame(render);
   }
   render();
   return stream;
  };
 });
 await employeePage.route('https://www.openstreetmap.org/export/embed.html?*',route=>route.fulfill({body:'Bản đồ kiểm thử'}));
 await openOffice(employeePage,employeeEmail);
 await employeePage.getByRole('navigation',{name:'Chức năng văn phòng'}).getByRole('link',{name:'Chấm công',exact:true}).click();
 await employeePage.getByRole('button',{name:'Chấm công bằng camera',exact:true}).click();
 await expect(employeePage.getByText(/Đã lấy GPS.*Ngoài lịch/)).toBeVisible();
 await employeePage.getByLabel('Khai giờ hành chính và ngoài giờ').check();
 await employeePage.getByLabel('Giờ hành chính',{exact:true}).fill('8');
 await employeePage.getByLabel('Giờ ngoài giờ',{exact:true}).fill('2');
 await employeePage.getByLabel('Đơn giá ngoài giờ (VNĐ/giờ)',{exact:true}).fill('50000');
 await expect(employeePage.getByText(/Dự kiến 10 giờ.*Tiền ngoài giờ 100/)).toBeVisible();
 await employeePage.waitForFunction(()=>document.querySelector('video')?.videoWidth===320);
 await page.context().setGeolocation({latitude:10.81,longitude:106.71,accuracy:12});
 await employeePage.getByRole('button',{name:'Chụp ảnh',exact:true}).click();
 await expect(employeePage.getByAltText('Ảnh chấm công xem trước')).toBeVisible();
 await expect(employeePage.getByText(/Giờ chụp \d{2}:\d{2}:\d{2}/)).toBeVisible();
 await expect(employeePage.getByText('10.810000, 106.710000 · ±12 m')).toBeVisible();
 await expect(employeePage.getByTitle('Bản đồ vị trí chấm công')).toHaveAttribute('src',/marker=10\.81%2C106\.71/);
 await employeePage.getByRole('button',{name:'Xem bảng chấm công'}).click();
 await employeePage.getByLabel('Tháng',{exact:true}).fill(month);
 await employeePage.getByRole('button',{name:'Sửa chấm công',exact:true}).click();
 const employeeEdit=employeePage.getByRole('dialog',{name:'Sửa chấm công'});
 await employeeEdit.getByLabel('Lý do').fill('Nhân viên xác nhận giờ thực tế');
 await employeeEdit.getByRole('button',{name:'Lưu chỉnh sửa'}).click();
 await expect(employeeEdit).toHaveCount(0);
 await expect(employeePage.getByRole('button',{name:'Sửa chấm công',exact:true})).toHaveCount(0);
 await employeePage.getByRole('button',{name:'Hồ sơ cá nhân',exact:true}).click();
 await employeePage.getByRole('button',{name:'Chỉnh sửa hồ sơ',exact:true}).click();
 const profileForm=employeePage.getByRole('dialog',{name:'Chỉnh sửa hồ sơ'});
 await employeePage.getByLabel('Giới thiệu bản thân').fill('Hồ sơ kiểm thử');
 await employeePage.getByLabel(/Trang web cá nhân/).fill('https://example.invalid/profile');
 const png=await employeePage.evaluate(()=>{
  const canvas=document.createElement('canvas');
  canvas.width=20;canvas.height=20;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#17456d';ctx.fillRect(0,0,20,20);
  return canvas.toDataURL('image/png').split(',')[1];
 });
 await employeePage.getByLabel('Ảnh đại diện',{exact:true}).setInputFiles({
  name:'avatar.png',mimeType:'image/png',buffer:Buffer.from(png,'base64'),
 });
 await expect(employeePage.getByAltText('Ảnh đại diện xem trước')).toBeVisible();
 await employeePage.getByRole('button',{name:'Lưu hồ sơ',exact:true}).click();
 await expect(employeePage.getByText('Đã lưu hồ sơ.')).toBeVisible();
 await profileForm.getByRole('button',{name:'Đóng',exact:true}).click();
 await employeePage.getByRole('button',{name:'Cập nhật tài khoản ngân hàng',exact:true}).click();
 const bankForm=employeePage.getByRole('dialog',{name:'Cập nhật tài khoản ngân hàng'});
 await expect(bankForm.getByLabel(/Mã BIN/)).toHaveCount(0);
 await bankForm.getByRole('combobox').selectOption({label:'Vietcombank'});
 await employeePage.getByLabel('Số tài khoản',{exact:true}).fill('12345678');
 await employeePage.getByLabel('Chủ tài khoản',{exact:true}).fill('NGUYEN THI MAI');
 await employeePage.getByRole('button',{name:'Lưu thông tin ngân hàng',exact:true}).click();
 await expect(employeePage.getByText('Đã lưu thông tin ngân hàng')).toBeVisible();
 await bankForm.getByRole('button',{name:'Đóng',exact:true}).click();
 await expect(employeePage.getByAltText('Mã VietQR tài khoản ngân hàng')).toBeVisible();
 const qrLink=await employeePage.getByRole('link',{name:'Mở bảng chấm công của nhân viên'}).getAttribute('href');
 expect(new URL(qrLink).searchParams.get('attendance')).toBe(member.id);
 const attendancePage=await page.context().newPage();
 await attendancePage.goto(qrLink);
 await attendancePage.getByLabel('Email').fill(employeeEmail);
 await attendancePage.getByLabel('Mật khẩu',{exact:true}).fill(password);
 await attendancePage.getByRole('button',{name:'Đăng nhập',exact:true}).click();
 await attendancePage.getByLabel('Tháng chấm công').fill(month);
 await expect(attendancePage.getByRole('heading',{name:/Nguyễn Thị Mai/})).toBeVisible();
 await attendancePage.close();
 await page.getByRole('link',{name:/Quản lý văn phòng/}).click();
 const secondDepartment=await post('office/departments',{code:'ZZ-PROFILE-'+runId,name:'Bộ phận phối hợp',active:true});
 await post('office/members',{departmentId:secondDepartment.id,userId:employee.id,employeeCode:'NV-PHOI',employeeName:'Nguyễn Thị Mai',approved:true,manager:false,hourlyRate:'32000'});
 const employeeLogin=await request.post(api+'auth/login',{data:{email:employeeEmail,password}});
 const employeeToken=(await employeeLogin.json()).token;
 const blockedDirectory=await request.get(api+'office/employee-directory',{headers:{Authorization:'Bearer '+employeeToken}});
 expect(blockedDirectory.status()).toBe(403);
 await officeNav.getByRole('link',{name:'Phòng ban và nhân viên',exact:true}).click();
 await expect(page.getByRole('combobox',{name:'Phòng ban',exact:true})).toHaveValue('');
 for(const name of [department.name,secondDepartment.name]){
  const group=page.getByRole('region',{name,exact:true});
  await expect(group.getByRole('img',{name:'Ảnh đại diện của Nguyễn Thị Mai'})).toBeVisible();
  await expect(group.getByText('Hồ sơ kiểm thử',{exact:true})).toBeVisible();
 }
 await page.getByRole('searchbox',{name:'Tìm nhân viên'}).fill('ho so kiem thu');
 await expect(page.getByRole('region',{name:secondDepartment.name,exact:true})).toBeVisible();

 await page.getByRole('combobox',{name:'Phòng ban',exact:true}).selectOption(department.id);
 await page.getByRole('button',{name:'Nguyễn Thị Mai',exact:true}).click();
 const profileDialog=page.getByRole('dialog',{name:'Nguyễn Thị Mai'});
 await expect(profileDialog.getByText('Hồ sơ kiểm thử')).toBeVisible();
 await profileDialog.getByRole('button',{name:'Phóng to ảnh đại diện'}).click();
 await expect(profileDialog.getByRole('button',{name:'Thu nhỏ ảnh đại diện'})).toBeVisible();
 await profileDialog.getByRole('button',{name:'Đóng',exact:true}).click();
 await page.getByRole('link',{name:/Quản lý văn phòng/}).click();
 await officeNav.getByRole('link',{name:'Chấm công',exact:true}).click();
 await page.getByLabel('Tháng',{exact:true}).fill(month);
 await employeePage.getByRole('button',{name:'Giấy tờ công ty',exact:true}).click();
 await expect(employeePage.getByRole('link',{name:'Hồ sơ '+runId})).toHaveAttribute('href','https://example.invalid/company');
 await employeePage.close();
 await post('office/attendance/'+record.id+'/approve',{approved:true,reason:'Duyệt dữ liệu thử'});
 await page.getByRole('button',{name:'Làm mới / thử lại'}).click();
 for(const extension of ['xlsx','docx','pdf']){
  await download(page.getByRole('button',{name:'Xuất phiếu chấm công '+extension.toUpperCase()}),extension);
 }
 await page.getByRole('link',{name:/Quản lý văn phòng/}).click();
 await officeNav.getByRole('link',{name:'Tiền lương',exact:true}).click();
 await page.getByLabel('Kỳ lương',{exact:true}).fill(month);
 for(const extension of ['xlsx','pdf']){
  await download(page.getByRole('button',{name:'Phiếu tạm tính '+extension.toUpperCase(),exact:true}),extension);
 }
 await post('office/departments/'+department.id+'/payroll/finalize',{month});
 await page.getByRole('button',{name:'Làm mới / thử lại'}).click();
 await page.getByLabel('Năm lương').fill(month.slice(0,4));
 for(const extension of ['xlsx','pdf']){
  await download(page.getByRole('button',{name:'Phiếu tháng '+extension.toUpperCase(),exact:true}),extension);
  await download(page.getByRole('button',{name:'Xuất phiếu lương năm '+extension.toUpperCase(),exact:true}),extension);
 }
 const accountingPage=await page.context().newPage();
 await openOffice(accountingPage,accountantEmail);
 const accountingNav=accountingPage.getByRole('navigation',{name:'Chức năng văn phòng'});
 await accountingNav.getByRole('link',{name:'Chấm công',exact:true}).click();
 await accountingPage.getByLabel('Tháng báo cáo').fill(month);
 await accountingPage.getByRole('button',{name:'Xem tất cả',exact:true}).click();
 await expect(accountingPage.getByRole('region',{name:'Dữ liệu toàn công ty'})).toBeVisible();
 await download(accountingPage.getByRole('button',{name:'Chấm công tháng XLSX',exact:true}),'xlsx',accountingPage);
 await accountingPage.getByRole('link',{name:/Quản lý văn phòng/}).click();
 await accountingNav.getByRole('link',{name:'Tiền lương',exact:true}).click();
 await accountingPage.getByLabel('Năm báo cáo').fill(month.slice(0,4));
 await accountingPage.getByRole('button',{name:'Xem tất cả theo năm',exact:true}).click();
 await expect(accountingPage.getByRole('region',{name:'Dữ liệu toàn công ty'})).toBeVisible();
 await download(accountingPage.getByRole('button',{name:'Lương năm XLSX',exact:true}),'xlsx',accountingPage);
 await accountingPage.getByRole('button',{name:'Giấy tờ công ty',exact:true}).click();
 await expect(accountingPage.getByText('Chưa có liên kết được cấp quyền xem.')).toBeVisible();
 await accountingPage.close();
});
