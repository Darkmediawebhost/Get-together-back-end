import {
  deleteParticipant,
  getDashboardStats,
  getParticipant,
  listParticipants,
  setParticipantStatus,
  updateParticipant,
} from '../services/participant.service';
import { streamParticipantExport } from '../services/export.service';
import { asyncHandler } from '../utils/asyncHandler';
import { sendOk } from '../utils/http';

export const list = asyncHandler(async (req, res) => {
  sendOk(res, await listParticipants(req.query as never));
});

export const stats = asyncHandler(async (_req, res) => {
  sendOk(res, await getDashboardStats());
});

export const exportParticipants = asyncHandler(async (req, res) => {
  const query = req.query as {
    format: 'csv' | 'xlsx';
    q?: string;
    status?: 'pending' | 'approved' | 'rejected';
    printed?: 'true' | 'false';
    from?: string;
    to?: string;
    checkedIn?: 'true' | 'false';
  };
  await streamParticipantExport(res, query, query.format);
});

export const view = asyncHandler(async (req, res) => {
  sendOk(res, await getParticipant(req.params.id));
});

export const update = asyncHandler(async (req, res) => {
  sendOk(res, await updateParticipant(req.params.id, req.body, req.file));
});

export const approve = asyncHandler(async (req, res) => {
  sendOk(res, await setParticipantStatus(req.params.id, 'approved'));
});

export const reject = asyncHandler(async (req, res) => {
  sendOk(res, await setParticipantStatus(req.params.id, 'rejected'));
});

export const remove = asyncHandler(async (req, res) => {
  await deleteParticipant(req.params.id);
  sendOk(res, { deleted: true });
});
