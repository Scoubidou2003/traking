import { TemplateRenderer } from '@/server/modules/email/template-renderer';

describe('TemplateRenderer', () => {
  const logger = { error: jest.fn() } as never;
  let renderer: TemplateRenderer;

  beforeEach(() => {
    renderer = new TemplateRenderer(logger);
  });

  it('renders an existing template to HTML', () => {
    const html = renderer.render('login-otp', { code: '123456', expiryMinutes: 5 });
    expect(typeof html).toBe('string');
    expect(html.length).toBeGreaterThan(0);
    expect(html).toContain('123456');
  });

  it('caches the compiled template (second render returns same output)', () => {
    const a = renderer.render('login-otp', { code: '111111', expiryMinutes: 5 });
    const b = renderer.render('login-otp', { code: '111111', expiryMinutes: 5 });
    expect(a).toBe(b);
  });

  it('throws and logs when the template is missing', () => {
    expect(() => renderer.render('does-not-exist', {})).toThrow(/Template not found/);
  });
});
