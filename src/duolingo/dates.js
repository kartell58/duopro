/**
 * Date arithmetic for the streak farm.
 *
 * Days are handled as `YYYY-MM-DD` strings at noon UTC: for any timezone
 * between UTC-11 and UTC+11 that instant is still the same calendar day, which
 * keeps the attribution unambiguous.
 */
export function addDays(dateString, delta) {
  const date = new Date(`${dateString}T12:00:00.000Z`);
  if (Number.isNaN(date.getTime())) throw new Error(`invalid date: ${dateString}`);
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}

export function dateAtNoonUtc(dateString) {
  const ms = Date.parse(`${dateString}T12:00:00.000Z`);
  if (Number.isNaN(ms)) throw new Error(`invalid date: ${dateString}`);
  return Math.floor(ms / 1000);
}

export function todayUtc(now = Date.now()) {
  return new Date(now).toISOString().slice(0, 10);
}
