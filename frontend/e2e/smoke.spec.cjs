const {test,expect}=require('@playwright/test');
test('admin desktop navigation, catalog creation and export',async({page})=>{
 await page.goto('http://127.0.0.1:3000');
 await page.getByLabel('Email').fill('browser-ci@example.invalid');
 await page.getByLabel('Mật khẩu',{exact:true}).fill('Browser-CI-password-123');
 await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Tổng quan kinh doanh'})).toBeVisible();
 const nav=page.getByRole('complementary',{name:'Điều hướng chính'});
 const menus=['Hàng hóa','Nhà cung cấp','Khách hàng','Nhập khẩu','Xuất khẩu','Bán hàng nội địa','Logistics','Thuế NK','Giá vốn','Vận chuyển','Chứng từ','Nhập xuất kho','Tồn kho','Phải trả','Phải thu','Chi phí vận hành','Lợi nhuận','Quỹ tiền và ngân hàng','Khóa kỳ kế toán','Cài đặt','Tài khoản','Nhật ký','Đổi mật khẩu','Hướng dẫn'];
 for(const name of menus){await nav.getByRole('button',{name,exact:true}).click();await expect(page.getByRole('heading',{name,exact:true,level:1})).toBeVisible();}
 await nav.getByRole('button',{name:'Hàng hóa',exact:true}).click();
 await page.getByRole('button',{name:'+ Thêm hàng hóa',exact:true}).click();
 await page.getByLabel('SKU',{exact:true}).fill('BROWSER-CI-01');
 await page.getByLabel('Tên hàng',{exact:true}).fill('Browser test product');
 await page.getByRole('button',{name:'Lưu hàng hóa'}).click();
 await expect(page.getByRole('cell',{name:'BROWSER-CI-01',exact:true})).toBeVisible();
 const download=page.waitForEvent('download');
 await page.getByRole('button',{name:'Xuất Excel danh mục'}).click();
 expect((await download).suggestedFilename()).toMatch(/\.xlsx$/);
 await page.getByRole('button',{name:'Giao diện tối'}).click();
 await expect(page.locator('.shell')).toHaveClass(/dark/);
 await page.getByRole('button',{name:'Giao diện sáng'}).click();
 await page.getByRole('button',{name:'Đăng xuất'}).click();
 await expect(page.getByRole('button',{name:'Đăng nhập',exact:true})).toBeVisible();
});
test('mobile navigation',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto('http://127.0.0.1:3000');
 await page.getByLabel('Email').fill('browser-ci@example.invalid');
 await page.getByLabel('Mật khẩu',{exact:true}).fill('Browser-CI-password-123');
 await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Tổng quan kinh doanh'})).toBeVisible();
 await page.getByRole('button',{name:'Menu',exact:true}).click();
 await page.getByRole('complementary',{name:'Điều hướng chính'}).getByRole('button',{name:'Hàng hóa',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Hàng hóa',exact:true,level:1})).toBeVisible();
 await expect(page.getByRole('button',{name:'Menu',exact:true})).toHaveAttribute('aria-expanded','false');
});
