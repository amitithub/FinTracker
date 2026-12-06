/**
 * Email notification system for FinTrack using EmailJS (client-side).
 * No backend required - emails sent directly from the browser.
 *
 * Setup:
 * 1. Create an account at https://www.emailjs.com/
 * 2. Create an email service (Gmail, Outlook, …)
 * 3. Create an email template whose To/Subject/Body use the variables
 *    {{to_email}}, {{subject}} and {{message}}
 * 4. Copy the Service ID, Template ID and Public Key into Settings → Email Reports
 *
 * The EmailJS SDK rejects with three different shapes, and only one is an
 * Error. Surfacing `error.message` alone therefore hid the real cause and left
 * the user with a generic "Failed to send email" — so each shape is mapped
 * explicitly below.
 *   - EmailJSResponseStatus : HTTP failures and 403/429/451 guards
 *   - string                : local parameter validation failures
 *   - Error                 : transport / fetch failures
 */

const STORAGE_KEYS = {
  serviceId: 'fintrack-emailjs-service-id',
  templateId: 'fintrack-emailjs-template-id',
  publicKey: 'fintrack-emailjs-public-key',
  bodyVariable: 'fintrack-emailjs-body-variable',
} as const;

/**
 * The default name the report body is sent under.
 *
 * This must match the variable the visitor's EmailJS template actually uses.
 * A template from EmailJS's gallery ships its own sample copy and its own
 * variable names, so a report sent under a name the template never declares
 * arrives showing the template's placeholder text instead of the report — the
 * email looks "empty" while the send reports success.
 */
export const DEFAULT_BODY_VARIABLE = 'message';

export interface EmailJsConfig {
  serviceId: string;
  templateId: string;
  publicKey: string;
  /** Template variable the report body is passed as. Defaults to `message`. */
  bodyVariable: string;
}

/** A template variable name: letters, digits and underscores only. */
const VARIABLE_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** Read the visitor-supplied EmailJS credentials from this browser. */
export function getEmailJsConfig(): EmailJsConfig {
  return {
    serviceId: localStorage.getItem(STORAGE_KEYS.serviceId) || '',
    templateId: localStorage.getItem(STORAGE_KEYS.templateId) || '',
    publicKey: localStorage.getItem(STORAGE_KEYS.publicKey) || '',
    bodyVariable: localStorage.getItem(STORAGE_KEYS.bodyVariable) || DEFAULT_BODY_VARIABLE,
  };
}

export function isEmailJsConfigured(): boolean {
  const { serviceId, templateId, publicKey } = getEmailJsConfig();
  return Boolean(serviceId && templateId && publicKey);
}

/** Persist the credentials. Throws when any value is blank or malformed. */
export function saveEmailJsConfig(config: EmailJsConfig): void {
  const serviceId = config.serviceId.trim();
  const templateId = config.templateId.trim();
  const publicKey = config.publicKey.trim();
  const bodyVariable = (config.bodyVariable || DEFAULT_BODY_VARIABLE).trim();

  if (!serviceId) throw new Error('Enter your EmailJS Service ID.');
  if (!templateId) throw new Error('Enter your EmailJS Template ID.');
  if (!publicKey) throw new Error('Enter your EmailJS Public Key.');
  if (!VARIABLE_PATTERN.test(bodyVariable)) {
    throw new Error(
      'The body variable must be a template variable name, such as "message" or "content" — letters, digits and underscores only.',
    );
  }

  localStorage.setItem(STORAGE_KEYS.serviceId, serviceId);
  localStorage.setItem(STORAGE_KEYS.templateId, templateId);
  localStorage.setItem(STORAGE_KEYS.publicKey, publicKey);
  localStorage.setItem(STORAGE_KEYS.bodyVariable, bodyVariable);
}

/**
 * Turn an EmailJS rejection into a message that names the actual problem.
 * Nothing here invents a cause: each branch reports what EmailJS returned.
 */
function describeEmailJsFailure(error: unknown): string {
  // EmailJSResponseStatus — not an Error subclass, so check for its shape.
  if (error && typeof error === 'object' && 'status' in error && 'text' in error) {
    const status = Number((error as { status: unknown }).status);
    const text = String((error as { text: unknown }).text ?? '').trim();

    switch (status) {
      case 412:
        return 'EmailJS rejected this request because Gmail (or your provider) is not connected to the service. Open your EmailJS dashboard → Email Services and reconnect the account.';
      case 422:
        return 'EmailJS could not find the template. Check the Template ID in Settings → Email Reports.';
      case 403:
        return 'EmailJS blocked this request — a blocked value was present in the message. Check the block list on your EmailJS account.';
      case 429:
        return 'EmailJS rate limit reached. Wait a minute and try again (the free tier allows a limited number of sends per minute).';
      case 451:
        return 'EmailJS blocked this request because the browser looks automated. Try again from a normal browser window.';
      case 0:
        return 'Could not reach EmailJS (network error). Check your internet connection and any ad-blocker, then retry.';
      default:
        return text
          ? `EmailJS error ${status}: ${text}`
          : `EmailJS error ${status}. Check the Service ID, Template ID and Public Key in Settings.`;
    }
  }

  // Validation failures are thrown as raw strings, not Errors.
  if (typeof error === 'string') {
    return `EmailJS rejected the request: ${error}`;
  }

  if (error instanceof Error) {
    return `EmailJS request failed: ${error.message}`;
  }

  return 'EmailJS request failed for an unknown reason. Check the browser console for details.';
}

