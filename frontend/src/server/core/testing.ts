import { Container, type Token } from './di';

/**
 * Test helper with the surface of @nestjs/testing the backend's unit tests
 * used: `Test.createTestingModule({ providers }).compile()`, then `get` /
 * `resolve`. Builds an isolated container: listed providers are used as given
 * (useValue / useClass / useFactory), everything else is constructed from its
 * constructor metadata like in the app. Test-only.
 */
type Provider =
  | Token
  | { provide: Token; useValue: unknown }
  | { provide: Token; useClass: new (...args: never[]) => unknown }
  | { provide: Token; useFactory: (...args: unknown[]) => unknown; inject?: Token[] };

export interface TestingModule {
  get<T>(token: Token<T>): T;
  resolve<T>(token: Token<T>): Promise<T>;
  close(): Promise<void>;
}

class TestingModuleBuilder {
  private readonly overrides = new Map<Token, unknown>();

  constructor(private readonly providers: Provider[]) {}

  overrideProvider(token: Token) {
    return {
      useValue: (value: unknown) => {
        this.overrides.set(token, value);
        return this;
      },
    };
  }

  async compile(): Promise<TestingModule> {
    const container = new Container();
    for (const p of this.providers) {
      if (typeof p !== 'object' || p === null || !('provide' in p)) continue;
      if ('useValue' in p) container.override(p.provide, p.useValue);
      else if ('useClass' in p) container.provide(p.provide, () => container.get(p.useClass as Token));
      else if ('useFactory' in p) {
        container.provide(p.provide, () => p.useFactory(...(p.inject ?? []).map(t => container.get(t))));
      }
    }
    for (const [token, value] of this.overrides) container.override(token, value);
    return {
      get: token => container.get(token),
      resolve: async token => container.get(token),
      close: async () => undefined,
    };
  }
}

export const Test = {
  createTestingModule(metadata: { providers?: Provider[]; imports?: unknown[] }): TestingModuleBuilder {
    return new TestingModuleBuilder(metadata.providers ?? []);
  },
};
