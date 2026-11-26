import { ApiError } from '../../utils/ApiError';
import { ApiResponse } from '../../utils/ApiResponse';
import { asyncHandler } from '../../utils/asyncHandler';
import {
  CreateCustomerProfileSchema,
  UpdateCustomerProfileSchema,
} from './profile.validation';
import { profileService } from './profile.service';

const createProfile = asyncHandler(async (req, res) => {
  if (!req.user) throw new ApiError(401, 'Unauthorized');

  const data = CreateCustomerProfileSchema.parse(req.body);
  const profile = await profileService.createProfile(req.user.userId, data);

  res
    .status(201)
    .json(
      new ApiResponse(201, 'Customer profile created successfully', profile),
    );
});

const getMyProfile = asyncHandler(async (req, res) => {
  if (!req.user) throw new ApiError(401, 'Unauthorized');

  const profile = await profileService.getMyProfile(req.user.userId);
  console.log('Retrieved profile:', profile);
  res
    .status(200)
    .json(
      new ApiResponse(200, 'Customer profile retrieved successfully', profile),
    );
});

const updateMyProfile = asyncHandler(async (req, res) => {
  if (!req.user) throw new ApiError(401, 'Unauthorized');

  const data = UpdateCustomerProfileSchema.parse(req.body);
  const profile = await profileService.updateMyProfile(req.user.userId, data);

  res
    .status(200)
    .json(
      new ApiResponse(200, 'Customer profile updated successfully', profile),
    );
});

const updateUserPassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;

  const userId = req.user?.userId;

  const updatePassword = await profileService.updatePassword(
    userId!,
    currentPassword,
    newPassword,
  );

  res
    .status(200)
    .json(
      new ApiResponse(200, 'Password updated successfully', updatePassword),
    );
});

export const profileController = {
  createProfile,
  getMyProfile,
  updateMyProfile,
  updateUserPassword,
};
