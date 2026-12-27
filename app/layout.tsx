import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = { title: 'Probity', description: 'Checks that a new vendor is who they say they are, before anyone pays them.' };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><head><link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" /><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600;700&display=swap" /></head><body>{children}</body></html>;
}
