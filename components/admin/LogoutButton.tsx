"use client";

export default function LogoutButton() {
  return (
    <button
      className="ml-3 rounded px-2 py-1 text-neutral-600 hover:bg-neutral-200"
      onClick={async () => {
        await fetch("/api/admin/logout", { method: "POST" });
        location.href = "/admin/login";
      }}
    >
      Log out
    </button>
  );
}
