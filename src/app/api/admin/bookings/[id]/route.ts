import { handleApiError, jsonOk, readJson, requireAdmin } from '@/lib/api';
import { updateBookingStatus } from '@/lib/bookings';
import { parseOrThrow, statusUpdateSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await requireAdmin();
    const { id } = await context.params;
    const { status } = parseOrThrow(statusUpdateSchema, await readJson(request));

    return jsonOk({ booking: await updateBookingStatus(id, status) });
  } catch (error) {
    return handleApiError(error);
  }
}
