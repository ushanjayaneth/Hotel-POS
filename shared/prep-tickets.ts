import type {Category, MenuItem, Order, OrderLine} from './types.js';

export const prepStations = ['kitchen', 'pantry'] as const;
export type PrepStation = typeof prepStations[number];

export const prepStationLabels: Record<PrepStation, string> = {
  kitchen: 'KOT · Kitchen',
  pantry: 'POT · Pantry',
};

export function productPrepStation(item?: Pick<MenuItem, 'prepStation' | 'categoryId'>, category?: Pick<Category, 'name'>): PrepStation {
  if (item?.prepStation === 'kitchen' || item?.prepStation === 'pantry') return item.prepStation;
  return item?.categoryId === 'beverages' || /\b(beverages?|drinks?|pantry|bar)\b/i.test(category?.name ?? '') ? 'pantry' : 'kitchen';
}

export function prepTicketLines(order: Order, menu: readonly MenuItem[], categories: readonly Category[]): Record<PrepStation, OrderLine[]> {
  const lines: Record<PrepStation, OrderLine[]> = {kitchen: [], pantry: []};
  for (const line of order.lines) {
    if (line.prepStation === 'kitchen' || line.prepStation === 'pantry') {
      lines[line.prepStation].push(line);
      continue;
    }
    const item = menu.find(product => product.id === line.menuItemId);
    const category = item && categories.find(entry => entry.id === item.categoryId);
    lines[productPrepStation(item, category)].push(line);
  }
  return lines;
}
