import { Role } from '@prisma/client';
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
export function allowed(subject: Role | AccountRoles, area: Area, action: Action): boolean {
 const roles = typeof subject === 'string' ? [subject] : rolesFor(subject);
 return roles.some(role => permissions[role]?.[area]?.includes(action));
}

export type AccountRoles = {role: Role; additionalRoles?: readonly Role[]};
export function rolesFor(account: AccountRoles): Role[] {
 return [account.role, ...(account.additionalRoles ?? [])];
}
export function hasRole(account: AccountRoles | null | undefined, ...roles: Role[]): boolean {
 return account != null && rolesFor(account).some(role => roles.includes(role));
}
