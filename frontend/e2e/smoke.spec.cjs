const {test,expect}=require('@playwright/test');
test('admin desktop navigation, catalog creation and export',async({page})=>{
 await page.goto('http://127.0.0.1:3000');
 await page.getByLabel('Email').fill('browser-ci@example.invalid');
 await page.getByLabel('Mật khẩu',{exact:true}).fill('Browser-CI-password-123');
 await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Tổng quan kinh doanh'})).toBeVisible();
 await expect(page.getByRole('heading',{name:'Mua hàng đã hoàn tất trong tháng'})).toBeVisible();
 await expect(page.getByRole('button',{name:/Giá trị nhập khẩu/})).toContainText('0 đ');
 const finance=page.getByRole('region',{name:'Tổng quan tài chính'});
 await expect(finance.getByRole('heading',{name:'Thu chi theo tháng'})).toBeVisible();
 await finance.getByRole('button',{name:'Năm nay',exact:true}).click();
 await expect(finance.getByRole('button',{name:'Năm nay',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(finance.getByRole('heading',{name:'Số dư theo thời gian'})).toBeVisible();
 await finance.getByRole('button',{name:'Tùy chỉnh',exact:true}).click();
 await expect(finance.getByLabel('Từ tháng')).toBeVisible();
 const quickSearch=page.getByRole('combobox',{name:'Tìm phân hệ'});
 await quickSearch.fill('nha cung cap');
 await expect(page.getByRole('option',{name:/Nhà cung cấp/})).toBeVisible();
 await quickSearch.press('Enter');
 await expect(page.getByRole('heading',{name:'Nhà cung cấp',exact:true,level:1})).toBeVisible();
 await quickSearch.fill('cham cong');
 await expect(page.getByRole('option',{name:/Quản lý văn phòng/})).toBeVisible();
 await quickSearch.press('Escape');
 await expect(quickSearch).toHaveAttribute('aria-expanded','false');
 const nav=page.getByRole('complementary',{name:'Điều hướng chính'});
 const menus=['Hàng hóa','Nhà cung cấp','Khách hàng','Nhập khẩu','Xuất khẩu','Bán hàng nội địa','Logistics','Thuế NK','Giá vốn','Vận chuyển','Chứng từ','Nhập xuất kho','Tồn kho','Phải trả','Phải thu','Chi phí vận hành','Lợi nhuận','Quỹ tiền và ngân hàng','Khóa kỳ kế toán','Cài đặt','Tài khoản','Nhật ký','Đổi mật khẩu','Hướng dẫn'];
 for(const name of menus){await nav.getByRole('button',{name,exact:true}).click();await expect(page.getByRole('heading',{name,exact:true,level:1})).toBeVisible();}
 await expect(nav).toHaveCSS('background-image',/solar-login\.webp/);
 await nav.getByRole('button',{name:'Cài đặt',exact:true}).click();
 const png=await page.evaluate(()=>{
  const canvas=document.createElement('canvas');
  canvas.width=16;canvas.height=16;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#34567b';ctx.fillRect(0,0,16,16);
  return canvas.toDataURL('image/png').split(',')[1];
 });
 await page.getByLabel('Tải ảnh nền PNG/JPEG').setInputFiles({
  name:'watermark.png',mimeType:'image/png',buffer:Buffer.from(png,'base64'),
 });
 await expect(page.getByAltText('Ảnh nền xem trước')).toBeVisible();
 await page.getByRole('button',{name:'Lưu ảnh nền',exact:true}).click();
 await expect(nav).toHaveCSS('background-image',/data:image\/jpeg/);
 await page.getByRole('button',{name:'Dùng ảnh mặc định',exact:true}).click();
 await page.getByRole('button',{name:'Lưu ảnh nền',exact:true}).click();
 await expect(nav).toHaveCSS('background-image',/solar-login\.webp/);
 await nav.getByRole('button',{name:'Hàng hóa',exact:true}).click();
 await page.getByRole('button',{name:'+ Thêm hàng hóa',exact:true}).click();
 await page.getByLabel('SKU',{exact:true}).fill('BROWSER-CI-01');
 await page.getByLabel('Tên hàng',{exact:true}).fill('Browser test product');
 await page.getByRole('button',{name:'Lưu hàng hóa'}).click();
 await expect(page.locator('.action-feedback.success')).toContainText('Thành công');
 await expect(page.getByRole('cell',{name:'BROWSER-CI-01',exact:true})).toBeVisible();
 const download=page.waitForEvent('download');
 await page.getByRole('button',{name:'Xuất Excel danh mục'}).click();
 expect((await download).suggestedFilename()).toMatch(/\.xlsx$/);
 await expect(page.locator('.shell')).toHaveClass(/dark/);
 await page.getByRole('button',{name:'Giao diện sáng'}).click();
 await expect(page.locator('.shell')).not.toHaveClass(/dark/);
 await page.getByRole('button',{name:'Giao diện tối'}).click();
 await expect(page.locator('.shell')).toHaveClass(/dark/);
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
 await expect(page.getByRole('combobox',{name:'Tìm phân hệ'})).toBeVisible();
 await page.getByRole('button',{name:'Menu',exact:true}).click();
 await page.getByRole('complementary',{name:'Điều hướng chính'}).getByRole('button',{name:'Hàng hóa',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Hàng hóa',exact:true,level:1})).toBeVisible();
 await expect(page.getByRole('button',{name:'Menu',exact:true})).toHaveAttribute('aria-expanded','false');
 for(const viewport of [{width:390,height:844},{width:1024,height:768}]){
  await page.setViewportSize(viewport);
  const bottom=page.getByRole('navigation',{name:'Điều hướng điện thoại và máy tính bảng'});
  const camera=bottom.getByRole('button',{name:'Mở chấm công'});
  await expect(camera).toBeVisible();
  const box=await camera.boundingBox();
  expect(Math.abs(box.x+box.width/2-viewport.width/2)).toBeLessThan(3);
  await camera.click();
  await expect(page).toHaveURL(/\?office=attendance$/);
  await expect(page.getByRole('heading',{name:'Chấm công',level:1})).toBeVisible();
  await expect(page.getByRole('navigation',{name:'Chức năng văn phòng'})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Chấm công tháng PDF',exact:true})).toBeVisible();
  await bottom.getByRole('button',{name:'Tổng quan',exact:true}).click();
 }
});

test('order tax and charges appear in the order, quote and Excel', async ({page, request}) => {
 const api='http://127.0.0.1:3001/api/';
 const email='browser-ci@example.invalid', password='Browser-CI-password-123';
 const auth=await request.post(api+'auth/login',{data:{email,password}});
 expect(auth.ok()).toBeTruthy();
 const {token}=await auth.json();
 async function create(path,data){
  const response=await request.post(api+path,{data,headers:{Authorization:'Bearer '+token}});
  expect(response.ok()).toBeTruthy();
  return response.json();
 }
 const product=await create('products',{sku:'BROWSER-TAX',name:'Sản phẩm kiểm thử thuế'});
 const partner=await create('partners',{code:'BROWSER-TAX',name:'Khách kiểm thử thuế',customer:true});
 await create('orders',{
  code:'BROWSER-TAX',direction:'DOMESTIC',partnerId:partner.id,currency:'VND',exchangeRate:'1',
  lines:[{productId:product.id,quantity:'2',unitPrice:'500',discountVnd:'50'}],
 });
 await page.goto('http://127.0.0.1:3000');
 await page.getByLabel('Email').fill(email);
 await page.getByLabel('Mật khẩu',{exact:true}).fill(password);
 await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();
 await page.getByRole('complementary',{name:'Điều hướng chính'}).getByRole('button',{name:'Bán hàng nội địa',exact:true}).click();
 const actions=page.getByLabel('Thao tác với đơn BROWSER-TAX');
 await actions.click();
 await page.getByRole('button',{name:'Thuế và khoản cộng',exact:true}).click();
 await page.getByLabel('Thuế suất (%)').fill('10');
 await page.getByLabel('Ghi chú thuế').fill('Thuế trên hóa đơn');
 for(const [i,name,amount] of [[1,'Đóng gói','25'],[2,'Dịch vụ','25']]){
  await page.getByRole('button',{name:'+ Thêm khoản cộng',exact:true}).click();
  const group=page.getByRole('group',{name:'Khoản cộng '+i,exact:true});
  await group.getByLabel('Tên khoản cộng').fill(name);
  await group.getByLabel('Số tiền (VNĐ)').fill(amount);
 }
 await page.getByRole('button',{name:'Lưu tài chính'}).click();
 await expect(page.getByText('1.100 đ',{exact:true}).first()).toBeVisible();
 await actions.click();
 await expect(page.getByRole('button',{name:'Đóng thông báo thao tác'})).toBeHidden({timeout:7000});
 const orderPopupPromise=page.waitForEvent('popup');
 await page.getByRole('button',{name:'In đơn / PDF',exact:true}).click();
 const orderPopup=await orderPopupPromise;
 await expect(orderPopup.getByRole('heading',{name:'ĐƠN BÁN HÀNG',exact:true})).toBeVisible();
 await expect(orderPopup.getByText('Tổng thanh toán: 1.100 đ',{exact:true})).toBeVisible();
 await expect(orderPopup.getByText(/Thuế trên hóa đơn/)).toBeVisible();
 await orderPopup.close();
 await actions.click();
 await page.getByRole('button',{name:'In báo giá',exact:true}).click();
 const quote=page.getByRole('dialog',{name:'Báo giá điện năng lượng mặt trời'});
 const quotePopupPromise=page.waitForEvent('popup');
 await quote.getByRole('button',{name:'In / Lưu PDF',exact:true}).click();
 const quotePopup=await quotePopupPromise;
 await expect(quotePopup.getByText('BÁO GIÁ HỆ THỐNG ĐIỆN NĂNG LƯỢNG MẶT TRỜI',{exact:true})).toBeVisible();
 await expect(quotePopup.getByText('1.100 đ',{exact:true})).toBeVisible();
 await expect(quotePopup.getByText(/Thuế trên hóa đơn/)).toBeVisible();
 await expect(quotePopup.getByText(/Đóng gói.*Dịch vụ/)).toBeVisible();
 await quotePopup.close();
 await quote.getByRole('button',{name:'Đóng',exact:true}).click();
 const downloadPromise=page.waitForEvent('download');
 await page.getByRole('button',{name:'Xuất Excel',exact:true}).click();
 const download=await downloadPromise;
 const {Workbook}=require('exceljs');
 const workbook=new Workbook();
 await workbook.xlsx.readFile(await download.path());
 const rows=[];
 workbook.getWorksheet(1).eachRow(row=>rows.push(row.values));
 expect(rows).toContainEqual(expect.arrayContaining(['BROWSER-TAX','Tổng thanh toán','1100']));
 expect(rows).toContainEqual(expect.arrayContaining(['BROWSER-TAX','Thuế đơn hàng (10%)','100','Thuế trên hóa đơn']));
});

test('admin removes a logistics fee before deleting an export draft',async({page,request})=>{
 const api='http://127.0.0.1:3001/api/';
 const email='browser-ci@example.invalid',password='Browser-CI-password-123';
 const auth=await request.post(api+'auth/login',{data:{email,password}});
 expect(auth.ok()).toBeTruthy();
 const {token}=await auth.json();
 async function create(path,data){
  const response=await request.post(api+path,{data,headers:{Authorization:'Bearer '+token}});
  expect(response.ok()).toBeTruthy();
  return response.json();
 }
 const product=await create('products',{sku:'BROWSER-DELETE',name:'Sản phẩm kiểm thử xóa đơn'});
 const partner=await create('partners',{code:'BROWSER-DELETE',name:'Khách kiểm thử xóa đơn',customer:true});
 const order=await create('orders',{code:'BROWSER-DELETE',direction:'EXPORT',partnerId:partner.id,currency:'VND',exchangeRate:'1',
  lines:[{productId:product.id,quantity:'2',unitPrice:'500'}]});
 await create('logistics',{orderId:order.id,date:new Date().toISOString(),description:'Phí thử nghiệm',amountVnd:'500'});
 await page.goto('http://127.0.0.1:3000');
 await page.getByLabel('Email').fill(email);
 await page.getByLabel('Mật khẩu',{exact:true}).fill(password);
 await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();
 await page.getByRole('button',{name:'Logistics',exact:true}).click();
 await page.getByLabel('Loại đơn').selectOption('EXPORT');
 await page.getByLabel('Đơn hàng').selectOption(order.id);
 await expect(page.getByRole('cell',{name:'Phí thử nghiệm'})).toBeVisible();
 page.once('dialog',dialog=>dialog.accept());
 await page.getByRole('button',{name:'Xóa chi phí',exact:true}).click();
 await expect(page.getByRole('cell',{name:'Phí thử nghiệm'})).toHaveCount(0);
 await page.getByRole('button',{name:'Xuất khẩu',exact:true}).click();
 const actions=page.getByLabel('Thao tác với đơn BROWSER-DELETE');
 await actions.click();
 page.once('dialog',dialog=>dialog.dismiss());
 await page.getByRole('button',{name:'Xóa đơn nháp',exact:true}).click();
 await expect(page.getByRole('cell',{name:'BROWSER-DELETE',exact:true})).toBeVisible();
 await actions.click();
 page.once('dialog',dialog=>dialog.accept());
 await page.getByRole('button',{name:'Xóa đơn nháp',exact:true}).click();
 await expect(page.getByRole('cell',{name:'BROWSER-DELETE',exact:true})).toHaveCount(0);
});

test('solar sign-in keeps account actions accessible on mobile',async({page})=>{
 await page.setViewportSize({width:390,height:750});
 await page.goto('http://127.0.0.1:3000');
 await expect(page.getByRole('img',{name:'PHAT DECORS'})).toBeVisible();
 expect((await page.request.get('http://127.0.0.1:3000/solar-login.webp')).ok()).toBeTruthy();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
 const password=page.getByLabel('Mật khẩu',{exact:true});
 await page.getByRole('button',{name:'Hiện mật khẩu'}).click();
 await expect(password).toHaveAttribute('type','text');
 await page.getByRole('button',{name:'Ẩn mật khẩu'}).click();
 await expect(password).toHaveAttribute('type','password');
 await page.getByRole('button',{name:'Quên mật khẩu?'}).click();
 await expect(page.getByRole('heading',{name:'Khôi phục tài khoản'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Gửi yêu cầu'})).toBeVisible();
 await page.getByRole('button',{name:'Quay lại đăng nhập'}).click();
 await page.getByRole('button',{name:'Đăng ký tài khoản'}).click();
 await expect(page.getByLabel('Xác nhận mật khẩu mới')).toBeVisible();
});

test('warehouse slip uses posted stock and allows admin to save a template',async({page,request})=>{
 const api='http://127.0.0.1:3001/api/';
 const email='browser-ci@example.invalid',password='Browser-CI-password-123';
 const login=await request.post(api+'auth/login',{data:{email,password}});
 const {token}=await login.json();
 async function write(path,data){
  const response=await request.post(api+path,{data,headers:{Authorization:'Bearer '+token}});
  expect(response.ok(),await response.text()).toBeTruthy();
  return response.json();
 }
 const warehouse=await write('warehouses',{code:'SLIP-CI',name:'Kho phiếu kiểm thử'});
 const one=await write('products',{sku:'SLIP-CI-1',name:'Thiết bị A',unit:'Bộ',origin:'Việt Nam'});
 const two=await write('products',{sku:'SLIP-CI-2',name:'Thiết bị B',unit:'Mét'});
 for(const [i,product] of [one,two].entries())await write('inventory',{
  reference:'SLIP-IN-'+(i+1),warehouseId:warehouse.id,productId:product.id,direction:'IN',quantity:String(i+1),unitCost:'100',
 });
 await page.goto('http://127.0.0.1:3000');
 await page.getByLabel('Email').fill(email);
 await page.getByLabel('Mật khẩu',{exact:true}).fill(password);
 await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();
 await page.getByRole('button',{name:'Nhập xuất kho',exact:true}).click();
 await page.getByRole('combobox',{name:'Kho',exact:true}).selectOption(warehouse.id);
 await page.getByRole('checkbox',{name:'Chọn phiếu SLIP-IN-1'}).check();
 await page.getByRole('checkbox',{name:'Chọn phiếu SLIP-IN-2'}).check();
 await page.getByRole('button',{name:'In các dòng đã chọn (2)'}).click();
 const preview=page.getByRole('dialog',{name:'Phiếu kho · Xem trước'});
 const paper=preview.getByRole('region',{name:'Nội dung phiếu kho'});
 await expect(paper.getByRole('cell',{name:/Thiết bị A/})).toBeVisible();
 await expect(paper.getByRole('cell',{name:/Thiết bị B/})).toBeVisible();
 await preview.getByText('Thiết kế mẫu nhập kho',{exact:true}).click();
 await preview.getByLabel('Tiêu đề',{exact:true}).fill('PHIẾU KIỂM THỬ');
 await preview.getByRole('button',{name:'Lưu mẫu phiếu',exact:true}).click();
 await expect(paper.getByRole('heading',{name:'PHIẾU KIỂM THỬ'})).toBeVisible();
 await expect(preview.getByText('Đã lưu thiết kế mẫu phiếu.')).toBeVisible();
 await preview.getByRole('button',{name:'Đóng',exact:true}).click();
 await page.getByRole('button',{name:'In phiếu / PDF',exact:true}).first().click();
 await expect(page.getByRole('heading',{name:'PHIẾU KIỂM THỬ'})).toBeVisible();
});

test('admin edits a quotation and exports the original workbook layout',async({page,request})=>{
 const {Workbook}=require('exceljs');
 const api='http://127.0.0.1:3001/api/';
 const email='browser-ci@example.invalid',password='Browser-CI-password-123';
 const login=await request.post(api+'auth/login',{data:{email,password}});
 expect(login.ok()).toBeTruthy();
 const {token}=await login.json();
 async function write(path,data,method='POST'){
  const response=await request.fetch(api+path,{method,data,headers:{Authorization:'Bearer '+token}});
  expect(response.ok(),await response.text()).toBeTruthy();
  return response.json();
 }
 const product=await write('products',{sku:'BG-CI-01',name:'Thiết bị điện mặt trời',unit:'Bộ'});
 const partner=await write('partners',{code:'BG-CI-P',name:'Khách báo giá test',supplier:false,customer:true});
 const order=await write('orders',{code:'BG-CI',direction:'DOMESTIC',partnerId:partner.id,currency:'VND',exchangeRate:'1',
  lines:Array.from({length:17},()=>({productId:product.id,quantity:'2',unitPrice:'100000',discountVnd:'10000'})),
 });
 await write('orders/'+order.id+'/financials',{orderTaxRate:'10',otherCharges:[{name:'Giao hàng',amountVnd:'10000'}]},'PUT');
 await page.goto('http://127.0.0.1:3000');
 await page.getByLabel('Email').fill(email);
 await page.getByLabel('Mật khẩu',{exact:true}).fill(password);
 await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();
 await page.getByRole('button',{name:'Bán hàng nội địa',exact:true}).click();
 const row=page.getByRole('row',{name:/BG-CI.*Khách báo giá test/});
 await row.getByLabel('Thao tác với đơn BG-CI',{exact:true}).click();
 await row.getByRole('button',{name:'In báo giá'}).click();
 const dialog=page.getByRole('dialog',{name:'Báo giá điện năng lượng mặt trời'});
 await dialog.getByLabel('Người báo giá',{exact:true}).fill('Nhân viên kiểm thử');
 await dialog.getByRole('button',{name:'Lưu dữ liệu báo giá'}).click();
 await expect(dialog.getByText('Đã lưu dữ liệu báo giá.')).toBeVisible();
 const downloading=page.waitForEvent('download',{timeout:12000});
 await dialog.getByRole('button',{name:'Tải báo giá Excel'}).click();
 const download=await downloading;
 expect(download.suggestedFilename()).toBe('Bao-gia-BG-CI.xlsx');
 const book=new Workbook();
 await book.xlsx.readFile(await download.path());
 expect(book.worksheets.map(sheet=>sheet.name)).toEqual(['Báo giá']);
 const sheet=book.worksheets[0];
 expect(sheet.getCell('H12').value).toBe('Nhân viên kiểm thử');
 expect(sheet.getCell('B34').value).toBe('BG-CI-01');
 expect(sheet.getCell('I41').value).toBe(3564000);
 expect(sheet.pageSetup.printArea).toBe('A1:I53');
 expect(sheet.getImages()).toHaveLength(1);
 const opened=page.waitForEvent('popup');
 await dialog.getByRole('button',{name:'In / Lưu PDF'}).click();
 const popup=await opened;
 await expect(popup.getByText('Nhân viên kiểm thử',{exact:true})).toBeVisible();
 await popup.evaluate(()=>document.fonts.ready.then(()=>true));
 await expect(popup.locator('body')).toHaveCSS('font-family',/Times New Roman.*Liberation Serif/);
 await expect(popup.locator('.items tbody tr').first().locator('td').last()).toHaveCSS('white-space','nowrap');
 await expect(popup.locator('.money tr').last().locator('td')).toHaveText('3.564.000 đ');
 const pdf=await popup.pdf({preferCSSPageSize:true,printBackground:true});
 expect(pdf.subarray(0,5).toString()).toBe('%PDF-');
 await popup.close();

});

test('order entry pulls the correct catalog price and recomputes exchange rates',async({page})=>{
 await page.goto('http://127.0.0.1:3000');
 await page.getByLabel('Email').fill('browser-ci@example.invalid');
 await page.getByLabel('Mật khẩu',{exact:true}).fill('Browser-CI-password-123');
 await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();
 const nav=page.getByRole('complementary',{name:'Điều hướng chính'});
 await nav.getByRole('button',{name:'Hàng hóa',exact:true}).click();
 await page.getByRole('button',{name:'+ Thêm hàng hóa'}).click();
 await page.getByLabel('SKU',{exact:true}).fill('CI-LINK-GIA');
 await page.getByLabel('Tên hàng',{exact:true}).fill('Hàng kiểm thử giá');
 await page.getByLabel('Giá nhập (VND, chưa VAT)').fill('1.000');
 await page.getByLabel('Giá bán (VND, chưa VAT)').fill('2.500');
 await page.getByRole('button',{name:'Lưu hàng hóa'}).click();
 await expect(page.getByRole('cell',{name:'CI-LINK-GIA',exact:true})).toBeVisible();
 for(const [menu,price,label] of [['Nhập khẩu',1000,'Giá nhập'],['Xuất khẩu',2500,'Giá bán'],['Nhập nội địa',1000,'Giá nhập'],['Bán hàng nội địa',2500,'Giá bán']]){
  await nav.getByRole('button',{name:menu,exact:true}).click();
  await page.getByRole('button',{name:'+ Lập đơn hàng',exact:true}).click();
  await page.getByRole('combobox',{name:'Hàng hóa dòng 1'}).selectOption({label:'CI-LINK-GIA · Hàng kiểm thử giá'});
  const unit=page.getByRole('spinbutton',{name:/^Đơn giá/});
  await expect(unit).toHaveAccessibleName('Đơn giá (VND)');
  await expect.poll(async()=>Number(await unit.inputValue())).toBe(price);
  await expect(page.getByText(new RegExp(label+' từ Hàng hóa'))).toBeVisible();
  const local=menu.includes('nội địa');
  if(local)await expect(page.getByLabel('Ngoại tệ',{exact:true})).toBeDisabled();
  else{
   await page.getByLabel('Ngoại tệ',{exact:true}).selectOption('USD');
   await expect(unit).toHaveAccessibleName('Đơn giá (USD)');
   await page.getByLabel('Tỷ giá',{exact:true}).fill('25000');
   await expect.poll(async()=>Number(await unit.inputValue())).toBe(price/25000);
  }
  await unit.fill('3');
  if(!local)await page.getByLabel('Tỷ giá',{exact:true}).fill('20000');
  await expect(unit).toHaveValue('3');
  await page.getByRole('button',{name:'Lấy lại '+label.toLowerCase()}).click();
  await expect.poll(async()=>Number(await unit.inputValue())).toBe(local?price:price/20000);
  await page.getByRole('dialog',{name:'Lập đơn hàng mới'}).getByRole('button',{name:'Đóng',exact:true}).click();
 }
});

test('import costing refreshes after customs and logistics changes',async({page,request})=>{
 const email='browser-ci@example.invalid',password='Browser-CI-password-123';
 const api='http://127.0.0.1:3001/api/';
 const login=await request.post(api+'auth/login',{data:{email,password}});
 expect(login.ok()).toBeTruthy();
 const {token}=await login.json();
 async function write(path,data){
  const response=await request.post(api+path,{data,headers:{Authorization:'Bearer '+token}});
  expect(response.ok(),await response.text()).toBeTruthy();
  return response.json();
 }
 const product=await write('products',{sku:'CI-LANDED',name:'Hàng kiểm thử giá vốn'});
 const partner=await write('partners',{code:'CI-LANDED-P',name:'Nhà cung cấp kiểm thử',supplier:true,customer:false});
 await write('orders',{code:'CI-LANDED-ORDER',direction:'IMPORT',partnerId:partner.id,currency:'VND',exchangeRate:'1',
  lines:[{productId:product.id,quantity:'2',unitPrice:'1000000'}]});
 await page.goto('http://127.0.0.1:3000');
 await page.getByLabel('Email').fill(email);
 await page.getByLabel('Mật khẩu',{exact:true}).fill(password);
 await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();
 const nav=page.getByRole('complementary',{name:'Điều hướng chính'});
 await nav.getByRole('button',{name:'Logistics',exact:true}).click();
 await page.getByLabel('Đơn hàng',{exact:true}).selectOption({label:'CI-LANDED-ORDER'});
 await page.getByRole('button',{name:'Thêm chi phí',exact:true}).click();
 await page.getByLabel('Ngày',{exact:true}).fill('2024-04-04');
 await page.getByLabel('Nội dung',{exact:true}).fill('Phí kiểm thử');
 await page.getByLabel(/Chi phí VNĐ/).fill('100.000');
 await page.getByRole('button',{name:'Lưu chi phí',exact:true}).click();
 await expect(page.getByRole('cell',{name:'100.000',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Sửa chi phí'}).click();
 await page.getByLabel(/Chi phí VNĐ/).fill('200.000');
 await page.getByRole('button',{name:'Lưu chi phí'}).click();
 await expect(page.getByRole('cell',{name:'200.000',exact:true})).toBeVisible();
 await nav.getByRole('button',{name:'Thuế NK',exact:true}).click();
 await page.getByLabel('Đơn hàng',{exact:true}).selectOption({label:'CI-LANDED-ORDER'});
 const row=page.getByRole('row',{name:/CI-LANDED · Hàng kiểm thử/});
 await expect(row.getByRole('cell',{name:'1.100.000',exact:true})).toBeVisible();
 await row.getByRole('button',{name:'Nhập thuế'}).click();
 await page.getByRole('button',{name:/Lấy tiền hàng/}).click();
 await page.getByLabel('Thuế suất NK (%)',{exact:true}).fill('10');
 await page.getByLabel('VAT (%)',{exact:true}).fill('10');
 await page.getByLabel('VAT không khấu trừ VNĐ',{exact:true}).fill('300000');
 await page.getByRole('button',{name:'Lưu thuế'}).click();
 await expect(page.getByRole('dialog',{name:/Thuế nhập khẩu ·/}).getByRole('alert')).toContainText('không được vượt tổng VAT nhập khẩu');
 await expect(page.locator('.action-feedback.error')).toContainText('không được vượt tổng VAT nhập khẩu');
 await page.getByLabel('VAT không khấu trừ VNĐ',{exact:true}).fill('0');
 await page.getByRole('button',{name:'Lưu thuế'}).click();
 await expect(row.getByRole('cell',{name:'220.000',exact:true})).toBeVisible();
 await expect(row.getByRole('cell',{name:'1.200.000',exact:true})).toBeVisible();
 await nav.getByRole('button',{name:'Logistics',exact:true}).click();
 await page.getByLabel('Đơn hàng',{exact:true}).selectOption({label:'CI-LANDED-ORDER'});
 page.once('dialog',dialog=>dialog.accept());
 await page.getByRole('button',{name:'Xóa chi phí'}).click();
 await expect(page.getByRole('cell',{name:'Phí kiểm thử',exact:true})).toHaveCount(0);
 await nav.getByRole('button',{name:'Giá vốn',exact:true}).click();
 await page.getByLabel('Đơn hàng',{exact:true}).selectOption({label:'CI-LANDED-ORDER'});
 await expect(page.getByRole('cell',{name:'1.100.000',exact:true})).toBeVisible();
});


test('attendance PDF embeds Vietnamese serif fonts',async({page})=>{
 const {readFile}=require('node:fs/promises');
 const now=new Date().toISOString();
 await page.route('**/api/office/exports/attendance?*',route=>route.request().method()==='OPTIONS'?route.continue():route.fulfill({headers:{'Access-Control-Allow-Origin':'http://127.0.0.1:3000'},json:[{
  actualIn:now,actualOut:now,breakMinutes:0,paidMinutes:60,status:'APPROVED',
  membership:{employeeCode:'NV-01',employeeName:'Nguyễn Thị Ánh',department:{name:'Kế toán'}},
 }]}));
 await page.setViewportSize({width:390,height:844});
 await page.goto('http://127.0.0.1:3000');
 await page.getByLabel('Email').fill('browser-ci@example.invalid');
 await page.getByLabel('Mật khẩu',{exact:true}).fill('Browser-CI-password-123');
 await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();
 await page.getByRole('button',{name:'Mở chấm công',exact:true}).click();
 const downloading=page.waitForEvent('download');
 await page.getByRole('button',{name:'Chấm công tháng PDF',exact:true}).click();
 const download=await downloading;
 expect(download.suggestedFilename()).toMatch(/^Cham-cong-toan-cong-ty-.*\.pdf$/);
 const pdf=(await readFile(await download.path())).toString('latin1');
 expect(pdf.startsWith('%PDF-')).toBeTruthy();
 expect(pdf).toMatch(/LiberationSerif/);
 expect(pdf).toMatch(/FontFile2/);
});

test('admin corrects an expense, full payment and cash account from the finance screens',async({page,request})=>{
 const api='http://127.0.0.1:3001/api/';
 const email='browser-ci@example.invalid',password='Browser-CI-password-123';
 const login=await request.post(api+'auth/login',{data:{email,password}});
 expect(login.ok()).toBeTruthy();
 const {token}=await login.json();
 const headers={Authorization:'Bearer '+token};
 async function write(path,data){
  const response=await request.post(api+path,{data,headers});
  expect(response.ok(),await response.text()).toBeTruthy();
  return response.json();
 }
 const fund=await write('cash/accounts',{code:'CI-FIN-WEB',name:'Quỹ trình duyệt',kind:'CASH',opening:'1000'});
 const date=new Date().toISOString();
 await write('expenses',{reference:'CI-FIN-EXP',date,category:'Điện nước',description:'Kiểm thử chi phí',netAmount:'200',paidAmount:'100',accountId:fund.id});
 await write('partners',{code:'CI-FIN-PARTNER',name:'Nhà cung cấp CI',supplier:true,customer:false});
 await write('opening-debts/import',[{code:'CI-FIN-DEBT',partnerCode:'CI-FIN-PARTNER',amount:'500',type:'PAYABLE'}]);
 const response=await request.get(api+'opening-debts?type=PAYABLE&page=1',{headers});
 expect(response.ok()).toBeTruthy();
 const debt=(await response.json()).find(row=>row.code==='CI-FIN-DEBT');
 await write('opening-payments',{debtId:debt.id,reference:'CI-FIN-PAY',date:new Date().toISOString(),amountVnd:'500',accountId:fund.id});

 await page.goto('http://127.0.0.1:3000');
 await page.getByLabel('Email').fill(email);
 await page.getByLabel('Mật khẩu',{exact:true}).fill(password);
 await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();
 const nav=page.getByRole('complementary',{name:'Điều hướng chính'});
 await nav.getByRole('button',{name:'Chi phí vận hành',exact:true}).click();
 await page.getByRole('button',{name:'Sửa chi phí CI-FIN-EXP',exact:true}).click();
 const expense=page.getByRole('form',{name:'Sửa chi phí',exact:true});
 await expense.getByLabel('Chi phí chưa VAT',{exact:true}).fill('250');
 await expense.getByRole('button',{name:'Lưu chi phí',exact:true}).click();
 await expect(page.getByRole('row',{name:/CI-FIN-EXP/})).toContainText('250 đ');
 page.once('dialog',dialog=>dialog.accept());
 await page.getByRole('button',{name:'Xóa chi phí CI-FIN-EXP',exact:true}).click();
 await expect(page.getByRole('row',{name:/CI-FIN-EXP/})).toHaveCount(0);

 await nav.getByRole('button',{name:'Phải trả',exact:true}).click();
 await page.getByRole('checkbox',{name:'Công nợ đầu kỳ'}).check();
 const debtRow=page.getByRole('row',{name:/CI-FIN-DEBT/});
 await expect(debtRow).toContainText('Đã thanh toán');
 await debtRow.getByRole('button',{name:'Chi tiết'}).click();
 await page.getByRole('button',{name:'Sửa phiếu thanh toán CI-FIN-PAY',exact:true}).click();
 const payment=page.getByRole('form',{name:'Sửa phiếu thanh toán',exact:true});
 await payment.getByLabel('Số tiền VNĐ',{exact:true}).fill('300');
 await payment.getByRole('button',{name:'Lưu phiếu thanh toán',exact:true}).click();
 await expect(debtRow).toContainText('Còn nợ');
 await expect(page.getByRole('row',{name:/CI-FIN-PAY/})).toContainText('300 đ');
 page.once('dialog',dialog=>dialog.accept());
 await page.getByRole('button',{name:'Xóa phiếu thanh toán CI-FIN-PAY',exact:true}).click();
 await expect(page.getByRole('row',{name:/CI-FIN-PAY/})).toHaveCount(0);

 await nav.getByRole('button',{name:'Quỹ tiền và ngân hàng',exact:true}).click();
 await page.getByRole('button',{name:'Sửa tài khoản CI-FIN-WEB',exact:true}).click();
 const account=page.getByRole('dialog',{name:'Sửa tài khoản tiền'});
 await account.getByLabel('Tên tài khoản',{exact:true}).fill('Quỹ đã đối chiếu');
 await account.getByRole('button',{name:'Lưu thay đổi',exact:true}).click();
 await expect(page.getByRole('button',{name:/CI-FIN-WEB.*Quỹ đã đối chiếu/})).toContainText('1.000 đ');
 page.once('dialog',dialog=>dialog.accept());
 await page.getByRole('button',{name:'Xóa tài khoản CI-FIN-WEB',exact:true}).click();
 await expect(page.getByRole('button',{name:'Sửa tài khoản CI-FIN-WEB',exact:true})).toHaveCount(0);
});

test('workspace order and partner filters reflect the displayed records',async({page,request})=>{
 const api='http://127.0.0.1:3001/api/';
 const email='browser-ci@example.invalid',password='Browser-CI-password-123';
 const login=await request.post(api+'auth/login',{data:{email,password}});
 expect(login.ok()).toBeTruthy();
 const {token}=await login.json();
 async function write(path,data){
  const response=await request.post(api+path,{data,headers:{Authorization:'Bearer '+token}});
  expect(response.ok(),await response.text()).toBeTruthy();
  return response.json();
 }
 const partner=await write('partners',{code:'UI-FILTER-P',name:'Đối tác lọc giao diện',supplier:true,customer:true,country:'Việt Nam'});
 const product=await write('products',{sku:'UI-FILTER-SKU',name:'Sản phẩm lọc giao diện'});
 await write('orders',{code:'UI-FILTER-ORDER',direction:'IMPORT',partnerId:partner.id,currency:'VND',exchangeRate:'1',
  lines:[{productId:product.id,quantity:'1',unitPrice:'50000'}],
 });
 await page.goto('http://127.0.0.1:3000');
 await page.getByLabel('Email').fill(email);
 await page.getByLabel('Mật khẩu',{exact:true}).fill(password);
 await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();
 await expect(page.locator('.shell')).toHaveClass(/dark/);
 const nav=page.getByRole('complementary',{name:'Điều hướng chính'});
 await nav.getByRole('button',{name:'Nhập khẩu',exact:true}).click();
 await expect(page.getByLabel('Tổng quan đơn hàng trên trang hiện tại')).toContainText('Tổng thanh toán trên trang');
 await page.getByRole('searchbox',{name:'Tìm đơn trên trang hiện tại'}).fill('UI-FILTER-ORDER');
 const order=page.getByRole('row',{name:/UI-FILTER-ORDER/});
 await expect(order).toBeVisible();
 await page.getByRole('button',{name:'Đang vận chuyển',exact:true}).click();
 await expect(order).toHaveCount(0);
 await page.getByRole('button',{name:'Nháp',exact:true}).click();
 await expect(order).toBeVisible();
 await nav.getByRole('button',{name:'Nhà cung cấp',exact:true}).click();
 await page.getByRole('searchbox',{name:'Tìm nhà cung cấp'}).fill('UI-FILTER-P');
 await page.getByRole('button',{name:/^Trong nước/}).click();
 await page.getByRole('button',{name:'Xem UI-FILTER-P',exact:true}).click();
 const detail=page.getByRole('dialog',{name:'Đối tác lọc giao diện'});
 await expect(detail).toContainText('Việt Nam');
 await detail.getByRole('button',{name:'Đóng'}).click();
 await page.getByRole('button',{name:/^Quốc tế/}).click();
 await expect(page.getByRole('button',{name:'Xem UI-FILTER-P',exact:true})).toHaveCount(0);
});

test('module entry forms open on demand and return to their lists',async({page})=>{
 await page.goto('http://127.0.0.1:3000');
 await page.getByLabel('Email').fill('browser-ci@example.invalid');
 await page.getByLabel('Mật khẩu',{exact:true}).fill('Browser-CI-password-123');
 await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();
 const nav=page.getByRole('complementary',{name:'Điều hướng chính'});
 for(const name of ['Nhập khẩu','Nhập nội địa','Xuất khẩu','Bán hàng nội địa']){
  await nav.getByRole('button',{name,exact:true}).click();
  await expect(page.getByLabel('Mã đơn',{exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'+ Lập đơn hàng',exact:true}).click();
  const order=page.getByRole('dialog',{name:'Lập đơn hàng mới'});
  await expect(order.getByLabel('Mã đơn',{exact:true})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(order).toHaveCount(0);
 }
 await nav.getByRole('button',{name:'Nhập xuất kho',exact:true}).click();
 await expect(page.getByLabel('Mã kho',{exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Thêm kho',exact:true}).click();
 const warehouse=page.getByRole('dialog',{name:'Thêm kho'});
 await warehouse.getByLabel('Mã kho',{exact:true}).fill('MODAL-CI-W');
 await warehouse.getByLabel('Tên kho',{exact:true}).fill('Kho kiểm thử hộp thoại');
 await warehouse.getByRole('button',{name:'Lưu kho',exact:true}).click();
 await expect(warehouse).toHaveCount(0);
 await page.getByRole('combobox',{name:'Kho',exact:true}).selectOption({label:'MODAL-CI-W · Kho kiểm thử hộp thoại'});
 await expect(page.getByLabel('Mã phiếu dòng',{exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Lập phiếu nhập / xuất kho',exact:true}).click();
 const movement=page.getByRole('dialog',{name:'Lập phiếu nhập / xuất kho'});
 await expect(movement.getByLabel('Mã phiếu dòng',{exact:true})).toBeVisible();
 await movement.getByRole('button',{name:'Đóng',exact:true}).click();
 await expect(movement).toHaveCount(0);
 await nav.getByRole('button',{name:'Quỹ tiền và ngân hàng',exact:true}).click();
 await expect(page.getByLabel('Số dư đầu kỳ VNĐ',{exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Thêm tài khoản tiền',exact:true}).click();
 await expect(page.getByRole('dialog',{name:'Thêm tài khoản tiền'}).getByLabel('Số dư đầu kỳ VNĐ',{exact:true})).toBeVisible();
});
