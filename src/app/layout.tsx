export const metadata = {
  title: "Agent Orchestration Platform",
  description: "Blue Orange Digital Agent Management",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
