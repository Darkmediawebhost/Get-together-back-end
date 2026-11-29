import { asyncHandler } from '../utils/asyncHandler';
import { sendOk } from '../utils/http';
import { getPublicRegistration, registerParticipant } from '../services/registration.service';
import { getSettings, toSettingsDto } from '../services/settings.service';

export const register = asyncHandler(async (req, res) => {
  const result = await registerParticipant(req.body, req.file);
  sendOk(res, result, 201);
});

export const getRegistration = asyncHandler(async (req, res) => {
  const key = String(req.query.key ?? '');
  const result = await getPublicRegistration(req.params.registrationId, key);
  sendOk(res, result);
});

export const eventInfo = asyncHandler(async (_req, res) => {
  const settings = await getSettings();
  sendOk(res, toSettingsDto(settings));
});

export const health = asyncHandler(async (_req, res) => {
  sendOk(res, { status: 'ok', time: new Date().toISOString() });
});
