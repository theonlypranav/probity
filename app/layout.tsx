import type { Metadata } from 'next';
import '@fontsource-variable/instrument-sans/standard.css';
import './globals.css';
export const metadata: Metadata = { title: 'Probity', description: 'Checks that a new vendor is who they say they are, before anyone pays them.' };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
