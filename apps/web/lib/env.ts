import 'server-only';

export const env = {
  appName: process.env.APP_NAME ?? 'Panoptes',
  appUrl: process.env.APP_URL ?? 'http://localhost:3000',
  googleEnabled: Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET),
  microsoftEnabled: Boolean(process.env.AUTH_MICROSOFT_ID && process.env.AUTH_MICROSOFT_SECRET),
  redisUrl: process.env.REDIS_URL ?? 'redis://localhost:6379',
  supportWidget: process.env.NEXT_PUBLIC_SUPPORT_WIDGET ?? '',
  supportWidgetId: process.env.NEXT_PUBLIC_SUPPORT_WIDGET_ID ?? '',
};
