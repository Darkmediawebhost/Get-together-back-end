import { Router } from 'express';
import adminUserRoutes from './admin-user.routes';
import authRoutes from './auth.routes';
import badgeRoutes from './badge.routes';
import checkinRoutes from './checkin.routes';
import participantRoutes from './participant.routes';
import publicRoutes from './public.routes';
import settingsRoutes from './settings.routes';

const router = Router();

router.use(publicRoutes);
router.use('/admin', authRoutes);
router.use('/admin/participants', participantRoutes);
router.use('/admin/badges', badgeRoutes);
router.use('/admin/settings', settingsRoutes);
router.use('/admin/admins', adminUserRoutes);
router.use('/checkin', checkinRoutes);

export default router;
