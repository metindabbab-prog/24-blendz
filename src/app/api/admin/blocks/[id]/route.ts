import { handleApiError, jsonOk, requireAdmin } from '@/lib/api';
import { deleteBlock } from '@/lib/blocks';

export const dynamic = 'force-dynamic';

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await requireAdmin();
    const { id } = await context.params;
    await deleteBlock(id);
    return jsonOk({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
