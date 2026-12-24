import { NextResponse } from "next/server";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import {
  assertGmailSyncCronSecret,
  processGmailSyncJobs,
} from "@/services/gmail-sync.service";

export async function POST(request: Request) {
  try {
    assertGmailSyncCronSecret(request.headers.get("authorization"));
    const result = await processGmailSyncJobs();
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    if (error instanceof AppError) {
      if (error.statusCode >= 500) {
        logger.error(`gmail_sync.endpoint_failed:${error.code}`);
      }
      return NextResponse.json(
        { ok: false, error: error.message },
        { status: error.statusCode },
      );
    }
    logger.error("gmail_sync.endpoint_failed:unexpected");
    return NextResponse.json(
      { ok: false, error: "Gmail synchronization failed." },
      { status: 500 },
    );
  }
}
