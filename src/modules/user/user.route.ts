import express from 'express';
import { userController } from './user.controller';
import { authenticate, requireRole } from '../../middlewares/auth';

const router = express.Router();

router
  .post('/', authenticate, requireRole('ADMIN'), userController.createUser)
  .get('/', authenticate, requireRole('ADMIN'), userController.getAllUsers)
  .get('/:id', authenticate, requireRole('ADMIN'), userController.getUser)
  .patch('/:id', authenticate, requireRole('ADMIN'), userController.updateUser)
  .delete(
    '/:id',
    authenticate,
    requireRole('ADMIN'),
    userController.deleteUser,
  );

export { router as userRouter };
