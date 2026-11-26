import express from 'express';
import { authenticate, requireRole } from '../../middlewares/auth';
import { profileController } from './profile.controller';

const router = express.Router();

router.post(
  '/',
  authenticate,
  requireRole('CUSTOMER', 'PROVIDER', 'ADMIN'),
  profileController.createProfile,
);
router.get(
  '/',
  authenticate,
  requireRole('CUSTOMER', 'PROVIDER', 'ADMIN'),
  profileController.getMyProfile,
);
router.patch(
  '/',
  authenticate,
  requireRole('CUSTOMER', 'PROVIDER', 'ADMIN'),
  profileController.updateMyProfile,
);

router.patch(
  '/password',
  authenticate,
  requireRole('CUSTOMER', 'PROVIDER', 'ADMIN'),
  profileController.updateUserPassword,
);

export const profileRoutes = router;
