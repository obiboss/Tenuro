import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/server/services/auth.service";
import { getHomePathForRole } from "@/lib/auth-routing";
import { ManagerRegisterForm } from "@/components/auth/manager-register-form";
import { ManagerInlineSupport } from "@/components/manager/manager-inline-support";
import { PageHeader } from "@/components/ui/page-header";
import { TrustNotice } from "@/components/ui/trust-notice";

export default async function PropertyManagerRegisterPage() {
  const user = await getSessionUser();
  if (user) redirect(getHomePathForRole(user.role));
  return (
    <>
      <PageHeader
        title="Create BOPA Manager account"
        description="Start two months free for your property management company. No payment required to begin."
      />

      <div className="space-y-6">
        <TrustNotice
          title="Built for property managers"
          description="Your two months start when your company is created. Verify your email, then sign in to manage your properties and landlord accounts."
        />

        <ManagerRegisterForm />
        <ManagerInlineSupport />

        <p className="text-center text-sm text-text-muted">
          Already have an account?{" "}
          <Link href="/manager/login" className="font-bold text-primary">
            Sign in
          </Link>
        </p>

        <p className="text-center text-sm text-text-muted">
          Managing only your own property?{" "}
          <Link href="/register" className="font-bold text-primary">
            Create landlord account
          </Link>
        </p>
      </div>
    </>
  );
}
