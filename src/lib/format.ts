export const rand = (v: number | undefined) => (v === undefined ? '–' : `R${v.toFixed(2)}`);

export function ago(iso?: string): string {
  if (!iso) return 'never';
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  return `${days} days ago`;
}
