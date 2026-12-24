type LogLevel = "info" | "warn" | "error";

function writeLog(level: LogLevel, event: string, error?: unknown): void {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    event,
    ...(error instanceof Error ? { errorName: error.name } : {}),
  };
  const output = JSON.stringify(entry);

  if (level === "error") {
    console.error(output);
  } else if (level === "warn") {
    console.warn(output);
  } else {
    console.info(output);
  }
}

export const logger = {
  info(event: string): void {
    writeLog("info", event);
  },
  warn(event: string): void {
    writeLog("warn", event);
  },
  error(event: string, error?: unknown): void {
    writeLog("error", event, error);
  },
};
