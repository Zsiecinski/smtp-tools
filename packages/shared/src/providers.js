/**
 * SMTP provider configurations
 */
export const PROVIDERS = {
  brevo_service: {
    id: 'brevo',
    host: 'smtp-relay.brevo.com',
    port: 587,
    tls: 'starttls',
    userHint: 'Use full email',
    passHint: 'Use Brevo SMTP key'
  },
  send_grid_service: {
    id: 'sendgrid',
    host: 'smtp.sendgrid.net',
    port: 587,
    tls: 'starttls',
    userDefault: 'apikey',
    passHint: 'Use SendGrid API key'
  },
  aws_ses_service: {
    id: 'ses',
    host: 'email-smtp.<region>.amazonaws.com',
    port: 465,
    tls: 'ssl',
    notes: '587 STARTTLS also supported; replace <region> (e.g., us-east-1)'
  },
  mailchimp_service: {
    id: 'mandrill',
    host: 'smtp.mandrillapp.com',
    port: 587,
    tls: 'starttls',
    passHint: 'Password is Mandrill API key'
  },
  smtp_service: {
    id: 'custom',
    host: '',
    port: 587,
    tls: 'starttls',
    userHint: 'Use your SMTP username',
    passHint: 'Prefer app password/API key'
  }
};
