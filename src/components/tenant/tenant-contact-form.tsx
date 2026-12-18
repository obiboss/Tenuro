"use client";

import { useActionState } from "react";
import type { TenantActionState } from "@/actions/tenants.actions";
import { initialTenantActionState } from "@/actions/tenant.state";
import { ActionResultToast } from "@/components/ui/action-result-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type TenantContactAction = (
  previousState: TenantActionState,
  formData: FormData,
) => Promise<TenantActionState>;

type TenantContactFormProps = {
  action: TenantContactAction;
  fullName: string;
  phoneNumber: string;
  hiddenFields?: Record<string, string>;
  title?: string;
};

export function TenantContactForm({
  action: formAction,
  fullName,
  phoneNumber,
  hiddenFields,
  title = "Correct tenant contact details",
}: TenantContactFormProps) {
  const [state, action, isPending] = useActionState(
    formAction,
    initialTenantActionState,
  );

  return (
    <form
      action={action}
      className="space-y-4 rounded-button border border-border-soft bg-background p-4"
    >
      {Object.entries(hiddenFields ?? {}).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}

      <h3 className="font-black text-text-strong">{title}</h3>
      <ActionResultToast
        ok={state.ok}
        message={state.message}
        successTitle="Tenant contact details saved"
        errorTitle="Could not update tenant details"
      />

      <div className="grid gap-4 md:grid-cols-2">
        <Input
          label="Tenant name"
          name="fullName"
          autoComplete="name"
          defaultValue={fullName}
          error={state.fieldErrors?.fullName?.[0]}
          required
        />
        <Input
          label="Tenant phone number"
          name="phoneNumber"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          defaultValue={phoneNumber}
          error={state.fieldErrors?.phoneNumber?.[0]}
          required
        />
      </div>

      <Button type="submit" variant="secondary" isLoading={isPending}>
        Save contact details
      </Button>
    </form>
  );
}
