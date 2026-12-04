import { PrismaClient } from '@prisma/client';
import { hashPassword } from './auth';
const db=new PrismaClient();
async function run(){
 const email=process.env.ADMIN_EMAIL?.trim().toLowerCase(), password=process.env.ADMIN_PASSWORD;
 if(!email||!/^\S+@\S+\.\S+$/.test(email)||!password) throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD securely');
 await db.$transaction(async tx=>{
 if(await tx.user.count({where:{role:'ADMIN'}})) throw new Error('Administrator already exists');
 await tx.user.create({data:{email,passwordHash:hashPassword(password),role:'ADMIN'}});
 },{isolationLevel:'Serializable'});
 console.log('Administrator created');
}
run().catch(()=>{console.error('Administrator provisioning failed');process.exitCode=1}).finally(()=>db.$disconnect());
