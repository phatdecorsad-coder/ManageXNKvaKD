import { Controller, Get, Post, Put, Body, Param, Query, Headers, UnauthorizedException, BadRequestException } from '@nestjs/common';
import { PrismaClient, Direction } from '@prisma/client';
import { issueSession, verifyPassword } from './auth';
import { CatalogService } from './catalog';
import { TradeService } from './trade';
import { InventoryService } from './inventory';
import { AccountingService } from './accounting';
import { LogisticsService } from './logistics';
import { ReportsService } from './reports';
import { ShippingService } from './shipping';
import {SystemService} from './system';
export const database = new PrismaClient();
const catalog=new CatalogService(database), trade=new TradeService(database), inventory=new InventoryService(database), accounting=new AccountingService(database), logistics=new LogisticsService(database), reports=new ReportsService(database);
const shipping=new ShippingService(database);
const system=new SystemService(database);
function token(h:string|undefined){if(!h?.startsWith('Bearer '))throw new UnauthorizedException();return h.slice(7);}
@Controller()
export class ApiController {
 @Post('auth/login') async login(@Body() b:{email:string;password:string}){
 if(typeof b?.email!=='string'||typeof b?.password!=='string'||b.email.length>254||b.password.length>256)throw new BadRequestException();
 const u=await database.user.findUnique({where:{email:b.email.trim().toLowerCase()}});
 if(!u?.active||!verifyPassword(b.password,u.passwordHash))throw new UnauthorizedException('Invalid credentials');
 return {token:issueSession(u.id),role:u.role};
 }
 @Get('users') users(@Headers('authorization') h:string){return system.users(token(h));}
 @Post('users') createUser(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){return system.create(token(h),b);}
 @Put('users/:id') updateUser(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return system.update(token(h),id,b);}
 @Post('auth/password') changePassword(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){return system.changePassword(token(h),b);}
 @Get('audit') audit(@Headers('authorization') h:string,@Query('page') p='1'){return system.audit(token(h),Number(p));}
 @Get('settings/company') company(@Headers('authorization') h:string){return system.settings(token(h));}
 @Put('settings/company') saveCompany(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){return system.saveSettings(token(h),b);}
 @Get('products') products(@Headers('authorization') h:string,@Query('search') s='',@Query('page') p='1'){return catalog.list(token(h),s,Number(p));}
 @Post('products') createProduct(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){return catalog.save(token(h),b);}
 @Post('products/import') importProducts(@Headers('authorization') h:string,@Body() b:unknown){return catalog.importProducts(token(h),b);}
 @Put('products/:id') updateProduct(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return catalog.save(token(h),b,id);}
 @Get('partners/:kind') partners(@Headers('authorization') h:string,@Param('kind') k:'supplier'|'customer'){return catalog.partners(token(h),k);}
 @Post('partners') createPartner(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){return trade.savePartner(token(h),b);}
 @Put('partners/:id') updatePartner(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return trade.savePartner(token(h),b,id);}
 @Get('orders') orders(@Headers('authorization') h:string,@Query('direction') d:Direction,@Query('page') p='1'){return trade.listOrders(token(h),d,Number(p));}
 @Post('orders') createOrder(@Headers('authorization') h:string,@Body() b:Record<string,unknown>){return trade.createDraft(token(h),b);}
 @Get('warehouse-orders') warehouseOrders(@Headers('authorization') h:string,@Query('direction') d:string,@Query('page') p='1'){return inventory.orders(token(h),d,Number(p));}
 @Get('warehouses') warehouses(@Headers('authorization') h:string){return inventory.warehouses(token(h));}
 @Post('warehouses') createWarehouse(@Headers('authorization') h:string,@Body() b:{code:string;name:string}){return inventory.createWarehouse(token(h),b);}
 @Get('inventory/:warehouse/movements') movements(@Headers('authorization') h:string,@Param('warehouse') w:string,@Query('page') p='1'){return inventory.movements(token(h),w,Number(p));}
 @Get('inventory/:warehouse') stock(@Headers('authorization') h:string,@Param('warehouse') w:string){return inventory.balances(token(h),w);}
 @Post('inventory') movement(@Headers('authorization') h:string,@Body() b:Parameters<InventoryService['post']>[1]){return inventory.post(token(h),b);}
 @Get('balances') balances(@Headers('authorization') h:string,@Query('page') p='1',@Query('type') t='ALL'){return accounting.balances(token(h),Number(p),t);}
 @Get('payments/:orderId') paymentHistory(@Headers('authorization') h:string,@Param('orderId') id:string){return accounting.paymentHistory(token(h),id);}
 @Post('orders/:id/complete') completeOrder(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return trade.complete(token(h),id,b);}
 @Post('payments') payment(@Headers('authorization') h:string,@Body() b:Parameters<AccountingService['payment']>[1]){return accounting.payment(token(h),b);}
 @Get('expenses') expenses(@Headers('authorization') h:string,@Query('from') f:string,@Query('to') t:string,@Query('page') p='1',@Query('category') c=''){return accounting.expenses(token(h),f,t,Number(p),c);}
 @Post('expenses') expense(@Headers('authorization') h:string,@Body() b:Parameters<AccountingService['expense']>[1]){return accounting.expense(token(h),b);}
 @Get('expenses/total') expenseTotal(@Headers('authorization') h:string,@Query('from') f:string,@Query('to') t:string){return accounting.expenseTotal(token(h),f,t);}
 @Get('costing/:id') costing(@Headers('authorization') h:string,@Param('id') id:string){return logistics.costing(token(h),id);}
 @Get('logistics/:id') listLogistics(@Headers('authorization') h:string,@Param('id') id:string){return logistics.list(token(h),id);}
 @Put('import-tax/:id') saveTax(@Headers('authorization') h:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return logistics.saveTax(token(h),id,b);}
 @Post('logistics') addLogistics(@Headers('authorization') h:string,@Body() b:Parameters<LogisticsService['addExpense']>[1]){return logistics.addExpense(token(h),b);}
 @Get('shipping/:orderId') shippingList(@Headers('authorization') h:string,@Param('orderId') o:string){return shipping.list(token(h),o);}
 @Post('shipping/:orderId/:kind') shippingCreate(@Headers('authorization') h:string,@Param('orderId') o:string,@Param('kind') k:string,@Body() b:Record<string,unknown>){return shipping.save(token(h),o,k,b);}
 @Put('shipping/:orderId/:kind/:id') shippingUpdate(@Headers('authorization') h:string,@Param('orderId') o:string,@Param('kind') k:string,@Param('id') id:string,@Body() b:Record<string,unknown>){return shipping.save(token(h),o,k,b,id);}
 @Get('reports/dashboard') dashboard(@Headers('authorization') h:string,@Query('month') m:string){return reports.dashboard(token(h),m);}
 @Get('reports/annual') annual(@Headers('authorization') h:string,@Query('year') y:string){return reports.annual(token(h),y);}
 @Put('reports/income-tax/:month') incomeTax(@Headers('authorization') h:string,@Param('month') m:string,@Body() b:Record<string,unknown>){return reports.saveTax(token(h),m,b);}
 @Get('reports/monthly') monthly(@Headers('authorization') h:string,@Query('month') m:string){return reports.monthly(token(h),m);}
 @Get('reports/low-stock') lowStock(@Headers('authorization') h:string){return reports.lowStock(token(h));}
}
