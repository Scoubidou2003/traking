/**
 * The pieces of @nestjs/terminus the health indicators use, same behaviour:
 * `getStatus` builds `{ [key]: { status: 'up' | 'down', ...data } }` and a
 * failing indicator throws a HealthCheckError carrying that result.
 */
export type HealthIndicatorStatus = 'up' | 'down';

export type HealthIndicatorResult = Record<
  string,
  { status: HealthIndicatorStatus; [optionalKeys: string]: unknown }
>;

export abstract class HealthIndicator {
  protected getStatus(
    key: string,
    isHealthy: boolean,
    data?: Record<string, unknown>
  ): HealthIndicatorResult {
    return {
      [key]: Object.assign({ status: isHealthy ? 'up' : 'down' }, data),
    } as HealthIndicatorResult;
  }
}

export class HealthCheckError extends Error {
  readonly isHealthCheckError = true;

  constructor(
    message: string,
    public readonly causes: unknown
  ) {
    super(message);
  }
}
