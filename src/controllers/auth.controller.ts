import { getAdmin } from '../middleware/auth';
import { clearAuthCookie, getProfile, login, setAuthCookie } from '../services/auth.service';
import { asyncHandler } from '../utils/asyncHandler';
import { sendOk } from '../utils/http';

export const loginAdmin = asyncHandler(async (req, res) => {
  const result = await login(req.body.username || req.body.email, req.body.password);
  setAuthCookie(res, result.token);
  sendOk(res, result.admin);
});

export const logoutAdmin = asyncHandler(async (_req, res) => {
  clearAuthCookie(res);
  sendOk(res, { loggedOut: true });
});

export const me = asyncHandler(async (req, res) => {
  const admin = getAdmin(req);
  sendOk(res, await getProfile(admin.sub));
});
