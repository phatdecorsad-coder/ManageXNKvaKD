const {test,expect}=require('@playwright/test');

test('community chat delivers text, private attachments, reactions and call signaling',async({page,request})=>{
 test.setTimeout(60000);
 const api='http://127.0.0.1:3001/api/';
 const password='Browser-CI-password-123';
 const adminEmail='browser-ci@example.invalid',suffix=Date.now().toString(36),employee='chat-'+suffix+'@example.invalid';
 async function token(email){
  const auth=await request.post(api+'auth/login',{data:{email,password}});
  expect(auth.ok()).toBeTruthy();return (await auth.json()).token;
 }
 const admin=await token(adminEmail);
 const created=await request.post(api+'users',{headers:{Authorization:'Bearer '+admin},data:{email:employee,password,role:'SALES'}});
 expect(created.ok()).toBeTruthy();
 const account=await created.json();
 const staff=await token(employee);
 const auth=id=>({Authorization:'Bearer '+id});
 async function open(target,email){
  await target.goto('http://127.0.0.1:3000/');
  await target.getByLabel('Email').fill(email);
  await target.getByLabel('Mật khẩu',{exact:true}).fill(password);
  await target.getByRole('button',{name:'Đăng nhập',exact:true}).click();
  await target.getByRole('complementary',{name:'Điều hướng chính'}).getByRole('button',{name:'Chat cộng đồng',exact:true}).click();
 }
 const coworker=await page.context().newPage();
 await Promise.all([open(page,adminEmail),open(coworker,employee)]);
 async function say(target,body){
  await target.getByRole('textbox',{name:'Tin nhắn',exact:true}).fill(body);
  await target.getByRole('button',{name:'Gửi tin nhắn',exact:true}).click();
 }
 const community='Tin phòng chung '+suffix;
 await say(page,community);
 await expect(coworker.getByText(community,{exact:true})).toBeVisible();
 await page.getByRole('button',{name:new RegExp(employee)}).click();
 const secret='Tin nhắn riêng '+suffix;
 await say(page,secret);
 await expect(coworker.getByText(secret,{exact:true})).toHaveCount(0);
 await coworker.getByRole('button',{name:new RegExp(adminEmail)}).click();
 await expect(coworker.getByText(secret,{exact:true})).toBeVisible();
 await expect(page.getByLabel('Đã đọc',{exact:true})).toBeVisible();
 await coworker.getByRole('button',{name:'Tuỳ chọn tin nhắn'}).click();
 await coworker.getByRole('button',{name:'👍',exact:true}).click();
 await expect(page.getByRole('button',{name:'👍 1',exact:true})).toBeVisible();
 const fileBody=Buffer.alloc(4*1024*1024,65);
 const upload=await request.post(api+'community/upload?'+new URLSearchParams({peer:account.id,name:'huong-dan.txt',mime:'text/plain'}),
  {headers:{...auth(admin),'Content-Type':'application/octet-stream'},data:fileBody});
 expect(upload.ok(),await upload.text()).toBeTruthy();
 const file=await upload.json();
 const denied=await request.get(api+'community/messages/'+file.id+'/file');
 expect(denied.status()).toBe(401);
 const downloaded=await request.get(api+'community/messages/'+file.id+'/file',{headers:auth(staff)});
 expect(downloaded.ok()).toBeTruthy();
 expect((await downloaded.body()).equals(fileBody)).toBeTruthy();
 const call=await request.post(api+'community/calls',{headers:auth(admin),data:{peer:account.id,mode:'video',offer:{type:'offer',sdp:'test-signaling-offer'}}});
 expect(call.ok()).toBeTruthy();
 const {id}=await call.json();
 await expect(coworker.getByRole('button',{name:'Chấp nhận'})).toBeVisible();
 await coworker.getByRole('button',{name:'Từ chối'}).click();
 await expect.poll(async()=>{const final=await request.get(api+'community/calls/'+id,{headers:auth(admin)});return (await final.json()).status}).toBe('ended');
});
