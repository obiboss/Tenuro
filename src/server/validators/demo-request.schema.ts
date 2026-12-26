import { z } from "zod";

export const demoWorkspaceTypeSchema = z.enum(["manager", "developer"]);

export const demoTimeWindowSchema = z.enum(["morning", "afternoon", "evening"]);

export const demoRequestStatusSchema = z.enum([
  "pending",
  "contacted",
  "scheduled",
  "completed",
  "cancelled",
]);

const nigeriaPhoneInputSchema = z
  .string()
  .trim()
  .min(10, "Enter a valid Nigerian phone number.")
  .max(20, "Enter a valid Nigerian phone number.")
  .refine((value) => {
    const digits = value.replace(/\D/g, "");

    return (
      /^0[789][01]\d{8}$/.test(digits) ||
      /^234[789][01]\d{8}$/.test(digits) ||
      /^[789][01]\d{8}$/.test(digits)
    );
  }, "Enter a valid Nigerian phone number.");

export const submitDemoRequestSchema = z.object({
  requestToken: z.string().uuid("Refresh the page and try again."),
  meetingMode: z.enum(["online", "office_visit"]),
  cityArea: z.string().trim().max(160, "Keep the city or area below 160 characters.").optional(),
  workspaceType: demoWorkspaceTypeSchema,
  fullName: z
    .string()
    .trim()
    .min(2, "Enter your full name.")
    .max(120, "Your name is too long."),
  companyName: z
    .string()
    .trim()
    .min(2, "Enter your company or business name.")
    .max(160, "Your company name is too long."),
  workEmail: z
    .string()
    .trim()
    .email("Enter a valid email address.")
    .max(254, "Your email address is too long."),
  phoneNumber: nigeriaPhoneInputSchema,
  preferredDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Choose your preferred demo date."),
  preferredTimeWindow: demoTimeWindowSchema,
  message: z
    .string()
    .trim()
    .max(1_000, "Keep the additional information below 1,000 characters.")
    .optional()
    .transform((value) => value || undefined),
  website: z.string().trim().max(200).optional(),
}).superRefine((value, ctx) => {
  if (value.meetingMode === "office_visit" && (!value.cityArea || value.cityArea.length < 2))
    ctx.addIssue({code: "custom", path: ["cityArea"], message: "Enter the city or area for your requested visit."});
}).transform(value => ({...value, cityArea: value.meetingMode === "office_visit" ? value.cityArea : undefined}));

export const updateDemoRequestStatusSchema = z.object({
  requestId: z.string().uuid("The demo request reference is invalid."),
  status: demoRequestStatusSchema,
});

export type SubmitDemoRequestInput = z.infer<typeof submitDemoRequestSchema>;
export type DemoWorkspaceType = z.infer<typeof demoWorkspaceTypeSchema>;
export type DemoTimeWindow = z.infer<typeof demoTimeWindowSchema>;
export type DemoRequestStatus = z.infer<typeof demoRequestStatusSchema>;

export const saveDemoAppointmentSchema = z.object({
  requestId: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose an appointment date."),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a time in WAT."),
  representative: z.string().trim().min(2, "Enter the representative's name.").max(120),
  meetingMode: z.enum(["online", "office_visit"]),
  meetingLink: z.string().trim().max(500),
  location: z.string().trim().max(300),
  confirmed: z.literal("yes", {error: "Confirm these arrangements with the requester first."}),
}).superRefine((value, ctx) => {
  if (value.meetingMode === "online") {
    try { const u = new URL(value.meetingLink); if (u.protocol !== "https:" || u.username || u.password) throw new Error(); }
    catch {ctx.addIssue({code: "custom", path: ["meetingLink"], message: "Enter a valid HTTPS meeting link without login credentials."});}
  } else if (value.location.length < 3) ctx.addIssue({code: "custom", path: ["location"], message: "Enter the agreed meeting location."});
});
export type SaveDemoAppointmentInput = z.infer<typeof saveDemoAppointmentSchema>;
