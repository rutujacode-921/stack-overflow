import crypto from "node:crypto";
import PDFDocument from "pdfkit";

export function generateInvoiceNumber() {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const randPart = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `INV-${datePart}-${randPart}`;
}

/** Generate a formatted PDF invoice buffer for a paid subscription record. */
export function buildInvoicePdfBuffer({ payment, user, planConfig }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50, size: "A4" });
    const chunks = [];
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const billing = payment.billingDetails || {};
    const customerName = billing.fullName || user?.name || "Valued Member";
    const customerEmail = billing.email || user?.email || "";

    // Header
    doc
      .fontSize(22)
      .fillColor("#f97316")
      .text("Code-Quest", 50, 45)
      .fontSize(10)
      .fillColor("#6b7280")
      .text("Stack Overflow Clone — Premium Membership", 50, 72);

    doc
      .fontSize(20)
      .fillColor("#111827")
      .text("TAX INVOICE", 350, 45, { align: "right" })
      .fontSize(10)
      .fillColor("#16a34a")
      .text("STATUS: PAID", 350, 70, { align: "right" });

    doc.moveTo(50, 95).lineTo(545, 95).strokeColor("#e5e7eb").stroke();

    // Invoice metadata & Billing details
    const paidDate = payment.paidAt
      ? new Date(payment.paidAt).toLocaleDateString("en-IN")
      : new Date().toLocaleDateString("en-IN");
    const periodStart = payment.periodStart
      ? new Date(payment.periodStart).toLocaleDateString("en-IN")
      : paidDate;
    const periodEnd = payment.periodEnd
      ? new Date(payment.periodEnd).toLocaleDateString("en-IN")
      : "-";

    doc
      .fontSize(10)
      .fillColor("#6b7280")
      .text("BILLED TO", 50, 115)
      .fillColor("#111827")
      .fontSize(11)
      .text(customerName, 50, 132)
      .fontSize(10)
      .fillColor("#374151")
      .text(customerEmail, 50, 148);

    let yLeft = 164;
    if (billing.phone) {
      doc.text(`Phone: ${billing.phone}`, 50, yLeft);
      yLeft += 15;
    }
    const addressLine = [billing.address, billing.city, billing.state, billing.postalCode, billing.country]
      .filter(Boolean)
      .join(", ");
    if (addressLine) {
      doc.text(addressLine, 50, yLeft, { width: 240 });
      yLeft += 30;
    }
    if (billing.gstin) {
      doc.text(`GSTIN: ${billing.gstin}`, 50, yLeft);
    }

    doc
      .fontSize(10)
      .fillColor("#6b7280")
      .text("INVOICE DETAILS", 320, 115)
      .fillColor("#111827")
      .text(`Invoice #: ${payment.invoiceNumber}`, 320, 132)
      .text(`Date Paid: ${paidDate}`, 320, 148)
      .text(`Billing Period: ${periodStart} - ${periodEnd}`, 320, 164)
      .text(`Order ID: ${payment.orderId}`, 320, 180)
      .text(`Payment ID: ${payment.paymentId || "-"}`, 320, 196);

    // Table header
    const tableTop = 245;
    doc.rect(50, tableTop, 495, 26).fill("#f3f4f6");
    doc
      .fillColor("#111827")
      .fontSize(10)
      .text("Description", 60, tableTop + 8)
      .text("Billing Cycle", 290, tableTop + 8)
      .text("Amount (INR)", 440, tableTop + 8, { width: 95, align: "right" });

    // Table row
    const rowTop = tableTop + 36;
    doc
      .fillColor("#111827")
      .fontSize(11)
      .text(`${payment.planName} Plan Membership`, 60, rowTop)
      .fontSize(9)
      .fillColor("#4b5563")
      .text((planConfig?.features || []).join(" • "), 60, rowTop + 16, { width: 220 });

    doc
      .fontSize(10)
      .fillColor("#111827")
      .text("Monthly (30 days)", 290, rowTop)
      .text(`Rs. ${Number(payment.amount).toFixed(2)}`, 440, rowTop, {
        width: 95,
        align: "right",
      });

    // Total box
    const totalTop = rowTop + 75;
    doc.moveTo(50, totalTop).lineTo(545, totalTop).strokeColor("#e5e7eb").stroke();
    doc
      .fontSize(12)
      .fillColor("#111827")
      .text("Total Paid", 340, totalTop + 14)
      .fillColor("#f97316")
      .text(`Rs. ${Number(payment.amount).toFixed(2)} INR`, 420, totalTop + 14, {
        width: 125,
        align: "right",
      });

    // Footer
    doc
      .fontSize(9)
      .fillColor("#6b7280")
      .text(
        "Thank you for upgrading your Code-Quest membership. This is a system-generated invoice.",
        50,
        740,
        { align: "center", width: 495 }
      );

    doc.end();
  });
}
