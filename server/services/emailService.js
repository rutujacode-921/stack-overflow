import nodemailer from "nodemailer";

/**
 * Send subscription activation & invoice email.
 * Uses configured SMTP env vars if available; otherwise uses Ethereal test SMTP
 * or JSON transport fallback so payment activation never fails offline.
 */
export async function sendSubscriptionConfirmationEmail({
  user,
  payment,
  planConfig,
  pdfBuffer,
}) {
  const recipientEmail = payment.billingDetails?.email || user?.email;
  if (!recipientEmail) {
    return { emailStatus: "failed", emailPreviewUrl: null };
  }

  const recipientName = payment.billingDetails?.fullName || user?.name || "Member";
  const renewalText = payment.periodEnd
    ? new Date(payment.periodEnd).toLocaleDateString("en-IN", {
        year: "numeric",
        month: "long",
        day: "numeric",
      })
    : "30 days";

  const featuresHtml = (planConfig?.features || [])
    .map((f) => `<li style="margin:4px 0;">${f}</li>`)
    .join("");

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e5e7eb;border-radius:8px;overflow:hidden;">
      <div style="background:#f97316;color:#fff;padding:20px 24px;">
        <h2 style="margin:0;">Code-Quest Membership Activated</h2>
      </div>
      <div style="padding:24px;color:#1f2937;">
        <p>Hi <strong>${recipientName}</strong>,</p>
        <p>Your payment was successful and your <strong>${payment.planName} Plan</strong> is now active!</p>
        <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:6px;padding:16px;margin:16px 0;">
          <p style="margin:4px 0;"><strong>Invoice Number:</strong> ${payment.invoiceNumber}</p>
          <p style="margin:4px 0;"><strong>Plan:</strong> ${payment.planName} (₹${payment.amount}/month)</p>
          <p style="margin:4px 0;"><strong>Payment ID:</strong> ${payment.paymentId}</p>
          <p style="margin:4px 0;"><strong>Next Renewal Date:</strong> ${renewalText}</p>
        </div>
        <p><strong>Included Benefits:</strong></p>
        <ul>${featuresHtml}</ul>
        <p style="color:#6b7280;font-size:13px;margin-top:20px;">Your PDF invoice is attached to this email and can also be downloaded anytime from your profile dashboard.</p>
      </div>
    </div>
  `;

  const mailOptions = {
    from: process.env.SMTP_FROM || '"Code-Quest Billing" <billing@codequest.local>',
    to: recipientEmail,
    subject: `Payment Confirmed: ${payment.planName} Plan (${payment.invoiceNumber})`,
    html,
    attachments: [
      {
        filename: `${payment.invoiceNumber}.pdf`,
        content: pdfBuffer,
        contentType: "application/pdf",
      },
    ],
  };

  return deliverMail(mailOptions, "Subscription confirmation");
}

/**
 * Deliver an email using configured SMTP; otherwise an Ethereal test inbox
 * (returns a preview URL), or a local JSON transport so callers never fail offline.
 */
async function deliverMail(mailOptions, label) {
  try {
    if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT || 587),
        secure: Number(process.env.SMTP_PORT) === 465,
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS,
        },
      });
      await transporter.sendMail(mailOptions);
      return { emailStatus: "sent", emailPreviewUrl: null };
    }

    // Fallback to Ethereal test account when SMTP is not configured
    const testAccount = await Promise.race([
      nodemailer.createTestAccount(),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("Ethereal timeout")), 5000)
      ),
    ]);
    const testTransporter = nodemailer.createTransport({
      host: "smtp.ethereal.email",
      port: 587,
      secure: false,
      auth: {
        user: testAccount.user,
        pass: testAccount.pass,
      },
    });
    const info = await testTransporter.sendMail(mailOptions);
    const previewUrl = nodemailer.getTestMessageUrl(info) || null;
    console.log(`📧 ${label} email preview:`, previewUrl);
    return { emailStatus: "preview", emailPreviewUrl: previewUrl };
  } catch (err) {
    console.warn("📧 SMTP/Ethereal unavailable, using local fallback:", err.message);
    try {
      const jsonTransporter = nodemailer.createTransport({ jsonTransport: true });
      await jsonTransporter.sendMail(mailOptions);
      return { emailStatus: "preview", emailPreviewUrl: null };
    } catch {
      return { emailStatus: "failed", emailPreviewUrl: null };
    }
  }
}

/** Send the newly generated password to the user's registered email. */
export async function sendPasswordResetEmail({ user, newPassword }) {
  if (!user?.email) {
    return { emailStatus: "failed", emailPreviewUrl: null };
  }

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e5e7eb;border-radius:8px;overflow:hidden;">
      <div style="background:#f97316;color:#fff;padding:20px 24px;">
        <h2 style="margin:0;">Your password has been reset</h2>
      </div>
      <div style="padding:24px;color:#1f2937;">
        <p>Hi <strong>${user.name || "there"}</strong>,</p>
        <p>We received a forgot-password request for your account and generated a new password for you:</p>
        <p style="font-size:20px;font-family:monospace;background:#f9fafb;border:1px solid #e5e7eb;border-radius:6px;padding:12px 16px;letter-spacing:1px;">${newPassword}</p>
        <p>Use it to log in. Your previous password no longer works.</p>
        <p style="color:#6b7280;font-size:13px;margin-top:20px;">If you did not request this, someone may know your email or phone number. Log in with the password above and contact support.</p>
      </div>
    </div>
  `;

  return deliverMail(
    {
      from: process.env.SMTP_FROM || '"Code-Quest Accounts" <accounts@codequest.local>',
      to: user.email,
      subject: "Your new Code-Quest password",
      html,
    },
    "Password reset"
  );
}
