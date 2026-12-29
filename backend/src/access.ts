import type { Role } from '@prisma/client';
export type Area = 'products'|'partners'|'trade'|'warehouse'|'finance'|'settings'|'users'|'audit';
export type Action = 'read'|'write';
const permissions: Record<Role, Partial<Record<Area, Action[]>>> = {
 ADMIN: {products:['read','write'],partners:['read','write'],trade:['read','write'],warehouse:['read','write'],finance:['read','write'],settings:['read','write'],users:['read','write'],audit:['read']},
 DIRECTOR: {products:['read'],partners:['read'],trade:['read'],warehouse:['read'],finance:['read'],settings:['read'],audit:['read']},
 ACCOUNTANT: {products:['read'],partners:['read'],trade:['read'],warehouse:['read'],finance:['read','write']},
 WAREHOUSE: {products:['read'],warehouse:['read','write']},
 SALES: {products:['read'],partners:['read','write'],trade:['read','write']},
 TRADE: {products:['read'],partners:['read','write'],trade:['read','write'],warehouse:['read']}
};
export type Principal = {role:Role;additionalRoles?:readonly Role[]};
export function rolesOf(user:Principal):Role[]{
 return [user.role,...(user.additionalRoles??[])];
}
export function hasRole(user:Principal,...roles:Role[]):boolean {
 return rolesOf(user).some(role=>roles.includes(role));
}
export function allowed(user: Principal|Role, area: Area, action: Action): boolean {
 const roles=typeof user==='string'?[user]:rolesOf(user);
 return roles.some(role=>permissions[role]?.[area]?.includes(action)??false);
}
// Each role grants only its own operations. A read-only role never widens a writer's scope.
export function canAccessOrder(user:Principal,direction:string,action:Action):boolean {
 if(hasRole(user,'ADMIN'))return true;
 if(action==='read'&&hasRole(user,'DIRECTOR','ACCOUNTANT'))return true;
 return hasRole(user,direction==='DOMESTIC'?'SALES':'TRADE');
}
