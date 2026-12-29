const {test,expect}=require('@playwright/test');

test('admin sets departments while creating an account and adds another later',async({page,request})=>{
 const api='http://127.0.0.1:3001/api/';
 const admin='browser-ci@example.invalid',password='Browser-CI-password-123';
 const suffix=Date.now().toString(36),email='multi-ui-'+suffix+'@example.invalid';
 const auth=await request.post(api+'auth/login',{data:{email:admin,password}});
 expect(auth.ok()).toBeTruthy();
 const {token}=await auth.json();
 const departments=[];
 for(const letter of ['A','B','C']){
  const response=await request.post(api+'office/departments',{
   data:{code:'MULTI-'+letter+'-'+suffix,name:'Phòng '+letter+' '+suffix,active:true},headers:{Authorization:'Bearer '+token},
  });
  expect(response.ok()).toBeTruthy();
  departments.push(await response.json());
 }
 await page.goto('http://127.0.0.1:3000/');
 await page.getByLabel('Email').fill(admin);
 await page.getByLabel('Mật khẩu',{exact:true}).fill(password);
 await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();
 await page.getByRole('button',{name:'Tài khoản',exact:true}).click();
 await page.getByRole('button',{name:'+ Thêm tài khoản',exact:true}).click();
 const create=page.getByRole('dialog',{name:'Thêm tài khoản'});
 await create.getByLabel('Email',{exact:true}).fill(email);
 await create.getByLabel('Mật khẩu ban đầu').fill(password);
 await create.getByLabel('Nhập lại mật khẩu').fill(password);
 await expect(create.getByRole('button',{name:'Tạo tài khoản',exact:true})).toBeDisabled();
 await create.getByRole('checkbox',{name:'Kinh doanh',exact:true}).check();
 await create.getByRole('checkbox',{name:'Kho',exact:true}).check();
 for(let i=0;i<2;i++){
  await create.getByRole('button',{name:'+ Thêm phòng ban',exact:true}).click();
  const assignment=create.getByRole('group',{name:'Phòng ban '+(i+1),exact:true});
  await assignment.getByRole('combobox',{name:/^Chọn phòng ban/}).selectOption(departments[i].id);
  await assignment.getByLabel('Mã nhân viên').fill('001');
  await assignment.getByLabel('Họ tên').fill('Nhân viên nhiều phòng');
  await assignment.getByRole('combobox',{name:/Vai trò tại phòng ban/}).selectOption(i===0?'manager':'employee');
 }
 await create.getByRole('button',{name:'Tạo tài khoản',exact:true}).click();
 await expect(create).toHaveCount(0);
 const row=page.getByRole('row').filter({hasText:email});
 await expect(row.getByRole('button',{name:/Vai trò hệ thống/})).toHaveText(/Kho · Kinh doanh/);
 await row.getByRole('button',{name:'Liên kết phòng ban'}).click();
 const editor=page.getByRole('dialog',{name:'Phòng ban · '+email});
 await expect(editor.getByText(departments[0].name+' · Quản lý', {exact:false})).toBeVisible();
 await expect(editor.getByText(departments[1].name+' · Nhân viên', {exact:false})).toBeVisible();
 await editor.getByRole('button',{name:'+ Thêm phòng ban',exact:true}).click();
 await editor.getByRole('combobox',{name:/^Chọn phòng ban/}).selectOption(departments[2].id);
 await editor.getByLabel('Mã nhân viên').fill('001');
 await editor.getByLabel('Họ tên').fill('Nhân viên nhiều phòng');
 await editor.getByRole('button',{name:'Lưu liên kết',exact:true}).click();
 await expect(editor.getByText(departments[2].name+' · Nhân viên',{exact:false})).toBeVisible();
});
