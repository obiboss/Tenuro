export type BusinessSubscriptionActionState = {
  ok: boolean;
  message: string;
  redirectUrl?: string;
  fieldErrors?: Record<string, string[]>;
};

export const initialBusinessSubscriptionActionState: BusinessSubscriptionActionState =
  {
    ok: false,
    message: "",
  };
