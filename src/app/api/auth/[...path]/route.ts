import { NextResponse } from 'next/server';
import { getNeonAuth, hasNeonAuthConfig } from '@/lib/neon-auth';

export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ path: string[] }> };

function missingConfigResponse(): NextResponse {
  return NextResponse.json(
    { error: 'Neon Auth chưa được cấu hình trên máy chủ.' },
    { status: 503 }
  );
}

export async function GET(req: Request, context: RouteContext) {
  if (!hasNeonAuthConfig()) return missingConfigResponse();
  return getNeonAuth().handler().GET(req, context);
}

export async function POST(req: Request, context: RouteContext) {
  if (!hasNeonAuthConfig()) return missingConfigResponse();
  return getNeonAuth().handler().POST(req, context);
}

export async function PUT(req: Request, context: RouteContext) {
  if (!hasNeonAuthConfig()) return missingConfigResponse();
  return getNeonAuth().handler().PUT(req, context);
}

export async function DELETE(req: Request, context: RouteContext) {
  if (!hasNeonAuthConfig()) return missingConfigResponse();
  return getNeonAuth().handler().DELETE(req, context);
}

export async function PATCH(req: Request, context: RouteContext) {
  if (!hasNeonAuthConfig()) return missingConfigResponse();
  return getNeonAuth().handler().PATCH(req, context);
}
