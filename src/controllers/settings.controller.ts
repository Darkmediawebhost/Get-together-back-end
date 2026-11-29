import { getSettings, toSettingsDto, updateSettings } from '../services/settings.service';
import { asyncHandler } from '../utils/asyncHandler';
import { sendOk } from '../utils/http';

export const viewSettings = asyncHandler(async (_req, res) => {
  sendOk(res, toSettingsDto(await getSettings()));
});

export const patchSettings = asyncHandler(async (req, res) => {
  sendOk(res, toSettingsDto(await updateSettings(req.body)));
});
