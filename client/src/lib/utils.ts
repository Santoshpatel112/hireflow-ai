import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

const DATE_UNAVAILABLE = 'Date unavailable';

function parseDisplayDate(value: string | Date | null | undefined): Date | null {
  if (value == null || value === '') return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDate(value: string | Date | null | undefined): string {
  return parseDisplayDate(value)?.toLocaleDateString() ?? DATE_UNAVAILABLE;
}

export function formatDateTime(value: string | Date | null | undefined): string {
  return parseDisplayDate(value)?.toLocaleString() ?? DATE_UNAVAILABLE;
}

export function formatTime(value: string | Date | null | undefined): string {
  return parseDisplayDate(value)?.toLocaleTimeString() ?? DATE_UNAVAILABLE;
}
