import type { Metadata } from 'next';
import './styles.css';

export const metadata: Metadata = { title: 'Nine Shows', robots: { index: false, follow: false } };
export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="pt-BR"><body>{children}</body></html>;
}
