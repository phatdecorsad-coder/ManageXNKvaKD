const {test,expect}=require('@playwright/test');
const {Workbook}=require('exceljs');

test('weekly schedule opens on its own URL and exports the selected work location',async({page,request})=>{
 const api='http://127.0.0.1:3001/api/';
 const email='browser-ci@example.invalid',password='Browser-CI-password-123';
 const auth=await request.post(api+'auth/login',{data:{email,password}});
 expect(auth.ok()).toBeTruthy();
 const {token}=await auth.json();
 async function post(path,data){
  const response=await request.post(api+path,{data,headers:{Authorization:'Bearer '+token}});
  expect(response.ok(),await response.text()).toBeTruthy();
  return response.json();
 }
 const suffix=Date.now().toString(36);
 const department=await post('office/departments',{code:'WEEK-'+suffix,name:'Bộ phận lịch tuần',active:true});
 const user=await post('users',{email:'schedule-'+suffix+'@example.invalid',password,role:'SALES'});
 const member=await post('office/members',{departmentId:department.id,userId:user.id,employeeCode:'001',employeeName:'Nguyễn Văn Mẫu',approved:true,manager:false,hourlyRate:'32000'});
 const location=await post('office/locations',{departmentId:department.id,code:'VP',name:'Văn phòng',address:'Đồng Nai',active:true});
 const date=new Date(Date.now()+3*86400000+25200000).toISOString().slice(0,10);
 await post('office/quotas',{locationId:location.id,day:date,capacity:3});

 await page.goto('http://127.0.0.1:3000/?office=');
 await page.getByLabel('Email').fill(email);
 await page.getByLabel('Mật khẩu',{exact:true}).fill(password);
 await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();
 const carousel=page.getByRole('region',{name:'Ảnh văn phòng'});
 const logo=require('node:path').join(__dirname,'../public/phat-decors-logo.png');
 for(const caption of ['Ảnh văn phòng A','Ảnh văn phòng B']){
  await carousel.getByRole('button',{name:'Quản lý ảnh'}).click();
  const form=page.getByRole('dialog',{name:'Quản lý ảnh văn phòng'});
  await form.getByLabel('Ảnh trình chiếu').setInputFiles(logo);
  await form.getByLabel('Chú thích ảnh').fill(caption);
  await form.getByRole('button',{name:'Thêm ảnh'}).click();
  await expect(form.getByRole('status').filter({hasText:'Đã thêm ảnh.'})).toBeVisible();
  await form.getByRole('button',{name:'Đóng'}).click();
 }
 await expect(carousel.getByRole('img',{name:'Ảnh văn phòng B'})).toBeVisible();
 await expect(carousel.getByRole('img',{name:'Ảnh văn phòng B'})).toHaveCSS('object-fit','contain');
 await carousel.getByRole('button',{name:'Ảnh trước'}).click();
 await expect(carousel.getByRole('img',{name:'Ảnh văn phòng A'})).toBeVisible();
 const staffAuth=await request.post(api+'auth/login',{data:{email:'schedule-'+suffix+'@example.invalid',password}});
 expect(staffAuth.ok()).toBeTruthy();
 const staffToken=(await staffAuth.json()).token;
 const rejected=await request.post(api+'office/carousel',{data:{},headers:{Authorization:'Bearer '+staffToken}});
 expect(rejected.status()).toBe(403);
 await carousel.getByRole('button',{name:'Quản lý ảnh'}).click();
 const carouselDialog=page.getByRole('dialog',{name:'Quản lý ảnh văn phòng'});
 page.once('dialog',dialog=>dialog.accept());
 await carouselDialog.getByRole('button',{name:'Xóa ảnh 2'}).click();
 await expect(carouselDialog.getByRole('status').filter({hasText:'Đã xóa ảnh.'})).toBeVisible();
 await carouselDialog.getByRole('button',{name:'Đóng'}).click();
 await expect(carousel.getByRole('button',{name:'Ảnh tiếp theo'})).toHaveCount(0);
 await page.getByRole('link',{name:'Lịch làm việc',exact:true}).click();
 await expect(page).toHaveURL(/\?office=schedule$/);
 await expect(page.getByRole('navigation',{name:'Chức năng văn phòng'})).toHaveCount(0);
 await page.goBack();
 await expect(page.getByRole('navigation',{name:'Chức năng văn phòng'})).toBeVisible();
 await page.goForward();
 await expect(page.getByRole('heading',{name:'Lịch làm việc',level:1})).toBeVisible();
 await page.getByRole('combobox',{name:'Phòng ban',exact:true}).selectOption(department.id);
 await page.getByLabel('Ngày xem').fill(date);
 await page.getByRole('button',{name:'Thiết lập hạn mức toàn công ty'}).click();
 const quotaDialog=page.getByRole('dialog',{name:'Thiết lập hạn mức toàn công ty'});
 await quotaDialog.getByLabel('Số chỗ mỗi ngày, mỗi địa điểm').fill('5');
 await quotaDialog.getByRole('button',{name:'Áp dụng cho toàn công ty'}).click();
 await expect(quotaDialog).toHaveCount(0);
 await expect(page.getByRole('status').filter({hasText:/Đã lưu hạn mức cho.*7 ngày/})).toBeVisible();

 await page.getByRole('button',{name:'Đăng ký',exact:true}).nth((new Date(date).getUTCDay()+6)%7).click();
 const dialog=page.getByRole('dialog',{name:'Đăng ký lịch làm việc'});
 await dialog.getByRole('combobox',{name:'Nhân viên'}).selectOption(member.id);
 await dialog.getByLabel('Ghi chú').fill('Kiểm tra lịch dự kiến');
 await dialog.getByRole('button',{name:'Đăng ký 1 ngày'}).click();
 await expect(dialog).toHaveCount(0);
 await expect(page.getByText(/Nguyễn Văn Mẫu · 001/)).toBeVisible();

 await page.getByRole('button',{name:'Xuất Excel lịch đăng ký'}).click();
 const downloading=page.waitForEvent('download');
 await page.getByRole('button',{name:'Tải Excel',exact:true}).click();
 const file=await downloading;
 const book=new Workbook();
 await book.xlsx.readFile(await file.path());
 expect(book.worksheets.map(sheet=>sheet.name)).toEqual(['Tổng hợp','Chi tiết','Số lượng']);
 expect(book.getWorksheet('Chi tiết').getCell('B3').value).toBe('001');
 expect(book.getWorksheet('Chi tiết').getCell('K3').value).toBe(8);
 if(process.env.WEEKLY_SAMPLE_XLSX)await file.saveAs(process.env.WEEKLY_SAMPLE_XLSX);
 await page.setViewportSize({width:390,height:844});
 await expect(page.getByRole('heading',{name:'Lịch làm việc',level:1})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
 await page.getByRole('link',{name:/Quản lý văn phòng/}).click();
 await expect(page.getByRole('navigation',{name:'Chức năng văn phòng'})).toBeVisible();
});
