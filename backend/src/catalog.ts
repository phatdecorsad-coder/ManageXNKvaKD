import {isPurchase} from './trade-direction';
import { PrismaClient, Prisma, Role, Direction } from '@prisma/client';
import { BadRequestException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { allowed } from './access';
import { readSession } from './auth';

export async function authorize(db: PrismaClient, token: string, area: 'products'|'partners', action: 'read'|'write') {
  const id = readSession(token);
  if (!id) throw new UnauthorizedException();
  const user = await db.user.findUnique({where:{id},select:{id:true,role:true,active:true}});
  if (!user?.active) throw new UnauthorizedException();
  if (!allowed(user.role as Role,area,action)) throw new ForbiddenException();
  return user;
}
function field(value: unknown, max: number, required = false): string | null {
  if (value == null && !required) return null;
  if (typeof value !== 'string' || value.trim().length > max || (required && !value.trim())) throw new BadRequestException('Invalid text field');
  return value.trim() || null;
}
function price(value:unknown){if(value==null||value==='')return null;try{if(typeof value!=='string'&&typeof value!=='number')throw Error();const d=new Prisma.Decimal(value);if(!d.isFinite()||d.lt(0)||d.gte('1000000000000000000')||d.decimalPlaces()>2)throw Error();return d}catch{throw new BadRequestException('Giá không hợp lệ')}}
function productData(input: Record<string, unknown>) {
  let minimumStock: Prisma.Decimal | null = null;
  if (input.minimumStock != null && input.minimumStock !== '') {
    try {
      if (typeof input.minimumStock !== 'string' && typeof input.minimumStock !== 'number') throw new Error();
      minimumStock = new Prisma.Decimal(input.minimumStock);
      if (!minimumStock.isFinite() || minimumStock.lt(0) || minimumStock.gte('10000000000000000') || minimumStock.decimalPlaces()>4) throw new Error();
    } catch { throw new BadRequestException('Invalid minimum stock'); }
  }
  return {sku:field(input.sku,100,true)!,name:field(input.name,500,true)!,category:field(input.category,150),hsCode:field(input.hsCode,20),origin:field(input.origin,100),unit:field(input.unit,50),minimumStock,...('purchasePrice' in input?{purchasePrice:price(input.purchasePrice)}:{}),...('salePrice' in input?{salePrice:price(input.salePrice)}:{})};
}
export class CatalogService {
  constructor(private readonly db: PrismaClient) {}
  async list(token: string, search = '', page = 1, size = 50, includeImages = true, orderDirection?:string, includeStock=false) {
    const user=await authorize(this.db,token,'products','read');
    if(orderDirection){
      if(!['IMPORT','EXPORT','DOMESTIC_PURCHASE'].includes(orderDirection))throw new BadRequestException('Loại đơn không hợp lệ');
      if(!['ADMIN','TRADE'].includes(user.role))throw new ForbiddenException();
    }
    if (!Number.isSafeInteger(page)||page<1||page>100000||!Number.isSafeInteger(size)||size<1||size>100||search.length>200) throw new BadRequestException('Invalid pagination');
    const where: Prisma.ProductWhereInput = search ? {OR:[{sku:{contains:search,mode:'insensitive'}},{name:{contains:search,mode:'insensitive'}},{category:{contains:search,mode:'insensitive'}}]} : {};
    const [items,total] = await this.db.$transaction([this.db.product.findMany({where,orderBy:{sku:'asc'},skip:(page-1)*size,take:size,...(includeImages?{}:{omit:{imageUrl:true}})}),this.db.product.count({where})]);
    const showStock=includeStock&&allowed(user.role,'warehouse','read');
    const stock=showStock&&items.length?await this.db.stockMovement.groupBy({
      by:['productId'],
      where:{productId:{in:items.map(item=>item.id)}},
      _sum:{quantitySigned:true},
    }):[];
    const quantities=new Map(stock.map(row=>[row.productId,row._sum.quantitySigned?.toString()??'0']));
    return {items:items.map(p=>{const {purchasePrice,salePrice,...rest}=p;return {...rest,salePrice,...(showStock?{stockQuantity:quantities.get(p.id)??'0'}:{}),...(orderDirection?{orderPriceVnd:isPurchase(orderDirection as Direction)?purchasePrice:salePrice}:{}),...(['ADMIN','DIRECTOR','ACCOUNTANT'].includes(user.role)?{purchasePrice,margin:purchasePrice!=null&&salePrice!=null?salePrice.minus(purchasePrice):null}:{})}}),total,page,size};
  }
  async createPurchaseProduct(token:string,input:Record<string,unknown>){
    const user=await authorize(this.db,token,'products','read');
    if(!['ADMIN','TRADE'].includes(user.role))throw new ForbiddenException();
    const data=productData(input);
    return this.db.$transaction(async tx=>{
      const created=await tx.product.createMany({data:[data],skipDuplicates:true});
      if(!created.count)throw new BadRequestException('SKU đã tồn tại. Hãy chọn hàng hóa trong danh mục.');
      const product=await tx.product.findUniqueOrThrow({where:{sku:data.sku},select:{id:true,sku:true,name:true,
       purchasePrice:true,salePrice:true,unit:true,category:true}});
      await tx.audit.create({data:{userId:user.id,action:'CREATE',entity:'Product',entityId:product.id}});
      return product;
    });
  }
  async orderPrice(token:string,id:string,direction:string){
    const user=await authorize(this.db,token,'products','read');
    if(!['IMPORT','EXPORT','DOMESTIC_PURCHASE'].includes(direction))throw new BadRequestException('Loại đơn không hợp lệ');
    if(!['ADMIN','TRADE'].includes(user.role))throw new ForbiddenException();
    const product=await this.db.product.findUnique({where:{id},select:{purchasePrice:true,salePrice:true}});
    if(!product)throw new BadRequestException('Không tìm thấy hàng hóa.');
    return {orderPriceVnd:isPurchase(direction as Direction)?product.purchasePrice:product.salePrice};
  }
  async image(token:string,id:string){await authorize(this.db,token,'products','read');const p=await this.db.product.findUnique({where:{id},select:{imageUrl:true}});if(!p)throw new BadRequestException('Unknown product');return {image:p.imageUrl?.startsWith('data:image/')?p.imageUrl:null};}
  async saveImage(token:string,id:string,input:Record<string,unknown>){const u=await authorize(this.db,token,'products','write');let imageUrl:string|null=null;if(input.image!==null){if(typeof input.image!=='string'||input.image.length>350000)throw new BadRequestException('Image exceeds limit');const m=/^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/]+={0,2})$/.exec(input.image);if(!m)throw new BadRequestException('Invalid image');const b=Buffer.from(m[2],'base64');if(b.length>262144||!(m[1]==='image/png'?b.subarray(0,8).toString('hex')==='89504e470d0a1a0a':b.subarray(0,3).toString('hex')==='ffd8ff'))throw new BadRequestException('Invalid image');imageUrl=input.image;}return this.db.$transaction(async tx=>{await tx.product.update({where:{id},data:{imageUrl}});await tx.audit.create({data:{userId:u.id,action:'UPDATE_IMAGE',entity:'Product',entityId:id}});return {ok:true};});}
  async save(token: string, input: Record<string,unknown>, id?: string) {
    const user = await authorize(this.db,token,'products','write');
    const data = productData(input);
    return this.db.$transaction(async tx=>{
      const product = id ? await tx.product.update({where:{id},data}) : await tx.product.create({data});
      await tx.audit.create({data:{userId:user.id,action:id?'UPDATE':'CREATE',entity:'Product',entityId:product.id}});
      return product;
    });
  }
  async importProducts(token: string, input: unknown) {
    const user = await authorize(this.db,token,'products','write');
    if (!Array.isArray(input) || input.length<1 || input.length>100) throw new BadRequestException('Import requires 1–100 rows');
    const rows = input.map((row,i)=>{
      if (!row || typeof row !== 'object' || Array.isArray(row)) throw new BadRequestException('Invalid row '+(i+1));
      try { return productData(row); } catch { throw new BadRequestException('Invalid product at row '+(i+1)); }
    });
    return this.db.$transaction(async tx=>{
      const seen=new Set<string>(); const skipped:string[]=[]; let created=0;
      for(const data of rows){
        if(seen.has(data.sku)){skipped.push(data.sku);continue;}
        seen.add(data.sku);
        const result=await tx.product.createMany({data:[data],skipDuplicates:true});
        if(!result.count){skipped.push(data.sku);continue;}
        const product=await tx.product.findUniqueOrThrow({where:{sku:data.sku}});
        await tx.audit.create({data:{userId:user.id,action:'IMPORT',entity:'Product',entityId:product.id}});
        created++;
      }
      return {created,skipped};
    },{timeout:30000});
  }
  async partners(token: string, kind: 'supplier'|'customer') {
    await authorize(this.db,token,'partners','read');
    if (kind !== 'supplier' && kind !== 'customer') throw new BadRequestException('Invalid partner type');
    return this.db.partner.findMany({where:kind==='supplier'?{supplier:true}:{customer:true},orderBy:{code:'asc'},take:100});
  }
}
