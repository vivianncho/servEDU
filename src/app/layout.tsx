import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Inter } from "next/font/google";
import { cookies } from "next/headers";
import { campusThemeCss, campusPalettes } from "@/lib/theme";
import { getCurrentUser } from "@/server/auth/guards";
import { getBrowsingCampus } from "@/server/campus/service";
import "./globals.css";

const display = Bricolage_Grotesque({ subsets: ["latin"], weight: ["600", "700", "800"], variable: "--font-bricolage", display: "swap" });
const body = Inter({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  title: "ServEDU — campus talent, student trusted",
  description: "Discover trusted student services on your campus.",
};

/** The school the viewer browses (signed-in or guest); its colors theme the whole app. */
const themeCampus = async () => getBrowsingCampus(await getCurrentUser()).catch(() => null);

export async function generateViewport(): Promise<Viewport> {
  const c = await themeCampus();
  const p = c ? campusPalettes(c.colorPrimary, c.colorAccent) : null;
  return {
    width: "device-width",
    initialScale: 1,
    viewportFit: "cover",
    themeColor: [
      { media: "(prefers-color-scheme: light)", color: p?.light["--theme-color"] ?? "#101b30" },
      { media: "(prefers-color-scheme: dark)", color: p?.dark["--theme-color"] ?? "#0c1424" },
    ],
  };
}

/** Appearance (Light / Dark) is a cookie, applied on the server so there's no flash. Unset = follow the device. */
export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const theme = (await cookies()).get("servedu_theme")?.value;
  const campus = await themeCampus();
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`} data-theme={theme === "light" || theme === "dark" ? theme : undefined}>
      <head>{campus && <style id="campus-theme" dangerouslySetInnerHTML={{ __html: campusThemeCss(campus.colorPrimary, campus.colorAccent) }} />}</head>
      <body>{children}</body>
    </html>
  );
}
