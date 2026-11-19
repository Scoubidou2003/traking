import { Injectable } from '@/server/core/nest';
import { ConfigService } from '@/server/config';
import * as nodemailer from 'nodemailer';
import { Transporter } from 'nodemailer';
import { LoggerService } from '@/server/logging/logger';
import { t } from '@/server/i18n/translate';
import { withRetry } from '@/server/common/utils/retry.util';
import { EmailOptions, SendEmailResult } from '@/server/modules/email/interfaces/email.interface';
import { TemplateRenderer } from '@/server/modules/email/template-renderer';
import { maskEmail } from '@/server/logging/redact';

@Injectable()
export class EmailService {
  private transporter: Transporter;
  private readonly from: string;
  private readonly fromName: string;
  private readonly previewMode: boolean;

  constructor(
    private readonly configService: ConfigService,
    private readonly logger: LoggerService,
    private readonly templates: TemplateRenderer
  ) {
    const emailConfig = this.configService.get('email');
    this.from = emailConfig.from;
    this.fromName = emailConfig.fromName;
    this.previewMode = emailConfig.previewMode;

    this.initializeTransporter();
  }

  /** Frontend base URL (default lives once in configuration.ts). */
  private get frontendUrl(): string {
    return this.configService.getOrThrow<string>('app.frontendUrl');
  }

