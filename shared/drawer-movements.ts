import {z} from 'zod';

const identifier = z.string().min(1).max(160);
const movementFields = {
  direction: z.enum(['in', 'out']),
  amount: z.number().int().positive().max(1_000_000_000),
  reason: z.string().trim().min(1, 'Enter the reason for this cash movement.').max(500),
};

export const drawerMovementPath = /^\/shifts\/([^/]+)\/drawer-movements$/;
export const drawerMovementInput = z.strictObject({
  commandId: z.string().min(8).max(160),
  ...movementFields,
});

export const drawerMovementRecord = z.strictObject({
  id: identifier,
  shiftId: identifier,
  branchId: identifier,
  createdBy: identifier,
  createdAt: z.iso.datetime(),
  ...movementFields,
});

export type DrawerMovement = z.infer<typeof drawerMovementRecord>;

export function drawerDelta(movement: Pick<DrawerMovement, 'direction' | 'amount'>) {
  return movement.direction === 'in' ? movement.amount : -movement.amount;
}
