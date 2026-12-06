import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  sendEmailReport,
  validateEmailAddress,
  getEmailJsConfig,
  saveEmailJsConfig,
  isEmailJsConfigured,
} from '../lib/emailNotifier';

/**
 * The send path must report WHY it failed.
 *
 * EmailJS rejects with three different shapes — EmailJSResponseStatus (an
 * object, not an Error subclass), a raw string for local validation, and an
 * Error for transport failures. An earlier version surfaced only
 * `error.message`, so an EmailJSResponseStatus became `undefined` and the user
 * saw a bare "Failed to send email" with no cause. These tests pin each shape
 * to a message that names the actual problem.
 */

const sendMock = vi.fn();

vi.mock('@emailjs/browser', () => ({
  send: (...args: unknown[]) => sendMock(...args),
}));

function setConfig() {
  localStorage.setItem('fintrack-emailjs-service-id', 'service_test');
  localStorage.setItem('fintrack-emailjs-template-id', 'template_test');
  localStorage.setItem('fintrack-emailjs-public-key', 'user_testkey');
}

/** Await a call expected to reject and return the thrown Error. */
async function captureError(fn: () => Promise<unknown>): Promise<Error> {
  try {
    await fn();
  } catch (err) {
    return err as Error;
  }
  throw new Error('expected the call to reject, but it resolved');
}

describe('emailNotifier — configuration', () => {
  beforeEach(() => localStorage.clear());

  it('reads the stored credentials', () => {
    setConfig();
    expect(getEmailJsConfig()).toEqual({
      serviceId: 'service_test',
      templateId: 'template_test',
      publicKey: 'user_testkey',
      bodyVariable: 'message',
    });
    expect(isEmailJsConfigured()).toBe(true);
  });

  it('reports unconfigured when any field is missing', () => {
    localStorage.setItem('fintrack-emailjs-service-id', 'service_test');
    expect(isEmailJsConfigured()).toBe(false);
  });

  it('persists credentials and trims surrounding whitespace', () => {
    saveEmailJsConfig({
      serviceId: '  service_a  ',
      templateId: ' template_b\n',
      publicKey: ' user_c ',
      bodyVariable: ' message ',
    });

    expect(localStorage.getItem('fintrack-emailjs-service-id')).toBe('service_a');
    expect(localStorage.getItem('fintrack-emailjs-template-id')).toBe('template_b');
    expect(localStorage.getItem('fintrack-emailjs-public-key')).toBe('user_c');
    expect(localStorage.getItem('fintrack-emailjs-body-variable')).toBe('message');
  });

  it('refuses to save a blank field instead of storing a half-config', () => {
    expect(() =>
      saveEmailJsConfig({
        serviceId: 'service_a',
        templateId: '   ',
        publicKey: 'user_c',
        bodyVariable: 'message',
      }),
    ).toThrow(/Template ID/i);

    expect(localStorage.getItem('fintrack-emailjs-service-id')).toBeNull();
  });

  /*
   * The body variable.
   *
   * A template from EmailJS's gallery ships its own sample copy and its own
   * variable names, so a report sent under a name the template never declares
   * arrives showing the template's placeholder text — the email looks empty
   * while the send reports success. The name is therefore configurable, and
   * defaults to `message`, which is what the documented template uses.
   */
  it('defaults the body variable to the documented name', () => {
    setConfig();
    expect(getEmailJsConfig().bodyVariable).toBe('message');
  });

  it('reads back a custom body variable', () => {
    saveEmailJsConfig({
      serviceId: 's',
      templateId: 't',
      publicKey: 'k',
      bodyVariable: 'report_body',
    });
    expect(getEmailJsConfig().bodyVariable).toBe('report_body');
  });

  it('rejects a body variable that is not a valid template name', () => {
    expect(() =>
      saveEmailJsConfig({
        serviceId: 's',
        templateId: 't',
        publicKey: 'k',
        bodyVariable: '{{ message }}',
      }),
    ).toThrow(/template variable name/i);
  });

  it('does not require the body variable to be set at all', () => {
    // Absent from the config object entirely: falls back to the default.
    saveEmailJsConfig({
      serviceId: 's',
      templateId: 't',
      publicKey: 'k',
    } as never);
    expect(getEmailJsConfig().bodyVariable).toBe('message');
  });
});

