const {test,expect}=require('@playwright/test');
test('admin can add, cancel and remove system roles without changing the account status',async({page,request})=>{
 const api='http://127.0.0.1:3001/api/';
 const password='Browser-CI-password-123',admin='browser-ci@example.invalid';
 const email='roles-ui-'+Date.now().toString(36)+'@example.invalid';
 const login=await request.post(api+'auth/login',{data:{email:admin,password}});
 const {token}=await login.json();
 const created=await request.post(api+'users',{
  headers:{Authorization:'Bearer '+token},data:{email,password,role:'WAREHOUSE'},
 });
 expect(created.ok()).toBeTruthy();
 await page.goto('http://127.0.0.1:3000/');
 async function signIn(account){
  await page.getByLabel('Email',{exact:true}).fill(account);
  await page.getByLabel('Mật khẩu',{exact:true}).fill(password);
  await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();
 }
 await signIn(admin);
 await page.getByRole('button',{name:'Tài khoản',exact:true}).click();
 const row=page.getByRole('row').filter({hasText:email});
 const edit=row.getByRole('button',{name:/Vai trò hệ thống/});
 const dialog=page.getByRole('dialog',{name:'Vai trò hệ thống'});
 const save=dialog.getByRole('button',{name:'Lưu vai trò',exact:true});
 const box=name=>dialog.getByRole('checkbox',{name,exact:true});
 await edit.click();
 await expect(box('Kho')).toBeChecked();
 await box('Kho').uncheck();
 await expect(save).toBeDisabled();
 await box('Kinh doanh').check();
 await dialog.getByRole('button',{name:'Hủy',exact:true}).click();
 await expect(edit).toHaveText(/^Kho/);
 await edit.click();
 await expect(box('Kho')).toBeChecked();
 await box('Kinh doanh').check();
 await save.click();
 await expect(dialog).toHaveCount(0);
 await expect(edit).toHaveText(/Kho · Kinh doanh/);
 await page.getByRole('button',{name:'Đăng xuất',exact:true}).click();
 await signIn(email);
 await expect(page.getByRole('button',{name:'Hồ sơ cá nhân'})).toContainText('Nhân viên kho · Kinh doanh');
 await expect(page.getByRole('button',{name:/Đơn gần đây · Bán hàng nội địa/})).toBeVisible();
 await expect(page.getByRole('button',{name:/^Kho hàng/})).toBeVisible();
 await page.getByRole('button',{name:'Bán hàng nội địa',exact:true}).click();
 await expect(page.getByRole('button',{name:'+ Lập đơn hàng'})).toBeVisible();
 await page.getByRole('button',{name:'Đăng xuất',exact:true}).click();
 await signIn(admin);
 await page.getByRole('button',{name:'Tài khoản',exact:true}).click();
 await edit.click();
 await box('Kho').uncheck();
 await save.click();
 await expect(edit).toHaveText(/^Kinh doanh/);
 await expect(row.getByRole('button',{name:'Khóa',exact:true})).toBeVisible();
});
