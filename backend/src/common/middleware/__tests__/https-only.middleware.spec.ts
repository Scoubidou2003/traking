import { httpsOnly } from '../https-only.middleware';

function run(req: Partial<Record<string, unknown>>) {
  const res = {
    redirect: jest.fn(),
    status: jest.fn().mockReturnThis(),
    json: jest.fn(),
  };
  const next = jest.fn();
  httpsOnly('/api/v1/health')(
    {
      headers: { host: 'api.example.com' },
      originalUrl: '/api/v1/x?a=1',
      path: '/api/v1/x',
      ...req,
    } as never,
    res as never,
    next,
  );
  return { res, next };
}

describe('httpsOnly', () => {
  it('lets HTTPS requests through', () => {
    const { next, res } = run({ secure: true, method: 'POST' });
    expect(next).toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });

  it('redirects plain-HTTP reads to https with 308', () => {
    const { res, next } = run({ secure: false, method: 'GET' });
    expect(next).not.toHaveBeenCalled();
    expect(res.redirect).toHaveBeenCalledWith(308, 'https://api.example.com/api/v1/x?a=1');
  });

  it('refuses plain-HTTP writes instead of redirecting them', () => {
    const { res, next } = run({ secure: false, method: 'POST' });
    expect(next).not.toHaveBeenCalled();
    expect(res.redirect).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(403);
  });

  it('keeps health probes reachable over HTTP', () => {
    const { next } = run({ secure: false, method: 'GET', path: '/api/v1/health/live' });
    expect(next).toHaveBeenCalled();
  });
});
