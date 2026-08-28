import { handleApiError, jsonOk, readJson, requireAdmin } from '@/lib/api';
import { ApiError } from '@/lib/errors';
import { getSchedule, ScheduleValidationError, updateSchedule } from '@/lib/schedule';
import { parseOrThrow, scheduleUpdateSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await requireAdmin();
    return jsonOk({ schedule: await getSchedule() });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PUT(request: Request) {
  try {
    await requireAdmin();
    const { days } = parseOrThrow(scheduleUpdateSchema, await readJson(request));

    try {
      return jsonOk({ schedule: await updateSchedule(days) });
    } catch (error) {
      if (error instanceof ScheduleValidationError) {
        throw new ApiError('VALIDATION_FAILED', { message: error.message });
      }
      throw error;
    }
  } catch (error) {
    return handleApiError(error);
  }
}
