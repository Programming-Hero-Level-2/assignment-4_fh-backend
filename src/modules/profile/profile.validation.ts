import { z } from 'zod';

export const CustomerProfileSchema = z.object({
  id: z.uuid(),
  name: z.string().trim().min(2).max(80),
  avatar: z.string().trim().url().optional().nullable(),
  phone: z.string().trim().min(7).max(20).optional().nullable(),
  address: z.string().trim().min(3).max(255).optional().nullable(),
  userId: z.uuid(),
  createdAt: z.date(),
  updatedAt: z.date(),
});

export const CreateCustomerProfileSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.email(),
  avatar: z.string().trim().url().optional().nullable(),
  phone: z.string().trim().min(7).max(20).optional().nullable(),
  address: z.string().trim().min(3).max(255).optional().nullable(),
});

export const UpdateCustomerProfileSchema =
  CreateCustomerProfileSchema.partial();

export type CustomerProfile = z.infer<typeof CustomerProfileSchema>;
export type CreateCustomerProfile = z.infer<typeof CreateCustomerProfileSchema>;
export type UpdateCustomerProfile = z.infer<typeof UpdateCustomerProfileSchema>;
