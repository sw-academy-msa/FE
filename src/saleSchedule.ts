export const SALE_HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
export const SALE_MINUTES = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0'));

export function saleTimes(date: string, now: number) {
  return SALE_HOURS.flatMap(hour => SALE_MINUTES.map(minute => `${hour}:${minute}`))
    .filter(time => new Date(`${date}T${time}`).getTime() > now);
}

export function saleTime(date: string, preferred: string, now: number) {
  const times = saleTimes(date, now);
  return times.includes(preferred) ? preferred : times[0] ?? '';
}
