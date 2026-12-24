import "server-only";

import { redirect } from "next/navigation";
import { isAppError } from "@/server/errors/app-error";
import { requireManagerWorkspaceOperator } from "@/server/services/auth.service";

// Pages can render before their parent layout completes its subscription check.
// Keep the server/API guard authoritative and give page requests the same redirect.
export async function requireManagerPageWorkspaceOperator() {
  try {
    return await requireManagerWorkspaceOperator();
  } catch (error) {
    if (isAppError(error) && error.code === "BUSINESS_SUBSCRIPTION_REQUIRED") {
      redirect("/manager/subscription");
    }

    throw error;
  }
}
