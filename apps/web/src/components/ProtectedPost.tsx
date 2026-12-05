import type { ReactNode } from "react";

export function ProtectedPost({ children }: { children: ReactNode }) {
  return (
    <div
      className="protected-post"
      onCopy={(event) => event.preventDefault()}
      onCut={(event) => event.preventDefault()}
      onContextMenu={(event) => event.preventDefault()}
      onDragStart={(event) => event.preventDefault()}
    >
      {children}
    </div>
  );
}
