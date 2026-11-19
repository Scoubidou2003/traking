import { Injectable } from '@nestjs/common';
import * as handlebars from 'handlebars';
import * as fs from 'fs';
import * as path from 'path';
import { LoggerService } from '@common/logging/logger.service';

/**
 * Compiles and caches Handlebars email templates. Extracted from EmailService
 * so the mail catalog stays a thin domain layer and the templating engine has
 * a single, testable home.
 */
@Injectable()
export class TemplateRenderer {
  /**
   * Resolved from __dirname, not from `process.cwd()/src`. nest-cli.json copies
   * `modules/email/templates/**` into `dist`, and the production image ships
   * only `dist` — a cwd+`src` path resolves to a directory that does not exist
   * there, so every templated email threw "Template not found". __dirname is
   * `src/modules/email` under ts-node/Jest and `dist/modules/email` in the
   * built image, and the templates sit beside it in both.
   */
  private readonly templatesPath = path.join(__dirname, 'templates');
  private readonly cache = new Map<string, handlebars.TemplateDelegate>();

  constructor(private readonly logger: LoggerService) {
    handlebars.registerHelper('currentYear', () => new Date().getFullYear());
  }

  /** Render a template by name to HTML, compiling and caching on first use. */
  render(templateName: string, context: Record<string, unknown>): string {
    try {
      let compiled = this.cache.get(templateName);
      if (!compiled) {
        const templatePath = path.join(this.templatesPath, `${templateName}.hbs`);
        if (!fs.existsSync(templatePath)) {
          throw new Error(`Template not found: ${templateName}`);
        }
        compiled = handlebars.compile(fs.readFileSync(templatePath, 'utf-8'));
        this.cache.set(templateName, compiled);
      }
      return compiled(context);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      const stack = error instanceof Error ? error.stack : undefined;
      this.logger.error(
        `Failed to compile template ${templateName}: ${message}`,
        stack,
        'TemplateRenderer',
      );
      throw error;
    }
  }
}
