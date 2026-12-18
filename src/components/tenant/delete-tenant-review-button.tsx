"use client";

import { useActionState, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

type State = { ok: boolean; message: string };
export function DeleteTenantReviewButton({
  action,
  recordId,
  fieldName,
}: {
  action: (state: State, data: FormData) => Promise<State>;
  recordId: string;
  fieldName: "tenantId" | "claimId";
}) {
  const [state, formAction, pending] = useActionState(action, {
    ok: false,
    message: "",
  });
  const [confirm, setConfirm] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  return (
    <div className="space-y-3">
      <form action={formAction} ref={form}>
        <input type="hidden" name={fieldName} value={recordId} />
        <Button
          type="button"
          variant="danger"
          fullWidth
          disabled={pending}
          isLoading={pending}
          onClick={() => setConfirm(true)}
        >
          Delete tenant
        </Button>
      </form>
      {state.message ? (
        <p role="alert" className="text-sm font-semibold text-danger">
          {state.message}
        </p>
      ) : null}
      <ConfirmDialog
        open={confirm}
        title="Delete tenant?"
        description="This permanently deletes the tenant record under review and its submitted information. This cannot be undone."
        confirmLabel="Delete tenant"
        onCancel={() => setConfirm(false)}
        onConfirm={() => {
          setConfirm(false);
          form.current?.requestSubmit();
        }}
      />
    </div>
  );
}
