import mongoose from 'mongoose';
import { ValidationError } from '../errors/AppError.js';
import {
  MAX_ITEM_QUANTITY,
  MAX_PRICE_PER_DAY_PAISE,
  MAX_SECURITY_DEPOSIT_PAISE,
} from '../models/Item.js';
import { MAX_REVIEW_COMMENT_LENGTH } from '../models/Review.js';
import {
  MAX_RENTAL_DURATION_MS,
  getNowLocalDateTime,
  parseDateOnly,
  parseLocalDateTime,
} from './dateTime.js';
import { parseRupeesToPaise } from './money.js';

export const PHONE_REGEX = /^[6-9][0-9]{9}$/;
export const PASSWORD_REGEX =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])(?=\S+$)(?=.*[@#$%^&+=!]).{8,}$/;
export const PINCODE_REGEX = /^[0-9]{6}$/;
export const AADHAAR_REGEX = /^[0-9]{12}$/;

function isNonEmptyString(val) {
  return typeof val === 'string' && val.trim().length > 0;
}

export function validateRegisterPayload(body, { appTimezone }) {
  const fieldErrors = {};
  const data = body && typeof body === 'object' ? body : {};

  if (!isNonEmptyString(data.userFullName)) {
    fieldErrors.userFullName = 'Full name is required';
  }

  if (typeof data.userPassword !== 'string' || !PASSWORD_REGEX.test(data.userPassword)) {
    fieldErrors.userPassword =
      'Password should contain atleast one small,one capital,one special character,and digit and minimum 8 character';
  }

  if (typeof data.phoneNumber !== 'string' || !PHONE_REGEX.test(data.phoneNumber)) {
    fieldErrors.phoneNumber = 'Phone number should contain 10 digits';
  }

  const dobResult = parseDateOnly(data.userDob, { timeZone: appTimezone });
  if (!dobResult.valid) {
    fieldErrors.userDob = dobResult.error;
  }

  if (!isNonEmptyString(data.userCity)) {
    fieldErrors.userCity = 'City is required';
  }

  if (!isNonEmptyString(data.userState)) {
    fieldErrors.userState = 'State is required';
  }

  if (typeof data.userPincode !== 'string' || !PINCODE_REGEX.test(data.userPincode)) {
    fieldErrors.userPincode = 'PIN code must be exactly 6 digits';
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new ValidationError(fieldErrors);
  }

  return {
    userFullName: data.userFullName.trim(),
    userPassword: data.userPassword,
    phoneNumber: data.phoneNumber,
    userDob: dobResult.value,
    userCity: data.userCity.trim(),
    userState: data.userState.trim(),
    userPincode: data.userPincode,
  };
}

export function validateLoginPayload(body) {
  const fieldErrors = {};
  const data = body && typeof body === 'object' ? body : {};

  if (typeof data.phoneNumber !== 'string' || !PHONE_REGEX.test(data.phoneNumber)) {
    fieldErrors.phoneNumber = 'Number should be 10 digits';
  }

  if (typeof data.userPassword !== 'string' || !PASSWORD_REGEX.test(data.userPassword)) {
    fieldErrors.userPassword =
      'Password should contain atleast one small,one capital,one special character,and digit and minimum 8 character';
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new ValidationError(fieldErrors);
  }

  return {
    phoneNumber: data.phoneNumber,
    userPassword: data.userPassword,
  };
}

export function validateAdminLoginPayload(body) {
  const fieldErrors = {};
  const data = body && typeof body === 'object' ? body : {};

  if (!isNonEmptyString(data.adminId)) {
    fieldErrors.adminId = 'Admin ID is required';
  }

  if (typeof data.password !== 'string' || data.password.length === 0) {
    fieldErrors.password = 'Password is required';
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new ValidationError(fieldErrors);
  }

  return {
    adminId: data.adminId.trim(),
    password: data.password,
  };
}

export function validateProfileUpdatePayload(body, { appTimezone }) {
  const fieldErrors = {};
  const data = body && typeof body === 'object' ? body : {};

  if (!isNonEmptyString(data.userFullName)) {
    fieldErrors.userFullName = 'Full name is required';
  }

  if (!isNonEmptyString(data.userCity)) {
    fieldErrors.userCity = 'City is required';
  }

  if (!isNonEmptyString(data.userState)) {
    fieldErrors.userState = 'State is required';
  }

  if (typeof data.userPincode !== 'string' || !PINCODE_REGEX.test(data.userPincode)) {
    fieldErrors.userPincode = 'PIN code must be exactly 6 digits';
  }

  const dobResult = parseDateOnly(data.userDob, { timeZone: appTimezone });
  if (!dobResult.valid) {
    fieldErrors.userDob = dobResult.error;
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new ValidationError(fieldErrors);
  }

  return {
    userFullName: data.userFullName.trim(),
    userCity: data.userCity.trim(),
    userState: data.userState.trim(),
    userPincode: data.userPincode,
    userDob: dobResult.value,
  };
}

export function validateAadhaarPayload(body) {
  const fieldErrors = {};
  const data = body && typeof body === 'object' ? body : {};

  if (typeof data.userAadhaar !== 'string' || !AADHAAR_REGEX.test(data.userAadhaar)) {
    fieldErrors.userAadhaar = 'Aadhaar must be 12 digits';
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new ValidationError(fieldErrors);
  }

  return {
    userAadhaar: data.userAadhaar,
  };
}

export function validateCategoryPayload(body) {
  const fieldErrors = {};
  const data = body && typeof body === 'object' ? body : {};

  if (!isNonEmptyString(data.categoryName)) {
    fieldErrors.categoryName = 'Category name is required';
  }

  if (typeof data.categoryImageUrl !== 'string') {
    fieldErrors.categoryImageUrl = 'Category image URL must be a string';
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new ValidationError(fieldErrors);
  }

  return {
    categoryName: data.categoryName.trim(),
    categoryImageUrl: data.categoryImageUrl.trim(),
  };
}

function parseSafeIntegerQuantity(rawQty) {
  if (typeof rawQty === 'number') {
    return Number.isSafeInteger(rawQty) ? rawQty : null;
  }
  if (typeof rawQty === 'string' && /^\d+$/.test(rawQty.trim())) {
    const parsed = Number(rawQty.trim());
    return Number.isSafeInteger(parsed) ? parsed : null;
  }
  return null;
}

export function validateItemPayload(body, { isUpdate = false } = {}) {
  const fieldErrors = {};
  const data = body && typeof body === 'object' ? body : {};

  if (!isNonEmptyString(data.itemName)) {
    fieldErrors.itemName = 'Item name is required';
  }

  if (
    data.itemDescription !== undefined &&
    data.itemDescription !== null &&
    typeof data.itemDescription !== 'string'
  ) {
    fieldErrors.itemDescription = 'Item description must be a string';
  }

  if (data.imageURl !== undefined && data.imageURl !== null && typeof data.imageURl !== 'string') {
    fieldErrors.imageURl = 'Image URL must be a string';
  }

  let uniqueCategoryIds = [];
  if (!Array.isArray(data.categorySet)) {
    fieldErrors.categorySet = 'categorySet must be an array of category IDs';
  } else {
    const invalidCat = data.categorySet.find(
      (id) => typeof id !== 'string' || !mongoose.Types.ObjectId.isValid(id)
    );
    if (invalidCat !== undefined) {
      fieldErrors.categorySet = 'One or more category IDs are invalid';
    } else {
      uniqueCategoryIds = [...new Set(data.categorySet)].sort((a, b) => a.localeCompare(b));
    }
  }

  const minQty = isUpdate ? 0 : 1;
  const qty = parseSafeIntegerQuantity(data.itemQuantity);
  if (qty === null || qty < minQty || qty > MAX_ITEM_QUANTITY) {
    fieldErrors.itemQuantity = `itemQuantity must be an integer between ${minQty} and ${MAX_ITEM_QUANTITY}`;
  }

  let pricePerDayPaise;
  try {
    pricePerDayPaise = parseRupeesToPaise(data.pricePerDay, {
      fieldName: 'pricePerDay',
      minPaise: 100,
      maxPaise: MAX_PRICE_PER_DAY_PAISE,
    });
  } catch (err) {
    if (err instanceof ValidationError) {
      Object.assign(fieldErrors, err.fieldErrors);
    } else {
      throw err;
    }
  }

  let securityDepositPaise = 0;
  if (
    data.securityDeposit !== undefined &&
    data.securityDeposit !== null &&
    data.securityDeposit !== ''
  ) {
    try {
      securityDepositPaise = parseRupeesToPaise(data.securityDeposit, {
        fieldName: 'securityDeposit',
        minPaise: 0,
        maxPaise: MAX_SECURITY_DEPOSIT_PAISE,
      });
    } catch (err) {
      if (err instanceof ValidationError) {
        Object.assign(fieldErrors, err.fieldErrors);
      } else {
        throw err;
      }
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new ValidationError(fieldErrors);
  }

  return {
    itemName: data.itemName.trim(),
    itemDescription: typeof data.itemDescription === 'string' ? data.itemDescription : '',
    imageURl: typeof data.imageURl === 'string' ? data.imageURl.trim() : '',
    categorySet: uniqueCategoryIds,
    itemQuantity: qty,
    pricePerDayPaise,
    securityDepositPaise,
  };
}

export function validateRentPayload(body, { appTimezone = 'Asia/Kolkata', nowMs = Date.now() } = {}) {
  const fieldErrors = {};
  const data = body && typeof body === 'object' ? body : {};

  if (typeof data.itemId !== 'string' || !mongoose.Types.ObjectId.isValid(data.itemId.trim())) {
    fieldErrors.itemId = 'Valid itemId is required';
  }

  const qty = parseSafeIntegerQuantity(data.quantity);
  if (qty === null || qty < 1 || qty > MAX_ITEM_QUANTITY) {
    fieldErrors.quantity = `quantity must be an integer between 1 and ${MAX_ITEM_QUANTITY}`;
  }

  const rentParsed = parseLocalDateTime(data.rentTime, 'rentTime');
  if (!rentParsed.valid) {
    fieldErrors.rentTime = rentParsed.error;
  }

  const returnParsed = parseLocalDateTime(data.returnTime, 'returnTime');
  if (!returnParsed.valid) {
    fieldErrors.returnTime = returnParsed.error;
  }

  if (rentParsed.valid && returnParsed.valid) {
    const nowLocal = getNowLocalDateTime(appTimezone, nowMs);
    if (rentParsed.ms < nowLocal.ms) {
      fieldErrors.rentTime = 'Rental start time cannot be in the past.';
    }
    const durationMs = returnParsed.ms - rentParsed.ms;
    if (durationMs <= 0) {
      fieldErrors.returnTime = 'Return time must be strictly after the rental start time.';
    } else if (durationMs > MAX_RENTAL_DURATION_MS) {
      fieldErrors.returnTime = 'Rental duration cannot exceed 3650 days.';
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new ValidationError(fieldErrors);
  }

  return {
    itemId: data.itemId.trim(),
    quantity: qty,
    rentTime: rentParsed.value,
    rentTimeMs: rentParsed.ms,
    returnTime: returnParsed.value,
    returnTimeMs: returnParsed.ms,
  };
}

export function validateReviewPayload(body) {
  const fieldErrors = {};
  const data = body && typeof body === 'object' ? body : {};

  if (
    typeof data.transactionId !== 'string' ||
    !mongoose.Types.ObjectId.isValid(data.transactionId.trim())
  ) {
    fieldErrors.transactionId = 'Valid transactionId is required';
  }

  let normalizedItemId = null;
  if (data.itemId !== undefined && data.itemId !== null && data.itemId !== '') {
    if (typeof data.itemId !== 'string' || !mongoose.Types.ObjectId.isValid(data.itemId.trim())) {
      fieldErrors.itemId = 'Valid itemId is required';
    } else {
      normalizedItemId = data.itemId.trim();
    }
  }

  let ratingVal = null;
  if (typeof data.rating === 'number' && Number.isSafeInteger(data.rating)) {
    ratingVal = data.rating;
  } else if (typeof data.rating === 'string' && /^\d+$/.test(data.rating.trim())) {
    ratingVal = Number(data.rating.trim());
  }

  if (ratingVal === null) {
    fieldErrors.rating = 'Rating cannot be null';
  } else if (ratingVal < 1) {
    fieldErrors.rating = 'Rating must be at least 1';
  } else if (ratingVal > 5) {
    fieldErrors.rating = 'Rating cannot be more than 5';
  }

  let commentVal = '';
  if (data.comment !== undefined && data.comment !== null) {
    if (typeof data.comment !== 'string') {
      fieldErrors.comment = 'Comment must be a string';
    } else {
      commentVal = data.comment.trim();
      if (commentVal.length > MAX_REVIEW_COMMENT_LENGTH) {
        fieldErrors.comment = `Comment must not exceed ${MAX_REVIEW_COMMENT_LENGTH} characters`;
      }
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new ValidationError(fieldErrors);
  }

  return {
    transactionId: data.transactionId.trim(),
    itemId: normalizedItemId,
    rating: ratingVal,
    comment: commentVal,
  };
}
