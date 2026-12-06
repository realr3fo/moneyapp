import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Navigation } from "./nav";
import { ServiceWorkerRegister } from "./sw-register";

export const metadata: Metadata = {
  title: { default: "Moneyapp", template: "%s · Moneyapp" },
  description: "A daily spending tracker.",
  applicationName: "Moneyapp",
  appleWebApp: { capable: true, title: "Moneyapp", statusBarStyle: "black-translucent" },
  icons: { icon: "/icons/icon-192.png?v=2", apple: "/icons/apple-touch-icon.png?v=2" },
};

export const viewport: Viewport = {
  themeColor: "#14131c",
  colorScheme: "dark",
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="app-shell">
        <main className="app-main safe-top">{children}</main>
        <Navigation />
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
