import axios, { AxiosError, AxiosInstance, InternalAxiosRequestConfig } from 'axios';
import { getApiBaseUrl } from '@/lib/env';
import { TokenManager } from './tokenManager';

export interface HttpErrorData {
  message: string;
  status: number;
  details?: unknown;
}

export class HttpError extends Error {
  public readonly status: number;
  public readonly details?: unknown;

  constructor({ message, status, details }: HttpErrorData) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.details = details;
  }
}

interface QueueItem {
  resolve: (token: string) => void;
  reject: (err: AxiosError) => void;
}

// Module-level singletons shared across ALL HttpClient instances.
// This prevents concurrent refresh attempts when multiple services
// fire requests at the same time with an expired token.
let isRefreshing = false;
let failedQueue: QueueItem[] = [];
// Single-flight refresh: the API rotates the refresh token and treats a reused
// one as theft, so two concurrent refreshes would revoke the whole session.
let refreshPromise: Promise<string> | null = null;

function processQueue(error: AxiosError | null, token: string | null = null): void {
  failedQueue.forEach(p => (error ? p.reject(error) : p.resolve(token!)));
  failedQueue = [];
}

const AUTH_SKIP_PATTERN =
  /\/auth\/(login|login\/mfa|register|logout|refresh|request-password-reset|reset-password|verify-email\/code|resend-verification)$/;

function isAuthEndpoint(url?: string): boolean {
  return !!url && AUTH_SKIP_PATTERN.test(url);
}

export abstract class HttpClient {
  private readonly baseUrlOverride?: string;
  protected readonly client: AxiosInstance;

  constructor(baseUrl?: string) {
    this.baseUrlOverride = baseUrl;
    this.client = axios.create({
      headers: { 'Content-Type': 'application/json' },
      withCredentials: true,
    });
    this.setupInterceptors();
  }

  /**
   * Resolved per request instead of once in the constructor: services are
   * instantiated at module load, which in the browser happens before
   * `window.__ENV` is guaranteed to be readable.
   */
  protected get baseUrl(): string {
    return this.baseUrlOverride ?? getApiBaseUrl();
  }

  private setupInterceptors(): void {
    // Request interceptor — proactive refresh + attach token
    this.client.interceptors.request.use(
      async (config: InternalAxiosRequestConfig) => {
        config.baseURL = this.baseUrl;
        // The API localizes its error messages from this header.
        if (typeof document !== 'undefined' && config.headers) {
          config.headers['x-lang'] = document.documentElement.lang || 'fr';
        }
        // Let the browser set the multipart boundary itself.
        if (typeof FormData !== 'undefined' && config.data instanceof FormData && config.headers) {
          config.headers['Content-Type'] = 'multipart/form-data';
        }

        if (isAuthEndpoint(config.url)) return config;

        const timeUntilExpiry = TokenManager.getTimeUntilExpiry();
        const TWO_MINUTES = 2 * 60 * 1000;

        if (timeUntilExpiry !== null && timeUntilExpiry < TWO_MINUTES && !isRefreshing) {
          isRefreshing = true;
          try {
            processQueue(null, await this.refreshSession());
          } catch {
            // Continue — 401 reactive handler will take over if needed
          } finally {
            isRefreshing = false;
          }
        }

        const token = TokenManager.getAccessToken();
        if (token && config.headers) {
          config.headers.Authorization = `Bearer ${token}`;
        }
        return config;
      },
      error => Promise.reject(error)
    );

    // Response interceptor — reactive refresh on 401
    this.client.interceptors.response.use(
      response => response,
      async (error: AxiosError) => {
        const original = error.config as InternalAxiosRequestConfig & { _retry?: boolean };

        if (error.response?.status !== 401 || original._retry || isAuthEndpoint(original.url)) {
          return Promise.reject(error);
        }

        if (isRefreshing) {
          return new Promise<string>((resolve, reject) => {
            failedQueue.push({ resolve, reject });
          })
            .then(token => {
              original.headers.Authorization = `Bearer ${token}`;
              return this.client(original);
            })
            .catch(err => Promise.reject(err));
        }

        original._retry = true;
        isRefreshing = true;

        try {
          const token = await this.refreshSession();
          processQueue(null, token);
          original.headers.Authorization = `Bearer ${token}`;
          return this.client(original);
        } catch (refreshError) {
          processQueue(refreshError as AxiosError, null);
          TokenManager.clearTokens();
          const { useAuthStore } = await import('@/stores/auth.store');
          useAuthStore.getState().logout();
          return Promise.reject(refreshError);
        } finally {
          isRefreshing = false;
        }
      }
    );
  }

  /** Trade the HttpOnly refresh cookie for a new access token (shared in-flight call). */
  protected refreshSession(): Promise<string> {
    refreshPromise ??= this.client
      .post<{ accessToken: string }>('/auth/refresh', {})
      .then(response => {
        TokenManager.setAccessToken(response.data.accessToken);
        return response.data.accessToken;
      })
      .finally(() => {
        refreshPromise = null;
      });
    return refreshPromise;
  }

  protected async get<T>(url: string, params?: Record<string, unknown>): Promise<T> {
    const response = await this.client.get<T>(url, { params });
    return response.data;
  }

  protected async post<T>(url: string, data?: unknown): Promise<T> {
    const response = await this.client.post<T>(url, data);
    return response.data;
  }

  protected async getBlob(url: string, params?: Record<string, unknown>): Promise<Blob> {
    const response = await this.client.get<Blob>(url, { params, responseType: 'blob' });
    return response.data;
  }

  protected async getText(url: string): Promise<string> {
    const response = await this.client.get<string>(url, { responseType: 'text' });
    return response.data;
  }

  protected async put<T>(url: string, data?: unknown): Promise<T> {
    const response = await this.client.put<T>(url, data);
    return response.data;
  }

  protected async patch<T>(url: string, data?: unknown): Promise<T> {
    const response = await this.client.patch<T>(url, data);
    return response.data;
  }

  protected async delete<T>(url: string): Promise<T> {
    const response = await this.client.delete<T>(url);
    return response.data;
  }
}
