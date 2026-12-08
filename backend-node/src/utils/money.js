import { ValidationError } from '../errors/AppError.js';
import { MS_PER_DAY } from './dateTime.js';

const DECIMAL_MONEY_REGEX = /^\d+(?:\.(\d{1,2}))?$/;

/**
 * Parses a Rupee amount (number or decimal string, up to 2 decimal places)
 * into exact integer paise using BigInt string splitting (no Math.round(Number(val) * 100)).
 */
export function parseRupeesToPaise(
  rawValue,
  { fieldName = 'amount', minPaise = 0, maxPaise = Number.MAX_SAFE_INTEGER } = {}
) {
  if (typeof rawValue !== 'number' && typeof rawValue !== 'string') {
    throw new ValidationError({
      [fieldName]: `${fieldName} must be a valid non-negative number`,
    });
  }

  let normalized;
  if (typeof rawValue === 'number') {
    if (!Number.isFinite(rawValue) || rawValue < 0) {
      throw new ValidationError({
        [fieldName]: `${fieldName} must be a finite non-negative number`,
      });
    }
    normalized = rawValue.toString();
    if (normalized.includes('e') || normalized.includes('E')) {
      throw new ValidationError({
        [fieldName]: `${fieldName} is out of supported decimal range`,
      });
    }
  } else {
    normalized = rawValue.trim();
  }

  const match = DECIMAL_MONEY_REGEX.exec(normalized);
  if (!match) {
    throw new ValidationError({
      [fieldName]: `${fieldName} must be a non-negative amount with at most 2 decimal places`,
    });
  }

  const [wholePart, fracPart = ''] = normalized.split('.');
  const paiseBig = BigInt(wholePart) * 100n + BigInt(fracPart.padEnd(2, '0'));

  if (paiseBig < BigInt(minPaise)) {
    const minRupees = (minPaise / 100).toFixed(minPaise % 100 === 0 ? 0 : 2);
    throw new ValidationError({
      [fieldName]: `${fieldName} must be at least ${minRupees}`,
    });
  }

  if (paiseBig > BigInt(maxPaise) || paiseBig > BigInt(Number.MAX_SAFE_INTEGER)) {
    const maxRupees = Math.floor(maxPaise / 100);
    throw new ValidationError({
      [fieldName]: `${fieldName} must not exceed ${maxRupees}`,
    });
  }

  const paiseNum = Number(paiseBig);
  if (!Number.isSafeInteger(paiseNum)) {
    throw new ValidationError({
      [fieldName]: `${fieldName} exceeds safe integer precision`,
    });
  }

  return paiseNum;
}

/**
 * Display-only Rupee number conversion for React UI compatibility.
 * Never use the returned floating-point value for backend arithmetic.
 */
export function paiseToDisplayRupees(paise) {
  return paise / 100;
}

/**
 * Preserves exact Spring Boot billing rule:
 * days = Math.max(1, Math.floor(durationMs / 86_400_000))
 * Performs integer-paise arithmetic via BigInt and excludes securityDeposit from totalCost.
 */
export function calculateRentalCostPaise({
  pricePerDayPaise,
  durationMs,
  quantity,
  maxTotalCostPaise = 1_000_000_000_000,
}) {
  if (!Number.isSafeInteger(pricePerDayPaise) || pricePerDayPaise < 100) {
    throw new ValidationError({ itemId: 'Item daily price is invalid' });
  }
  if (!Number.isSafeInteger(quantity) || quantity < 1) {
    throw new ValidationError({ quantity: 'Quantity must be at least 1' });
  }
  if (!Number.isFinite(durationMs) || durationMs <= 0) {
    throw new ValidationError({ returnTime: 'Return time must be strictly after rental start time.' });
  }

  const days = Math.max(1, Math.floor(durationMs / MS_PER_DAY));
  const totalBig = BigInt(pricePerDayPaise) * BigInt(days) * BigInt(quantity);

  if (totalBig > BigInt(maxTotalCostPaise) || totalBig > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new ValidationError({
      quantity: 'Calculated rental total cost exceeds maximum permitted transaction limit.',
    });
  }

  return {
    days,
    totalCostPaise: Number(totalBig),
  };
}
