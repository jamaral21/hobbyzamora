export function canAccessOrder(
  user: { id: string; role: string } | undefined,
  order: { userId: string | null },
): boolean {
  return !!user && (user.role === 'ADMIN' || user.role === 'STAFF' || order.userId === user.id);
}