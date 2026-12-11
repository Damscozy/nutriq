/** Unit conversion. The API always speaks metric (cm, kg); the UI converts for imperial users. */
const CM_PER_INCH = 2.54;
const KG_PER_LB = 0.45359237;

export function cmToFeetInches(cm: number): { feet: number; inches: number } {
  const totalInches = Math.round(cm / CM_PER_INCH);
  return { feet: Math.floor(totalInches / 12), inches: totalInches % 12 };
}

export function feetInchesToCm(feet: number, inches: number): number {
  return round1((feet * 12 + inches) * CM_PER_INCH);
}

export function kgToLb(kg: number): number {
  return round1(kg / KG_PER_LB);
}

export function lbToKg(lb: number): number {
  return round1(lb * KG_PER_LB);
}

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function formatWeight(kg: number | null | undefined, unit: 'metric' | 'imperial'): string {
  if (kg == null) return '—';
  return unit === 'imperial' ? `${kgToLb(kg)} lb` : `${round1(kg)} kg`;
}

export function formatHeight(cm: number | null | undefined, unit: 'metric' | 'imperial'): string {
  if (cm == null) return '—';
  if (unit === 'imperial') {
    const { feet, inches } = cmToFeetInches(cm);
    return `${feet}′ ${inches}″`;
  }
  return `${Math.round(cm)} cm`;
}
