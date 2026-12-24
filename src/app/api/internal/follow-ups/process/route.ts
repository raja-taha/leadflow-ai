import { NextResponse } from "next/server";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import {
  assertFollowupCronSecret,
  processFollowupAutomation,
} from "@/services/followup-automation.service";

export async function POST(request: Request) {
  try {
    assertFollowupCronSecret(request.headers.get("authorization"));
    const result = await processFollowupAutomation();
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    if (error instanceof AppError) {
      if (error.statusCode >= 500) {
        logger.error(`followup_automation.endpoint_failed:${error.code}`);
      }
      return NextResponse.json(
        { ok: false, error: error.message },
        { status: error.statusCode },
      );
    }
    logger.error("followup_automation.endpoint_failed:unexpected");
    return NextResponse.json(
      { ok: false, error: "Follow-up processing failed." },
      { status: 500 },
    );
  }
}
