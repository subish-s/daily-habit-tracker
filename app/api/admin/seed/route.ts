import { NextRequest, NextResponse } from 'next/server';
import { requireAdminWithRole, requireCsrfCheck } from '@/lib/admin-middleware';
import { seedThemesSimple } from '@/lib/seed-themes-simple';

export async function POST(request: NextRequest) {
  try {
    requireAdminWithRole(request, ['super_admin', 'admin']);
    requireCsrfCheck(request);

    const result = await seedThemesSimple();

    return NextResponse.json({
      success: true,
      message: 'Database seeded successfully',
      data: result,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    if (message === 'Unauthorized') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (message.startsWith('Forbidden') || message.startsWith('CSRF')) {
      return NextResponse.json({ error: message }, { status: 403 });
    }
    console.error('Seed database error:', error);
    return NextResponse.json({ error: 'Failed to seed database' }, { status: 500 });
  }
}
