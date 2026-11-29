import type { ComponentType } from "react";
import {
  IconBook,
  IconBox,
  IconBrandChrome,
  IconBrandFacebook,
  IconBriefcase,
  IconCamera,
  IconCode,
  IconDatabase,
  IconDatabaseExport,
  IconDeviceDesktop,
  IconDeviceFloppy,
  IconDeviceGamepad2,
  IconDeviceMobile,
  IconFile,
  IconFileZip,
  IconFolder,
  IconKey,
  IconLock,
  IconMessageChatbot,
  IconMusic,
  IconPhoto,
  IconPuzzle,
  IconServer,
  IconShieldLock,
  IconTerminal2,
  IconWorld,
} from "@tabler/icons-react";
import type { Tone } from "./ui";

type IconComp = ComponentType<{ size?: number; stroke?: number; "aria-hidden"?: boolean }>;

/** Иконки для категорий и проектов (ключ хранится в базе). */
export const ICONS: Record<string, IconComp> = {
  world: IconWorld,
  puzzle: IconPuzzle,
  "database-export": IconDatabaseExport,
  "device-gamepad-2": IconDeviceGamepad2,
  box: IconBox,
  lock: IconLock,
  folder: IconFolder,
  code: IconCode,
  terminal: IconTerminal2,
  server: IconServer,
  database: IconDatabase,
  "brand-chrome": IconBrandChrome,
  "message-chatbot": IconMessageChatbot,
  "brand-facebook": IconBrandFacebook,
  key: IconKey,
  "shield-lock": IconShieldLock,
  "device-floppy": IconDeviceFloppy,
  "device-desktop": IconDeviceDesktop,
  "device-mobile": IconDeviceMobile,
  photo: IconPhoto,
  camera: IconCamera,
  music: IconMusic,
  book: IconBook,
  briefcase: IconBriefcase,
  file: IconFile,
  "file-zip": IconFileZip,
};

export const ICON_KEYS = Object.keys(ICONS);

export function AppIcon({ name, size = 16, stroke = 1.75 }: { name?: string | null; size?: number; stroke?: number }) {
  const C = (name && ICONS[name]) || IconFolder;
  return <C size={size} stroke={stroke} aria-hidden />;
}

/** Цвет плитки по иконке категории. */
export function toneForIcon(icon: string | null | undefined, secure = false): Tone {
  if (secure) return "danger";
  switch (icon) {
    case "puzzle":
    case "brand-chrome":
    case "code":
      return "pro";
    case "database-export":
    case "message-chatbot":
      return "success";
    case "device-gamepad-2":
      return "warning";
    case "box":
    case "folder":
      return "neutral";
    default:
      return "accent";
  }
}
