import { Injectable } from '@/server/core/nest';
import * as handlebars from 'handlebars';
import { LoggerService } from '@/server/logging/logger';
import { EMAIL_TEMPLATES } from './templates.generated';

/**
 * Compiles and caches Handlebars email templates. Extracted from EmailService
 * so the mail catalog stays a thin domain layer and the templating engine has
 * a single, testable home.
 */
@Injectable()
export class TemplateRenderer {
  /** Compiled templates, by name. */
  private readonly cache = new Map<string, handlebars.TemplateDelegate>();

  constructor(private readonly logger: LoggerService) {
    handlebars.registerHelper('currentYear', () => new Date().getFullYear());
  }

  /** Render a template by name to HTML, compiling and caching on first use. */
  render(templateName: string, context: Record<string, unknown>): string {
    try {
      let compiled = this.cache.get(templateName);
      if (!compiled) {
        // Embedded at build time (templates/*.hbs → templates.generated.ts):
        // a serverless bundle has no template files on disk.
        const source = EMAIL_TEMPLATES[templateName];
        if (source === undefined) {
          throw new Error(`Template not found: ${templateName}`);
        }
        compiled = handlebars.compile(source);
        this.cache.set(templateName, compiled);
      }
      return compiled(context);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      const stack = error instanceof Error ? error.stack : undefined;
      this.logger.error(
        `Failed to compile template ${templateName}: ${message}`,
        stack,
        'TemplateRenderer'
      );
      throw error;
    }
  }
}
