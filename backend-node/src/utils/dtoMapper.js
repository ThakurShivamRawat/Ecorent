import { paiseToDisplayRupees } from './money.js';

/**
 * Safe DTO mappers matching Spring Boot response shapes while omitting sensitive secrets.
 * Note: userPassword is never returned on POST /register or any other endpoint.
 */
export function toUserCreateResponse(user) {
  return {
    userId: user._id.toString(),
    userFullName: user.userFullName,
    phoneNumber: user.phoneNumber,
    userDob: user.userDob,
    userCity: user.userCity,
    userState: user.userState,
    userPincode: user.userPincode,
    verificationStatus: user.verificationStatus,
  };
}

export function maskAadhaar(aadhaar) {
  if (!aadhaar || typeof aadhaar !== 'string' || aadhaar.length < 4) {
    return null;
  }
  return `XXXXXXXX${aadhaar.slice(-4)}`;
}

export function toProfileInfoDto(user, { includeAccountStatus = false } = {}) {
  const dto = {
    userId: user._id.toString(),
    userFullName: user.userFullName,
    userAadhaar: maskAadhaar(user.userAadhaar),
    userDob: user.userDob,
    userCity: user.userCity,
    userState: user.userState,
    userPincode: user.userPincode,
    phoneNumber: user.phoneNumber,
    verificationStatus: user.verificationStatus,
  };

  if (includeAccountStatus) {
    dto.accountStatus = user.accountStatus;
  }

  return dto;
}

export function toCategoryDto(category) {
  return {
    categoryId: category._id.toString(),
    categoryName: category.categoryName,
    categoryImageUrl: category.categoryImageUrl || '',
  };
}

function mapCategorySet(categorySet = []) {
  return categorySet
    .filter((cat) => cat && typeof cat === 'object' && cat._id)
    .map(toCategoryDto);
}

export function toItemAddUpdateResponseDto(item) {
  return {
    itemId: item._id.toString(),
    imageURl: item.imageURl || '',
    itemDescription: item.itemDescription || '',
    status: item.status,
    categorySet: mapCategorySet(item.categorySet),
    itemQuantity: item.itemQuantity,
    pricePerDay: paiseToDisplayRupees(item.pricePerDayPaise),
    securityDeposit: paiseToDisplayRupees(item.securityDepositPaise),
  };
}

export function toItemDisplayResponseDto(item, { ownerPhoneNumber = null } = {}) {
  const ownerObj = item.owner && typeof item.owner === 'object' ? item.owner : null;
  const ownerId = ownerObj?._id ? ownerObj._id.toString() : item.owner?.toString();

  return {
    itemId: item._id.toString(),
    itemName: item.itemName,
    itemDescription: item.itemDescription || '',
    imageURl: item.imageURl || '',
    categorySet: mapCategorySet(item.categorySet),
    owner: ownerId
      ? {
          ownerId,
          ownerName: ownerObj?.userFullName ?? item.ownerSnapshot?.ownerName ?? '',
          userCity: ownerObj?.userCity ?? item.ownerSnapshot?.userCity ?? '',
          userState: ownerObj?.userState ?? item.ownerSnapshot?.userState ?? '',
          phoneNumber: ownerPhoneNumber,
        }
      : null,
    itemStatus: item.status,
    itemQuantity: item.itemQuantity,
    pricePerDay: paiseToDisplayRupees(item.pricePerDayPaise),
    securityDeposit: paiseToDisplayRupees(item.securityDepositPaise),
  };
}

export function toSearchResultDto(item) {
  const ownerObj = item.owner && typeof item.owner === 'object' ? item.owner : null;
  return {
    itemId: item._id.toString(),
    itemName: item.itemName,
    imageURl: item.imageURl || '',
    pricePerDay: paiseToDisplayRupees(item.pricePerDayPaise),
    userCity: ownerObj?.userCity ?? item.ownerSnapshot?.userCity ?? '',
    userState: ownerObj?.userState ?? item.ownerSnapshot?.userState ?? '',
    status: item.status,
  };
}

export function toTransactionDto(tx) {
  const itemObj = tx.item && typeof tx.item === 'object' ? tx.item : null;
  const itemId = itemObj?._id ? itemObj._id.toString() : tx.item?.toString();
  const borrowerObj = tx.borrower && typeof tx.borrower === 'object' ? tx.borrower : null;
  const borrowerId = borrowerObj?._id ? borrowerObj._id.toString() : tx.borrower?.toString();

  return {
    transactionId: tx._id.toString(),
    paymentStatus: tx.paymentStatus,
    rentalStatus: tx.rentalStatus,
    cancellationReason: tx.cancellationReason,
    transactionTime: tx.transactionTime,
    itemId,
    itemName: itemObj?.itemName ?? '',
    borrowerId,
    rentTime: tx.rentTime,
    returnTime: tx.returnTime,
    totalCost: paiseToDisplayRupees(tx.totalCostPaise),
    securityDepositSnapshot: paiseToDisplayRupees(tx.securityDepositSnapshotPaise ?? 0),
    isDamaged: Boolean(tx.isDamaged),
    damagedQuantity: tx.damagedQuantity ?? 0,
    quantity: tx.quantity,
  };
}

export function toReviewDto(review) {
  const reviewerObj =
    review.reviewer && typeof review.reviewer === 'object' ? review.reviewer : null;
  const reviewerId = reviewerObj?._id ? reviewerObj._id.toString() : review.reviewer?.toString();
  const itemObj = review.item && typeof review.item === 'object' ? review.item : null;
  const itemId = itemObj?._id ? itemObj._id.toString() : review.item?.toString();
  const txObj =
    review.transaction && typeof review.transaction === 'object' ? review.transaction : null;
  const transactionId = txObj?._id ? txObj._id.toString() : review.transaction?.toString();

  return {
    reviewId: review._id.toString(),
    transactionId,
    rating: review.rating,
    comment: review.comment ?? '',
    reviewerId,
    reviewerName: reviewerObj?.userFullName ?? '',
    itemId,
  };
}
