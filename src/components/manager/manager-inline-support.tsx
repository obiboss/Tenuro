import { MessageCircle } from "lucide-react";
import { BOPA_WHATSAPP_NUMBER } from "@/constants/bopa-contact";
import { buildWaMeUrl } from "@/lib/whatsapp";

export function ManagerInlineSupport() {
  return (
    <p className="pt-4 text-center text-sm text-text-muted">
      <a
        href={buildWaMeUrl({
          phoneNumber: BOPA_WHATSAPP_NUMBER,
          message: "Hello BOPA, I need help with my Manager account.",
        })}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-button px-3 py-2 font-bold text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        <MessageCircle size={18} aria-hidden="true" className="shrink-0" />
        Chat with BOPA on WhatsApp
      </a>
    </p>
  );
}
