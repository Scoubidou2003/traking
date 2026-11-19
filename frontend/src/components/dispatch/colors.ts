/** One colour per courier on the dispatch board (route, stops, vehicle). */
export const COURIER_COLORS = [
  '#0e7c6b',
  '#2563eb',
  '#d97706',
  '#9333ea',
  '#dc2626',
  '#0891b2',
  '#4d7c0f',
  '#be185d',
];

export const courierColor = (index: number) => COURIER_COLORS[index % COURIER_COLORS.length];
