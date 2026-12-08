import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { ForbiddenError, UnauthorizedError } from '../errors/AppError.js';
import {
  AADHAAR_STATUS,
  USER_ACCOUNT_STATUS,
  USER_ROLES,
  User,
} from '../models/User.js';
import { toUserCreateResponse } from '../utils/dtoMapper.js';
import { createJwtToken } from '../utils/jwt.js';

const BCRYPT_ROUNDS = 10;

export async function registerUser(validatedData) {
  const hashedPassword = await bcrypt.hash(validatedData.userPassword, BCRYPT_ROUNDS);

  const user = await User.create({
    userFullName: validatedData.userFullName,
    userPassword: hashedPassword,
    phoneNumber: validatedData.phoneNumber,
    userDob: validatedData.userDob,
    userCity: validatedData.userCity,
    userState: validatedData.userState,
    userPincode: validatedData.userPincode,
    verificationStatus: AADHAAR_STATUS.NOT_VERIFIED,
    role: USER_ROLES.USER,
    accountStatus: USER_ACCOUNT_STATUS.ACTIVE,
  });

  return toUserCreateResponse(user);
}

export async function loginUser({ phoneNumber, userPassword }, env) {
  const user = await User.findOne({ phoneNumber }).select('+userPassword');
  if (!user) {
    throw new UnauthorizedError('Invalid phone number or password');
  }

  const passwordMatches = await bcrypt.compare(userPassword, user.userPassword);
  if (!passwordMatches) {
    throw new UnauthorizedError('Invalid phone number or password');
  }

  if (user.accountStatus === USER_ACCOUNT_STATUS.DELETED) {
    throw new ForbiddenError('This account has been deactivated.');
  }

  const token = createJwtToken(user, env);
  return {
    status: true,
    message: 'Login successful',
    token,
  };
}

export async function loginAdmin({ adminId, password }, env) {
  let user = null;

  if (mongoose.Types.ObjectId.isValid(adminId)) {
    user = await User.findById(adminId).select('+userPassword');
  } else {
    user = await User.findOne({ phoneNumber: adminId }).select('+userPassword');
  }

  if (!user) {
    throw new UnauthorizedError('Invalid admin credentials');
  }

  const passwordMatches = await bcrypt.compare(password, user.userPassword);
  if (!passwordMatches) {
    throw new UnauthorizedError('Invalid admin credentials');
  }

  if (user.accountStatus === USER_ACCOUNT_STATUS.DELETED) {
    throw new ForbiddenError('This account has been deactivated.');
  }

  if (user.role !== USER_ROLES.ADMIN) {
    throw new ForbiddenError('Access Denied: Administrator privileges required.');
  }

  const token = createJwtToken(user, env);
  return {
    status: true,
    message: 'Admin Login Successful',
    token,
  };
}
