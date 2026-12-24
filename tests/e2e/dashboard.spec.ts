import { expect, test } from "@playwright/test";

test("dashboard loads and health endpoint responds", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Welcome to LeadFlow AI" }),
  ).toBeVisible();

  const healthResponse = await page.request.get("/api/health");
  await expect(healthResponse).toBeOK();
  await expect(healthResponse.json()).resolves.toEqual({ status: "ok" });
});
