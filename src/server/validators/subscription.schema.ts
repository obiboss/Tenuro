import { z } from "zod";

export const businessSubscriptionCheckoutSchema = z.object({
  workspaceType: z.enum(["manager", "developer"]),
  billingInterval: z.enum(["monthly", "annual"]),
  managerPlanTier: z.enum(["starter", "premium"]).optional(),
  billingEmail: z
    .string()
    .trim()
    .min(1, "Enter a billing email address.")
    .email("Enter a valid billing email address."),
}).superRefine((value, context) => {
  if (value.managerPlanTier === "starter" &&
      (value.workspaceType !== "manager" || value.billingInterval !== "monthly"))
    context.addIssue({
      code: "custom",
      path: ["managerPlanTier"],
      message: "Starter is available monthly for Manager companies only.",
    });
});

export const businessSubscriptionManageSchema = z.object({
  workspaceType: z.enum(["manager", "developer"]),
});
