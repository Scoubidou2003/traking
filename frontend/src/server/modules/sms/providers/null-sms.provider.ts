import { Injectable, Logger } from '@/server/core/nest';
import * as crypto from 'crypto';
import { SmsProvider, SmsSendInput, SmsSendResult } from '@/server/modules/sms/sms.types';
import { maskPhone } from '@/server/logging/redact';

/**
 * Dev / test SMS provider. Logs the outbound message at info level and
 * returns a synthetic id. Never makes a network call. Wired automatically
 * when no concrete provider env is configured, so local development
 * doesn't require Twilio creds.
 */
@Injectable()
export class NullSmsProvider implements SmsProvider {
  private readonly logger = new Logger(NullSmsProvider.name);

  async send(input: SmsSendInput): Promise<SmsSendResult> {
    this.logger.log(
      `[no-op SMS] to=${maskPhone(input.to)} (${input.body.length} chars, body not logged)`
    );
    return { messageId: `null-${crypto.randomUUID()}` };
  }

  isConfigured(): boolean {
    return false;
  }
}
