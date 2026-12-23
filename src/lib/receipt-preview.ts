export const sampleReceipt = {
  landlord: "Chuka Bello",
  landlordAddress: "8 Example Close, Lagos (fictional)",
  tenant: "Amara Cole",
  tenantAddress: "Flat 2, 14 Sample Crescent, Lagos (fictional)",
  property: "Flat 2, 14 Sample Crescent, Lagos",
  paid: 400000,
  total: 600000,
  paymentDate: "2026-01-05",
  start: "2026-01-01",
  end: "2026-12-31",
  method: "Bank transfer",
};
export function receiptAmountWords(amount: number): string {
  if (!Number.isFinite(amount) || amount < 0 || amount > 999999999)
    return "Enter a valid amount";
  const ones = [
    "zero",
    "one",
    "two",
    "three",
    "four",
    "five",
    "six",
    "seven",
    "eight",
    "nine",
    "ten",
    "eleven",
    "twelve",
    "thirteen",
    "fourteen",
    "fifteen",
    "sixteen",
    "seventeen",
    "eighteen",
    "nineteen",
  ];
  const tens = [
    "",
    "",
    "twenty",
    "thirty",
    "forty",
    "fifty",
    "sixty",
    "seventy",
    "eighty",
    "ninety",
  ];
  function words(n: number): string {
    if (n < 20) return ones[n];
    if (n < 100)
      return tens[Math.floor(n / 10)] + (n % 10 ? "-" + ones[n % 10] : "");
    if (n < 1000)
      return (
        ones[Math.floor(n / 100)] +
        " hundred" +
        (n % 100 ? " and " + words(n % 100) : "")
      );
    if (n < 1000000)
      return (
        words(Math.floor(n / 1000)) +
        " thousand" +
        (n % 1000 ? " " + words(n % 1000) : "")
      );
    return (
      words(Math.floor(n / 1000000)) +
      " million" +
      (n % 1000000 ? " " + words(n % 1000000) : "")
    );
  }
  const kobo = Math.round(amount * 100);
  return (
    words(Math.floor(kobo / 100)) +
    " naira" +
    (kobo % 100 ? " and " + words(kobo % 100) + " kobo" : " only")
  );
}