  /**
   * Initialize the email transporter based on configured provider
   */
  private initializeTransporter(): void {
    const emailConfig = this.configService.get('email');
    const provider = emailConfig.provider;

    try {
      switch (provider) {
        case 'smtp':
          this.transporter = nodemailer.createTransport({
            host: emailConfig.smtp.host,
            port: emailConfig.smtp.port,
            secure: emailConfig.smtp.secure,
            auth: {
              user: emailConfig.smtp.auth.user,
              pass: emailConfig.smtp.auth.pass,
            },
          });
          this.logger.log('SMTP email transporter initialized', 'EmailService');
          break;

        case 'ses':
          // For AWS SES, we use the SMTP interface
          this.transporter = nodemailer.createTransport({
            host: `email-smtp.${emailConfig.ses.region}.amazonaws.com`,
            port: 587,
            secure: false,
            auth: {
              user: emailConfig.ses.accessKeyId,
              pass: emailConfig.ses.secretAccessKey,
            },
          });
          this.logger.log('AWS SES email transporter initialized', 'EmailService');
          break;

        case 'sendgrid':
          this.transporter = nodemailer.createTransport({
            host: 'smtp.sendgrid.net',
            port: 587,
            secure: false,
            auth: {
              user: 'apikey',
              pass: emailConfig.sendgrid.apiKey,
            },
          });
          this.logger.log('SendGrid email transporter initialized', 'EmailService');
          break;

        default:
          throw new Error(`Unsupported email provider: ${provider}`);
      }

      // In preview mode, use ethereal email for testing
      if (this.previewMode) {
        this.createTestAccount();
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      const stack = error instanceof Error ? error.stack : undefined;
      this.logger.error(
        `Failed to initialize email transporter: ${message}`,
        stack,
        'EmailService'
      );
      throw error;
    }
  }

  /**
   * Create a test account for preview mode (development)
   */
  private async createTestAccount(): Promise<void> {
    try {
      const testAccount = await nodemailer.createTestAccount();
      this.transporter = nodemailer.createTransport({
        host: 'smtp.ethereal.email',
        port: 587,
        secure: false,
        auth: {
          user: testAccount.user,
          pass: testAccount.pass,
        },
      });
      this.logger.log(
        'Email preview mode enabled - Using Ethereal Email for testing',
        'EmailService'
      );
    } catch {
      this.logger.warn(
        'Failed to create test account, using configured transporter',
        'EmailService'
      );
    }
  }

  /**
   * Send an email
   */
  async sendEmail(options: EmailOptions): Promise<SendEmailResult> {
    try {
      const { to, subject, html, text, template, context, attachments, cc, bcc, replyTo } = options;

      let emailHtml = html;
      const emailText = text;

      // If template is specified, compile and render it
      if (template) {
        emailHtml = this.templates.render(template, context || {});
      }

      const mailOptions = {
        from: `${this.fromName} <${this.from}>`,
        to: Array.isArray(to) ? to.join(', ') : to,
        subject,
        html: emailHtml,
        text: emailText,
        attachments,
        cc: cc ? (Array.isArray(cc) ? cc.join(', ') : cc) : undefined,
        bcc: bcc ? (Array.isArray(bcc) ? bcc.join(', ') : bcc) : undefined,
        replyTo: replyTo || undefined,
      };

      // Retry transient transport failures (connection blips) with backoff so a
      // momentary SMTP hiccup doesn't permanently strand a verification/OTP mail.
      const maxRetries = this.configService.get<number>('email.maxRetries', 3);
      const info = await withRetry(() => this.transporter.sendMail(mailOptions), {
        attempts: maxRetries,
        onRetry: (attempt, error) => {
          const reason = error instanceof Error ? error.message : String(error);
          this.logger.warn(
            `Email send attempt ${attempt} to ${maskEmail(Array.isArray(to) ? to[0] : String(to))} failed (${reason}); retrying`,
            'EmailService'
          );
        },
      });

      // Get preview URL in preview mode
      const previewUrl = this.previewMode ? nodemailer.getTestMessageUrl(info) : undefined;

      if (previewUrl) {
        this.logger.log(`Email preview URL: ${previewUrl}`, 'EmailService');
      }

      this.logger.log(
        `Email sent successfully to ${maskEmail(Array.isArray(to) ? to[0] : String(to))}. Message ID: ${info.messageId}`,
        'EmailService'
      );

      return {
        success: true,
        messageId: info.messageId,
        previewUrl: previewUrl || undefined,
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      const stack = error instanceof Error ? error.stack : undefined;
      this.logger.error(`Failed to send email: ${message}`, stack, 'EmailService');
      return {
        success: false,
        error: message,
      };
    }
  }

  /**
   * Send password reset email
   */
  async sendPasswordResetEmail(
    to: string,
    resetToken: string,
    userName?: string
  ): Promise<SendEmailResult> {
    const resetUrl = `${this.frontendUrl}/reset-password?token=${resetToken}`;

    return this.sendEmail({
      to,
      subject: t('email.passwordReset.subject', 'Password Reset Request'),
      template: 'password-reset',
      context: {
        userName: userName || 'User',
        resetUrl,
        resetToken,
        expiryTime: '1 hour',
      },
    });
  }

  /**
   * One-time sign-in code for the OTP login flow.
   */
  async sendLoginOtpEmail(
    to: string,
    code: string,
    expiryMinutes: number,
    userName?: string
  ): Promise<SendEmailResult> {
    return this.sendEmail({
      to,
      subject: t('email.loginOtp.subject', 'Your sign-in code'),
      template: 'login-otp',
      context: {
        userName: userName || null,
        code,
        expiryMinutes,
      },
    });
  }

  /**
   * Welcome notification for admins provisioned with loginMethod=OTP.
   * Replaces the temp-password admin-invite email when the new admin does
   * not have a password to receive.
   */
  async sendOtpAdminInviteEmail(
    to: string,
    options: { userName?: string; invitedBy?: string }
  ): Promise<SendEmailResult> {
    return this.sendEmail({
      to,
      subject: t('email.adminInviteOtp.subject', 'Your administrator account is ready'),
      template: 'admin-invite-otp',
      context: {
        email: to,
        userName: options.userName || null,
        invitedBy: options.invitedBy || null,
        loginUrl: `${this.frontendUrl}/login`,
      },
    });
  }

  /**
   * Send welcome email
   */
  async sendWelcomeEmail(to: string, userName: string): Promise<SendEmailResult> {
    return this.sendEmail({
      to,
      subject: t('email.welcome.subject', 'Welcome to NestJS Starter'),
      template: 'welcome',
      context: {
        userName,
        loginUrl: `${this.frontendUrl}/login`,
      },
    });
  }

  /**
   * Send email verification email with a code AND a link.
   * Both target the same EmailVerification row server-side; the user can
   * use either path to complete verification.
   */
  async sendEmailVerification(
    to: string,
    verificationCode: string,
    userName?: string,
    verificationLink?: string
  ): Promise<SendEmailResult> {
    return this.sendEmail({
      to,
      subject: t('email.emailVerification.subject', 'Verify Your Email Address'),
      template: 'email-verification',
      context: {
        userName: userName || 'User',
        verificationCode,
        verificationLink: verificationLink ?? null,
      },
    });
  }

  /**
   * Open a real SMTP connection and authenticate, reusing the transporter this
   * service already holds — SmtpHealthIndicator borrows it rather than building
   * a second one per probe.
   *
   * Rethrows the raw driver error on purpose. Returning a bare `false` here
   * discarded the driver's error code, which is the only thing that lets the
   * health indicator map a failure to a safe public message instead of leaking
   * `getaddrinfo ENOTFOUND smtp.example.com` onto an unauthenticated route.
   * The caller owns the timeout and decides what is safe to expose.
   */
  async verifyConnection(): Promise<void> {
    try {
      await this.transporter.verify();
      this.logger.log('Email transporter connection verified', 'EmailService');
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      const stack = error instanceof Error ? error.stack : undefined;
      this.logger.error(`Email transporter verification failed: ${message}`, stack, 'EmailService');
      throw error;
    }
  }
}
