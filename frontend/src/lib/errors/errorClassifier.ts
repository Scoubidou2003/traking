import { AxiosError } from 'axios';
import { AppError, ErrorCategory, ErrorSeverity } from './errorTypes';

function getCategory(status: number): ErrorCategory {
  if (status === 401 || status === 403) return ErrorCategory.AUTH;
  if (status === 422 || status === 400) return ErrorCategory.VALIDATION;
  if (status === 404) return ErrorCategory.NOT_FOUND;
  if (status >= 500) return ErrorCategory.SERVER;
  if (status === 0) return ErrorCategory.NETWORK;
  return ErrorCategory.UNKNOWN;
}

function getSeverity(category: ErrorCategory, status: number): ErrorSeverity {
  if (status >= 500) return ErrorSeverity.FATAL;
  if (category === ErrorCategory.AUTH) return ErrorSeverity.HIGH;
  if (category === ErrorCategory.VALIDATION) return ErrorSeverity.LOW;
  if (category === ErrorCategory.NOT_FOUND) return ErrorSeverity.MEDIUM;
  if (category === ErrorCategory.NETWORK) return ErrorSeverity.HIGH;
  return ErrorSeverity.MEDIUM;
}

export function classifyError(error: unknown): AppError {
  if (error instanceof AxiosError) {
    const status = error.response?.status ?? 0;
    const responseData = error.response?.data as Record<string, unknown> | undefined;
    const message =
      (responseData?.message as string) ??
      (responseData?.messageFR as string) ??
      error.message ??
      'An error occurred';
    const fieldErrors = responseData?.errors as Record<string, string[]> | undefined;
    const category = getCategory(status);
    return {
      message,
      status,
      category,
      severity: getSeverity(category, status),
      fieldErrors,
      originalError: error,
    };
  }

  if (error instanceof Error) {
    return {
      message: error.message,
      status: 0,
      category: ErrorCategory.RUNTIME,
      severity: ErrorSeverity.MEDIUM,
      stack: error.stack,
      originalError: error,
    };
  }

  return {
    message: 'An unexpected error occurred',
    status: 0,
    category: ErrorCategory.UNKNOWN,
    severity: ErrorSeverity.MEDIUM,
    originalError: error,
  };
}
