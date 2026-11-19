import { container } from './core/di';
import { ConfigService } from './config';
import { STORAGE_PROVIDER, type StorageProvider } from './modules/storage/storage.types';
import { S3StorageProvider } from './modules/storage/providers/s3-storage.provider';
import { LocalStorageProvider } from './modules/storage/providers/local-storage.provider';
import { SMS_PROVIDER, type SmsProvider } from './modules/sms/sms.types';
import { TwilioSmsProvider } from './modules/sms/providers/twilio-sms.provider';
import { NullSmsProvider } from './modules/sms/providers/null-sms.provider';

/**
 * Token providers (backend: the `useFactory` providers of StorageModule and
 * SmsModule), same selection rules.
 */
container.provide<StorageProvider>(STORAGE_PROVIDER, () => {
  const name = container.get(ConfigService).get<string>('STORAGE_PROVIDER', 's3');
  switch (name) {
    case 's3':
      return container.get(S3StorageProvider);
    case 'local':
      return container.get(LocalStorageProvider);
    default:
      throw new Error(`Unsupported STORAGE_PROVIDER: ${name}`);
  }
});

container.provide<SmsProvider>(SMS_PROVIDER, () => {
  const name = container.get(ConfigService).get<string>('SMS_PROVIDER', 'twilio');
  switch (name) {
    case 'twilio': {
      const twilio = container.get(TwilioSmsProvider);
      return twilio.isConfigured() ? twilio : container.get(NullSmsProvider);
    }
    case 'null':
      return container.get(NullSmsProvider);
    default:
      throw new Error(`Unsupported SMS_PROVIDER: ${name}`);
  }
});
