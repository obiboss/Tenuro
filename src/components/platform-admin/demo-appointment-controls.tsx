"use client";
import { useActionState, useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { saveDemoAppointmentAction } from "@/actions/demo-request.actions";
import { initialPlatformAdminDemoRequestActionState } from "@/actions/demo-request.state";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import type { DemoAppointment } from "@/lib/demo-appointment";

export function DemoAppointmentControls({requestId, preferredDate, appointment}: {
  requestId: string; preferredDate: string; appointment: DemoAppointment | null;
}) {
  const [state, action, pending] = useActionState(saveDemoAppointmentAction, initialPlatformAdminDemoRequestActionState);
  const router = useRouter();
  const refreshed = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (state.ok && state.updatedAt && refreshed.current !== state.updatedAt) {
      refreshed.current = state.updatedAt;
      router.refresh();
    }
  }, [state.ok, state.updatedAt, router]);

  const [mode, setMode] = useState(appointment?.mode ?? "online");
  // WAT is UTC+01:00 year-round; datetime inputs carry a local wall-clock value.
  const local = appointment ? new Date(Date.parse(appointment.startsAt) + 60 * 60 * 1000).toISOString() : "";
  return <details className="mt-5 rounded-button border border-border-soft bg-white p-4">
    <summary className="cursor-pointer py-2 text-sm font-bold text-primary">{appointment ? "Reschedule or edit appointment" : "Set agreed appointment"}</summary>
    <form action={action} onReset={event => {
      event.preventDefault();
      const confirmation = event.currentTarget.querySelector<HTMLInputElement>('input[name="confirmed"]');
      if (confirmation) confirmation.checked = false;
    }} className="mt-4 space-y-4">
      <input type="hidden" name="requestId" value={requestId} />
      <p className="text-sm leading-6 text-text-muted">Contact the requester first. Save the arrangements you have agreed; this does not send a message.</p>
      {state.message ? <p role={state.ok ? "status" : "alert"} className={`rounded-button p-3 text-sm leading-6 ${state.ok ? "bg-success-soft text-success" : "bg-danger-soft text-danger"}`}>{state.message}</p> : null}
      <div className="grid gap-4 md:grid-cols-2">
        <Input id={`${requestId}-date`} label="Agreed date" name="date" type="date" defaultValue={local ? local.slice(0,10) : preferredDate} required />
        <Input id={`${requestId}-time`} label="Exact time (WAT)" name="time" type="time" defaultValue={local.slice(11,16)} required />
      </div>
      <Input id={`${requestId}-representative`} label="BOPA representative" name="representative" defaultValue={appointment?.representative ?? ""} maxLength={120} required />
      <Select id={`${requestId}-mode`} label="Agreed meeting format" name="meetingMode" value={mode} onChange={event => setMode(event.target.value as "online" | "office_visit")} options={[{value: "online", label: "Online"},{value: "office_visit", label: "Office visit"}]} required />
      {mode === "online" ? <Input id={`${requestId}-link`} label="Meeting link" name="meetingLink" type="url" defaultValue={appointment?.meetingLink ?? ""} maxLength={500} placeholder="https://" required /> : <Input id={`${requestId}-location`} label="Agreed meeting location" name="location" defaultValue={appointment?.location ?? ""} maxLength={300} required />}
      <label className="flex min-h-12 items-start gap-3 text-sm font-semibold leading-6 text-text-normal"><input type="checkbox" name="confirmed" value="yes" required className="mt-1 size-4 shrink-0 accent-primary" />I have confirmed these arrangements with the requester.</label>
      <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save agreed appointment"}</Button>
    </form>
  </details>;
}
