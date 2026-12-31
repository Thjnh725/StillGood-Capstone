// Whether the buyer's "Hủy" button is shown. Display only: the API is the authority and refuses a cancel it must not do
// (e.g. the payment was PAID in the meantime).
// PENDING_PAYMENT + payment PENDING is an online (MoMo) checkout that is still unpaid, whether or not the pay link exists yet.
export function buyerMayAskToCancel(orderStatus: string, paymentStatus: string) {
  if (!["PENDING_PAYMENT", "PENDING_CONFIRMATION"].includes(orderStatus)) return false;
  return paymentStatus === "UNPAID" || (orderStatus === "PENDING_PAYMENT" && paymentStatus === "PENDING");
}