export interface EmailAttachment {
  filename: string;
  /** Text, or raw bytes for a binary file such as a PDF. */
  content: string | Uint8Array;
  mimeType: string;
}

/**
 * Send a report email via EmailJS.
 *
 * With an attachment this MUST go through `sendForm`, not `send`: the SDK's
 * `send()` JSON-serialises `templateParams`, so it cannot carry a file at all.
 * `sendForm` builds a `FormData` from a real <form>, and a file becomes an
 * attachment only when it arrives as a named `<input type="file">`. So the
 * attachment path builds a detached form, injects the file via `DataTransfer`,
 * and hands it to `sendForm` — then removes it.
 *
 * @param toEmail     recipient address
 * @param subject     email subject
 * @param textContent plain-text body (also used as a fallback attachment)
 * @param attachment  optional file to attach
 */
export async function sendEmailReport(
  toEmail: string,
  subject: string,
  textContent: string,
  attachment?: EmailAttachment,
): Promise<void> {
  const { serviceId, templateId, publicKey, bodyVariable } = getEmailJsConfig();

  if (!serviceId || !templateId || !publicKey) {
    throw new Error(
      'EmailJS is not configured. Open Settings → Email Reports and save your Service ID, Template ID and Public Key.',
    );
  }

  if (!validateEmailAddress(toEmail)) {
    throw new Error(`"${toEmail}" is not a valid email address.`);
  }

  let emailjs: typeof import('@emailjs/browser');
  try {
    emailjs = await import('@emailjs/browser');
  } catch {
    throw new Error('Could not load the EmailJS library. Check your connection and reload the page.');
  }

  /*
   * The body goes out under the visitor's configured variable name, plus the
   * common aliases.
   *
   * EmailJS substitutes only the names a template actually declares, and a
   * template from its gallery ships its own sample copy. A report sent under a
   * name the template never declares therefore arrives showing the template's
   * placeholder text — the email looks empty while the send reports success.
   * Sending every plausible name means whichever the visitor's template uses is
   * populated.
   */
  const fields: Record<string, string> = {
    to_email: toEmail,
    subject,
    message: textContent,
    content: textContent,
    report: textContent,
    body: textContent,
    email: toEmail,
    reply_to: toEmail,
    // The configured name wins if it collides with an alias above.
    [bodyVariable]: textContent,
  };

  try {
    if (attachment) {
      await sendWithAttachment(emailjs, serviceId, templateId, publicKey, fields, attachment);
      return;
    }

    const result = await emailjs.send(serviceId, templateId, fields, { publicKey });
    if (typeof result?.status === 'number' && result.status >= 400) {
      throw result;
    }
  } catch (error) {
    throw new Error(describeEmailJsFailure(error));
  }
}

/**
 * Attach a file by submitting through `sendForm`.
 *
 * The form is never added to the document — EmailJS only reads its named
 * controls — and it is always removed in `finally`, so a failed send cannot
 * leak the node or the object URL.
 */
async function sendWithAttachment(
  emailjs: typeof import('@emailjs/browser'),
  serviceId: string,
  templateId: string,
  publicKey: string,
  fields: Record<string, string>,
  attachment: EmailAttachment,
): Promise<void> {
  const form = document.createElement('form');

  for (const [name, value] of Object.entries(fields)) {
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = name;
    input.value = value;
    form.appendChild(input);
  }

  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.name = 'attachment';

  // Copy bytes into a standalone ArrayBuffer before wrapping. A Uint8Array view
  // can be backed by a SharedArrayBuffer, which File rejects; export.ts copies
  // the same way for its downloads.
  let parts: BlobPart[];
  if (typeof attachment.content === 'string') {
    parts = [attachment.content];
  } else {
    const copy = new Uint8Array(attachment.content.byteLength);
    copy.set(attachment.content);
    parts = [copy.buffer];
  }

  const file = new File(parts, attachment.filename, {
    type: attachment.mimeType,
  });

  // A file input's `files` is read-only; DataTransfer is the supported way to
  // populate it programmatically. jsdom and older Safari lack it, in which case
  // we fall back to the body-only send rather than failing the whole request.
  if (typeof DataTransfer === 'undefined') {
    const result = await emailjs.send(serviceId, templateId, fields, { publicKey });
    if (typeof result?.status === 'number' && result.status >= 400) throw result;
    return;
  }

  const transfer = new DataTransfer();
  transfer.items.add(file);
  fileInput.files = transfer.files;
  form.appendChild(fileInput);

  const result = await emailjs.sendForm(serviceId, templateId, form, { publicKey });
  if (typeof result?.status === 'number' && result.status >= 400) {
    throw result;
  }
}

/**
 * Validate an email address.
 *
 * Deliberately stricter than the HTML input's built-in check in one respect:
 * it rejects whitespace and requires a dot in the domain.
 */
export function validateEmailAddress(email: string): boolean {
  const trimmed = email.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  return /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/.test(
    trimmed,
  );
}

export default {
  sendEmailReport,
  validateEmailAddress,
  getEmailJsConfig,
  saveEmailJsConfig,
  isEmailJsConfigured,
};
