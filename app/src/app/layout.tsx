import "@fontsource-variable/work-sans/index.css";
import "@fontsource/dm-mono/latin-400.css";
import "@fontsource/dm-mono/latin-500.css";
import "./globals.css";
import "./studio.css";
import "./theme.css";
import type { ReactNode } from "react";

export const metadata = { title: "Gatekeeper · IPO Working & IC Note", description: "Every number checked against its page. Two people sign." };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{__html:'try{if(localStorage.getItem("gatekeeper-theme")==="dark")document.documentElement.dataset.theme="dark"}catch{}'}}/>
      </head>
      <body>{children}</body>
    </html>
  );
}
