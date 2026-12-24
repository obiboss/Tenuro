import { z } from "zod";
const date = z.string().date("Enter a valid calendar date.");
export const landlordStatementRequestSchema = z
  .object({
    landlordClientId: z.string().uuid().nullable().optional(),
    propertyId: z.string().uuid().nullable().optional(),
    dateFrom: date.optional(),
    dateTo: date.optional(),
    opening: z
      .object({
        date,
        amount: z.number().finite().min(-90000000000000).max(90000000000000),
      })
      .nullable()
      .optional(),
    repairConfirmations: z
      .array(
        z.object({
          repairId: z.string().uuid(),
          paid: z.boolean(),
          approved: z.boolean(),
          date: date.nullable(),
        }),
      )
      .max(500)
      .optional(),
    dataVersion: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.dateFrom && value.dateTo && value.dateFrom > value.dateTo)
      context.addIssue({
        code: "custom",
        path: ["dateTo"],
        message: "The end date cannot be before the start date.",
      });
  });
