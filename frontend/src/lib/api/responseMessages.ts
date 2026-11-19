import { AxiosError } from 'axios';

export function extractErrorMessage(error: unknown): string {
  if (error instanceof AxiosError && error.response?.data) {
    const data = error.response.data as Record<string, unknown>;
    return (
      (data.messageFR as string) ??
      (data.message as string) ??
      (Array.isArray(data.errors) ? (data.errors as string[]).join(', ') : null) ??
      'An error occurred'
    );
  }
  if (error instanceof Error) return error.message;
  return 'An unexpected error occurred';
}

export function extractValidationErrors(error: unknown): Record<string, string[]> {
  if (error instanceof AxiosError && error.response?.data) {
    const data = error.response.data as Record<string, unknown>;
    if (data.errors && typeof data.errors === 'object' && !Array.isArray(data.errors)) {
      return data.errors as Record<string, string[]>;
    }
  }
  return {};
}

export function isEmailVerificationRequired(error: unknown): boolean {
  if (error instanceof AxiosError && error.response?.status === 400) {
    const data = error.response.data as Record<string, unknown>;
    return Boolean(data.is_email_send);
  }
  return false;
}

export function getErrorStatusCode(error: unknown): number | null {
  if (error instanceof AxiosError) return error.response?.status ?? null;
  return null;
}
