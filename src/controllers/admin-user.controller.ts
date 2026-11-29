import { getAdmin } from '../middleware/auth';
import { createAdmin, deleteAdmin, listAdmins, updateAdmin } from '../services/admin-user.service';
import { asyncHandler } from '../utils/asyncHandler';
import { sendOk } from '../utils/http';

export const list = asyncHandler(async (_req, res) => {
  sendOk(res, await listAdmins());
});

export const create = asyncHandler(async (req, res) => {
  sendOk(res, await createAdmin(req.body), 201);
});

export const update = asyncHandler(async (req, res) => {
  const actor = getAdmin(req);
  sendOk(res, await updateAdmin(req.params.id, actor.sub, req.body));
});

export const remove = asyncHandler(async (req, res) => {
  const actor = getAdmin(req);
  await deleteAdmin(req.params.id, actor.sub);
  sendOk(res, { deleted: true });
});
