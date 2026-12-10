import type {Direction} from '@prisma/client';

export const purchaseDirections:Direction[]=['IMPORT','DOMESTIC_PURCHASE'];
export function isPurchase(direction:Direction){
 return purchaseDirections.includes(direction);
}
