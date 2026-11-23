import { ConfigService } from '@/server/config';
import { ContactKind } from '@prisma/client';
import { PublicServicesService } from '@/server/modules/public-services/public-services.service';
import { TemplateRenderer } from '@/server/modules/email/template-renderer';
import { EmailOptions } from '@/server/modules/email/interfaces/email.interface';

const flush = () => new Promise(resolve => setImmediate(resolve));

function build(inbox: string) {
  const sent: EmailOptions[] = [];
  const prisma = {
    shipment: { findUnique: jest.fn() },
    contactRequest: {
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => ({
        id: 'abcd1234-0000-0000-0000-000000000000',
        createdAt: new Date('2026-11-19T10:00:00Z'),
        phone: null,
        company: null,
        ...data,
      })),
    },
  };
  const values: Record<string, unknown> = { 'email.contactInbox': inbox, 'jwt.secret': 'x' };
  const config = {
    get: (key: string, fallback?: unknown) => values[key] ?? fallback,
  } as unknown as ConfigService;
  const email = {
    sendEmail: jest.fn(async (o: EmailOptions) => (sent.push(o), { success: true })),
  };
  const logger = { warn: jest.fn(), error: jest.fn(), log: jest.fn() };
  const service = new PublicServicesService(
    prisma as never,
    {} as never,
    config,
    email as never,
    logger as never
  );
  return { service, sent, prisma };
}

const MESSAGE = {
  kind: ContactKind.SUPPORT,
  name: 'Awa <b>',
  email: 'Awa@Test.fr',
  subject: 'Prix\npour Madrid',
  message: 'Bonjour,\n<script>alert(1)</script>',
};

describe('contact form forwarding', () => {
  it('emails the message to the configured inbox, replying to the sender', async () => {
    const { service, sent } = build('team@hexatrace.test');
    const res = await service.contact(MESSAGE);
    await flush();
    expect(res.reference).toBe('ABCD1234');
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe('team@hexatrace.test');
    expect(sent[0].replyTo).toBe('awa@test.fr');
    // The sender's subject is folded on one line before going into a header.
    expect(sent[0].subject).toBe('[HexaTrace] Question / support : Prix pour Madrid');
    expect(sent[0].template).toBe('contact-request');
    expect(sent[0].text).toContain('<script>alert(1)</script>');
  });

  it('sends nothing when no inbox is configured', async () => {
    const { service, sent } = build('');
    await service.contact(MESSAGE);
    await flush();
    expect(sent).toHaveLength(0);
  });

  it('renders the sender text escaped in the HTML email', async () => {
    const { service, sent } = build('team@hexatrace.test');
    await service.contact(MESSAGE);
    await flush();
    const html = new TemplateRenderer({ error: jest.fn() } as never).render(
      'contact-request',
      sent[0].context!
    );
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('Awa &lt;b&gt;');
  });
});

describe('contact form anti-spam', () => {
  it.each([
    ['the hidden field is filled', { website: 'http://spam.example' }],
    ['the form was sent too fast', { fillMs: 400 }],
  ])('saves and forwards nothing when %s, but answers as usual', async (_, trap) => {
    const { service, sent, prisma } = build('team@hexatrace.test');
    const res = await service.contact({ ...MESSAGE, ...trap });
    await flush();
    expect(res.reference).toMatch(/^[0-9A-F]{8}$/);
    expect(prisma.contactRequest.create).not.toHaveBeenCalled();
    expect(sent).toHaveLength(0);
  });

  it('accepts a message filled in at a human pace', async () => {
    const { service, sent, prisma } = build('team@hexatrace.test');
    await service.contact({ ...MESSAGE, website: '', fillMs: 9000 });
    await flush();
    expect(prisma.contactRequest.create).toHaveBeenCalledTimes(1);
    expect(sent).toHaveLength(1);
  });
});
