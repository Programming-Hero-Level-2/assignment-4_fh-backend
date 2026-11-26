import { id } from 'zod/v4/locales';
import { prisma } from '../../lib/prisma';
import { ApiError } from '../../utils/ApiError';
import { generateHash, hashMatched } from '../../utils/hashing';
import { userService } from '../user/user.service';
import {
  CreateCustomerProfile,
  UpdateCustomerProfile,
} from './profile.validation';

const customerProfileInclude = {
  user: {
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      status: true,
      createdAt: true,
    },
  },
  _count: {
    select: {
      orders: true,
      reviews: true,
    },
  },
} as const;

const getMyProfile = async (userId: string) => {
  const profile = await prisma.customerProfile.findUnique({
    where: { userId },
    include: customerProfileInclude,
  });

  if (!profile) {
    const user = await userService.findById(userId);

    if (!user) {
      throw new ApiError(404, 'User not found');
    }

    return {
      id: null,
      name: user.name,
      email: user.email,
      avatar: null,
      phone: null,
      address: null,
      createdAt: user.createdAt,
      orders: 0,
      reviews: 0,
    };
  }

  return {
    id: profile.id,
    name: profile.user.name,
    email: profile.user.email,
    avatar: profile.avatar,
    phone: profile.phone,
    address: profile.address,
    createdAt: profile.user.createdAt,
    orders: profile._count.orders,
    reviews: profile._count.reviews,
  };
};

const createProfile = async (userId: string, data: CreateCustomerProfile) => {
  const [existingUser, existingProfile] = await Promise.all([
    userService.findById(userId),
    prisma.customerProfile.findUnique({ where: { userId } }),
  ]);

  if (!existingUser) {
    throw new ApiError(404, 'User not found');
  }

  if (existingProfile) {
    throw new ApiError(409, 'Customer profile already exists');
  }

  const profile = await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: {
        name: data.name,
        email: data.email,
      },
    });

    return tx.customerProfile.create({
      data: {
        userId,
        avatar: data.avatar,
        phone: data.phone,
        address: data.address,
      },
      include: customerProfileInclude,
    });
  });

  return {
    id: profile.id,
    name: profile.user.name,
    email: profile.user.email,
    avatar: profile.avatar,
    phone: profile.phone,
    address: profile.address,
    createdAt: profile.createdAt,
    // orders: profile._count.orders,
    // reviews: profile._count.reviews,
  };
};

const updateMyProfile = async (userId: string, data: UpdateCustomerProfile) => {
  const existingProfile = await prisma.customerProfile.findUnique({
    where: { userId },
    select: { id: true },
  });

  if (!existingProfile) {
    throw new ApiError(404, 'Customer profile not found');
  }

  const profile = await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: {
        ...(data.name !== undefined && { name: data.name }),
        ...(data.email !== undefined && { email: data.email }),
      },
    });

    return tx.customerProfile.update({
      where: { userId },
      data: {
        avatar: data.avatar,
        phone: data.phone,
        address: data.address,
      },
      include: customerProfileInclude,
    });
  });

  return {
    name: profile.user.name,
    email: profile.user.email,
    avatar: profile.avatar,
    phone: profile.phone,
    address: profile.address,
    updateAt: profile.updatedAt,
  };
};

// const updateMyProfile = async (userId: string, data: UpdateCustomerProfile) => {
//   const profile = await prisma.$transaction(async (tx) => {
//     // Update user (always)
//     const user = await tx.user.update({
//       where: { id: userId },
//       data: {
//         ...(data.name !== undefined && { name: data.name }),
//         ...(data.email !== undefined && { email: data.email }),
//       },
//     });

//     // Upsert profile (update if exists, create if not)
//     const customerProfile = await tx.customerProfile.upsert({
//       where: { userId }, // must be UNIQUE
//       update: {
//         avatar: data.avatar,
//         phone: data.phone,
//         address: data.address,
//       },
//       create: {
//         userId,
//         avatar: data.avatar,
//         phone: data.phone,
//         address: data.address,
//       },
//       include: customerProfileInclude,
//     });

//     return { user, customerProfile };
//   });

//   return {
//     name: profile.user.name,
//     email: profile.user.email,
//     avatar: profile.customerProfile.avatar,
//     phone: profile.customerProfile.phone,
//     address: profile.customerProfile.address,
//     updatedAt: profile.customerProfile.updatedAt,
//   };
// };
const findProfileIdByUserId = async (
  userId: string,
): Promise<string | null> => {
  const profile = await prisma.customerProfile.findUnique({
    where: { userId },
    select: { id: true },
  });

  return profile?.id ?? null;
};

const updatePassword = async (
  userId: string,
  currentPassword: string,
  newPassword: string,
) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
  });

  if (!user) {
    throw new ApiError(404, 'User not found');
  }

  const passwordMatched = await hashMatched(currentPassword, user.password);

  if (!passwordMatched) {
    throw new ApiError(400, 'Current password is incorrect');
  }

  const hashedNewPassword = await generateHash(newPassword);

  const updatedUser = await prisma.user.update({
    where: { id: userId },
    data: { password: hashedNewPassword },
  });

  return {
    id: updatedUser.id,
    name: updatedUser.name,
    email: updatedUser.email,
    updatedAt: updatedUser.updatedAt,
  };
};
export const profileService = {
  getMyProfile,
  createProfile,
  updateMyProfile,
  updatePassword,
  findProfileIdByUserId,
};
