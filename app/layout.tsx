import type { Metadata, Viewport } from "next";
import { isOwner } from "@/lib/auth/owner";
import { signOut } from "./unlock/actions";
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

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const owner = await isOwner();
  return (
    <html lang="en">
      <body className="app-shell">
        <main className="app-main safe-top">
          {owner && (
            <form action={signOut} className="sign-out">
              <button className="btn btn-ghost" type="submit">Sign out</button>
            </form>
          )}
          {children}
        </main>
        {owner && <Navigation />}
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
