import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transporter?: nodemailer.Transporter;

  constructor(private config: ConfigService) {
    const host = config.get<string>('SMTP_HOST');
    if (host) {
      this.transporter = nodemailer.createTransport({
        host, port: Number(config.get('SMTP_PORT') ?? 587),
        auth: config.get('SMTP_USER') ? { user: config.get('SMTP_USER'), pass: config.get('SMTP_PASS') } : undefined,
      });
    }
  }

  async sendPasswordReset(to: string, link: string) {
    if (this.transporter) {
      await this.transporter.sendMail({
        from: this.config.get('SMTP_FROM') ?? 'no-reply@clinic.local', to,
        subject: 'Reset your password',
        text: `Use this link to reset your password (valid for 30 minutes):\n${link}`,
      });
      return;
    }
    if (this.config.get('NODE_ENV') === 'production') {
      this.logger.error('SMTP is not configured; password reset email could not be sent');
      return;
    }
    // Development only: no SMTP configured, so surface the link on the console.
    this.logger.warn(`[DEV ONLY] Password reset link for ${to}: ${link}`);
  }
}
