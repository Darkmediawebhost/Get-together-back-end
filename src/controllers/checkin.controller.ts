import { getAdmin } from '../middleware/auth';
import { confirmCheckIn, resetCheckIn, searchForCheckIn, verifyCheckIn } from '../services/checkin.service';
import { asyncHandler } from '../utils/asyncHandler';
import { sendOk } from '../utils/http';

export const verify = asyncHandler(async (req, res) => {
  sendOk(res, await verifyCheckIn(req.body.qrToken));
});

export const confirm = asyncHandler(async (req, res) => {
  const admin = getAdmin(req);
  sendOk(res, await confirmCheckIn(req.body, admin.sub));
});

export const reset = asyncHandler(async (req, res) => {
  sendOk(res, await resetCheckIn(req.body.participantId));
});

export const search = asyncHandler(async (req, res) => {
  sendOk(res, await searchForCheckIn(String(req.query.q ?? '')));
});
