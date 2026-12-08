"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { MouseEvent } from "react";
import { requestJson } from "@/lib/client-request-cache";

interface Notice {
  id: string;
  title: string;
  detail: string;
  href: string;
  createdAt: string;
  read: boolean;
}

interface NotificationData {
  items: Notice[];
  unreadCount: number;
}

export function NotificationBell({ href }: { href: string }) {
  const router = useRouter();
  const [items, setItems] = useState<Notice[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [open, setOpen] = useState(false);
  const [newAlert, setNewAlert] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const previousCount = useRef<number | null>(null);

  const refresh = useCallback(async () => {
    try {
      const response = await requestJson<{ success?: boolean; data?: NotificationData }>("/api/v1/notifications", { cache: "no-store" });
      const payload = response.body;
      if (!response.ok || !payload.success || !payload.data) return;
      const nextCount = payload.data.unreadCount;
      if (previousCount.current !== null && nextCount > previousCount.current) {
        setNewAlert(true);
        window.setTimeout(() => setNewAlert(false), 5000);
      }
      previousCount.current = nextCount;
      setItems(payload.data.items.slice(0, 5));
      setUnreadCount(nextCount);
    } catch {
      // Keep the existing badge state if notifications are temporarily unavailable.
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 60_000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  async function openNotice(event: MouseEvent<HTMLAnchorElement>, notice: Notice) {
    event.preventDefault();
    if (!notice.read) {
      await fetch("/api/v1/notifications", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: notice.id }),
      }).catch(() => undefined);
      await refresh();
    }
    setOpen(false);
    router.push(notice.href);
  }

  return <div className="notification-bell-wrap" ref={root}>
    <button
      aria-expanded={open}
      aria-haspopup="dialog"
      aria-label={unreadCount ? `Notifications, ${unreadCount} unread` : "Notifications"}
      className="notification-bell"
      onClick={() => setOpen((value) => !value)}
      type="button"
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
        <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
      </svg>
      {unreadCount > 0 ? <span className="notification-badge">{unreadCount > 99 ? "99+" : unreadCount}</span> : null}
    </button>
    {newAlert ? <span className="notification-toast" role="status">New notification</span> : null}
    {open ? <section aria-label="Recent notifications" className="notification-popover" role="dialog">
      <header><div><strong>Notifications</strong><span>{unreadCount ? `${unreadCount} unread` : "You’re all caught up"}</span></div><button aria-label="Close notifications" onClick={() => setOpen(false)} type="button">×</button></header>
      {items.length ? <ul>{items.map((item) => <li className={item.read ? "notification-preview is-read" : "notification-preview is-unread"} key={item.id}>
        <Link href={item.href} onClick={(event) => void openNotice(event, item)}>
          <span className="notification-preview-dot" aria-hidden="true" />
          <span className="notification-preview-copy"><strong>{item.title}</strong><span>{item.detail}</span><time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString()}</time></span>
        </Link>
      </li>)}</ul> : <p className="notification-popover-empty">New appointments, messages and updates will appear here.</p>}
      <Link className="notification-view-all" href={href} onClick={() => setOpen(false)}>View all notifications</Link>
    </section> : null}
  </div>;
}