describe('emailNotifier — sending', () => {
  beforeEach(() => {
    localStorage.clear();
    sendMock.mockReset();
  });

  it('refuses to send and says where to configure when unset', async () => {
    await expect(sendEmailReport('u@example.com', 'Subject', 'Body')).rejects.toThrow(
      /EmailJS is not configured/i,
    );
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('rejects an invalid recipient before calling EmailJS', async () => {
    setConfig();
    await expect(sendEmailReport('not-an-email', 'Subject', 'Body')).rejects.toThrow(
      /not a valid email address/i,
    );
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('passes the recipient, subject and plain body as template params', async () => {
    setConfig();
    sendMock.mockResolvedValue({ status: 200, text: 'OK' });

    await sendEmailReport('user@example.com', 'My Report', 'Date | Title');

    expect(sendMock).toHaveBeenCalledTimes(1);
    const [serviceId, templateId, params, options] = sendMock.mock.calls[0];
    expect(serviceId).toBe('service_test');
    expect(templateId).toBe('template_test');
    expect(params).toMatchObject({
      to_email: 'user@example.com',
      subject: 'My Report',
      message: 'Date | Title',
    });
    expect(options).toMatchObject({ publicKey: 'user_testkey' });
  });

  /*
   * The body must be present under every common variable name.
   *
   * EmailJS substitutes only the names a template declares, and gallery
   * templates ship their own sample copy. Sending just one name meant a
   * mismatch produced an email showing the template's placeholder text while
   * the send reported success — the reported "no report content" symptom.
   */
  it('sends the body under every common variable name', async () => {
    setConfig();
    sendMock.mockResolvedValue({ status: 200, text: 'OK' });

    await sendEmailReport('user@example.com', 'Subject', 'THE REPORT BODY');

    const params = sendMock.mock.calls[0][2] as Record<string, string>;
    for (const name of ['message', 'content', 'report', 'body']) {
      expect(params[name], `expected the body under "${name}"`).toBe('THE REPORT BODY');
    }
  });

  it('sends the body under a custom configured variable name', async () => {
    saveEmailJsConfig({
      serviceId: 'service_test',
      templateId: 'template_test',
      publicKey: 'user_testkey',
      bodyVariable: 'expense_report',
    });
    sendMock.mockResolvedValue({ status: 200, text: 'OK' });

    await sendEmailReport('user@example.com', 'Subject', 'BODY');

    const params = sendMock.mock.calls[0][2] as Record<string, string>;
    expect(params.expense_report).toBe('BODY');
  });

  it('always sends the recipient, so the template has an address to use', async () => {
    setConfig();
    sendMock.mockResolvedValue({ status: 200, text: 'OK' });

    await sendEmailReport('user@example.com', 'Subject', 'Body');

    const params = sendMock.mock.calls[0][2] as Record<string, string>;
    // The template's To field must resolve to something; both spellings are sent.
    expect(params.to_email).toBe('user@example.com');
    expect(params.email).toBe('user@example.com');
  });

  it('surfaces the EmailJS status for an HTTP failure instead of a generic message', async () => {
    setConfig();
    // EmailJSResponseStatus is a plain object, not an Error.
    sendMock.mockRejectedValue({ status: 422, text: 'Template not found' });

    await expect(sendEmailReport('u@example.com', 'S', 'B')).rejects.toThrow(
      /could not find the template/i,
    );
  });

  it('explains a 412 (provider not connected) rather than "undefined"', async () => {
    setConfig();
    sendMock.mockRejectedValue({ status: 412, text: 'Gmail not connected' });

    const error = await captureError(() => sendEmailReport('u@example.com', 'S', 'B'));

    expect(error.message).toMatch(/not connected/i);
    expect(error.message).not.toMatch(/undefined/);
  });

  it('explains a rate limit', async () => {
    setConfig();
    sendMock.mockRejectedValue({ status: 429, text: 'Too Many Requests' });

    await expect(sendEmailReport('u@example.com', 'S', 'B')).rejects.toThrow(/rate limit/i);
  });

  it('reports a network failure when the status is 0', async () => {
    setConfig();
    sendMock.mockRejectedValue({ status: 0, text: 'Network Error' });

    await expect(sendEmailReport('u@example.com', 'S', 'B')).rejects.toThrow(
      /Could not reach EmailJS/i,
    );
  });

  it('surfaces a raw-string validation failure from the SDK', async () => {
    setConfig();
    sendMock.mockRejectedValue('The public key is invalid');

    await expect(sendEmailReport('u@example.com', 'S', 'B')).rejects.toThrow(
      /public key is invalid/i,
    );
  });

  it('reports a transport Error', async () => {
    setConfig();
    sendMock.mockRejectedValue(new Error('Failed to fetch'));

    await expect(sendEmailReport('u@example.com', 'S', 'B')).rejects.toThrow(
      /Failed to fetch/i,
    );
  });

  it('never rejects with an undefined message', async () => {
    setConfig();
    sendMock.mockRejectedValue({ status: 500, text: '' });

    const error = await captureError(() => sendEmailReport('u@example.com', 'S', 'B'));

    expect(error).toBeInstanceOf(Error);
    expect(typeof error.message).toBe('string');
    expect(error.message.length).toBeGreaterThan(0);
    expect(error.message).not.toContain('undefined');
  });
});

describe('validateEmailAddress', () => {
  it('accepts ordinary addresses', () => {
    expect(validateEmailAddress('user@example.com')).toBe(true);
    expect(validateEmailAddress('name.surname@company.co.uk')).toBe(true);
    expect(validateEmailAddress('user+tag@example.org')).toBe(true);
  });

  it('rejects malformed addresses', () => {
    expect(validateEmailAddress('not-an-email')).toBe(false);
    expect(validateEmailAddress('')).toBe(false);
    expect(validateEmailAddress('user@')).toBe(false);
    expect(validateEmailAddress('@example.com')).toBe(false);
    expect(validateEmailAddress('user@localhost')).toBe(false); // no dot in domain
    expect(validateEmailAddress('user name@example.com')).toBe(false); // whitespace
  });
});
