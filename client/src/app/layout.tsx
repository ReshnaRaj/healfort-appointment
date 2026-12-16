import type { Metadata, Viewport } from 'next';
import './globals.css';
import { cn } from '@/lib/utils';
import { Sora, Roboto } from 'next/font/google';

const fontBody = Sora({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-body', display: 'swap' });
const fontHeadline = Roboto({ subsets: ['latin'], weight: ['400', '500', '700'], variable: '--font-headline', display: 'swap' });

export const viewport: Viewport = { themeColor: '#1e3a8a', width: 'device-width', initialScale: 1 };

export const metadata: Metadata = { title: 'HealFort Clinic Admin', robots: { index: false, follow: false } };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={cn('antialiased bg-background text-foreground font-body min-h-screen', fontBody.variable, fontHeadline.variable)} suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
