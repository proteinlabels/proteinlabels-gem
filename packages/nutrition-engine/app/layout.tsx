import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'ProteinLabels.com — Objective Protein Comparison',
  description:
    'Formulaic, cross-category protein label intelligence comparing whole foods, packaged CPG goods, and dietary supplements.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body
        style={{
          fontFamily:
            '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
          margin: 0,
          backgroundColor: '#f9fafb',
          color: '#111827',
        }}
      >
        {children}
      </body>
    </html>
  );
}
