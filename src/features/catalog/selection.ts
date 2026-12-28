export const previewLimit = 3;

const fairDate = new Intl.DateTimeFormat('en', {
  timeZone: 'Europe/Moscow',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
});

export function dailySelection<T>(items: readonly T[], now = new Date()): T[] {
  if (items.length <= previewLimit) return items.slice();

  const { month, day, year } = Object.fromEntries(
    fairDate.formatToParts(now).map(({ type, value }) => [type, Number(value)]),
  );
  const dayIndex = Math.floor(Date.UTC(year, month - 1, day) / 86400000);
  const start =
    (((dayIndex * previewLimit) % items.length) + items.length) % items.length;
  return Array.from(
    { length: previewLimit },
    (_, index) => items[(start + index) % items.length],
  );
}
