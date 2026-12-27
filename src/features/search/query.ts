export const normalize = (value: string) =>
  value.toLocaleLowerCase('ru').replace(/ё/g, 'е').trim().replace(/\s+/gu, ' ');

export function queryPoint(value: string) {
  const match = normalize(value).match(
    /^(?:(?:точка\s*(?:№|#)?|№|#)\s*)?0*(\d+)$/u,
  );
  return match ? Number(match[1]) : undefined;
}
