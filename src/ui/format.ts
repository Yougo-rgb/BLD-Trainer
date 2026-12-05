export function formatSeconds(milliseconds: number): string {
  return (milliseconds / 1000).toFixed(2);
}

export function toDateInputValue(timestamp: number): string {
  const date = new Date(timestamp);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function fromDateInputValue(value: string): number | undefined {
  const [year, month, day] = value.split("-").map(Number);
  return year && month && day
    ? new Date(year, month - 1, day).getTime()
    : undefined;
}
