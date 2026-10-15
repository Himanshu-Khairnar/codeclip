"use client";

import { useState } from "react";
import { ExternalLink, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { officeViewerUrl } from "@/lib/file-types";
import { cn } from "@/lib/utils";

interface OfficeViewProps {
  src: string;
  filename: string;
  className?: string;
}

/**
 * Word / Excel / PowerPoint preview via Microsoft's public Office viewer.
 * Vercel functions can't run LibreOffice, so the document is rendered by
 * the viewer from its (public, expiring) Cloudinary URL instead.
 */
export function OfficeView({ src, filename, className }: OfficeViewProps) {
  const [loaded, setLoaded] = useState(false);
  const viewer = officeViewerUrl(src);

  return (
    <div className={cn("w-full flex flex-col gap-2", className)}>
      <div className="relative w-full overflow-hidden rounded-md border border-border bg-white">
        {!loaded && (
          <div className="absolute inset-0 z-10 flex items-center justify-center gap-2 text-xs text-muted-foreground bg-muted/40 animate-fade">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading document…
          </div>
        )}
        <iframe
          src={viewer}
          title={filename}
          onLoad={() => setLoaded(true)}
          className={cn(
            "block w-full h-[60vh] sm:h-[520px] transition-opacity duration-300 ease-out",
            loaded ? "opacity-100" : "opacity-0"
          )}
          sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
        />
      </div>
      <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span>Rendered by the Microsoft Office viewer.</span>
        <Button asChild variant="ghost" size="sm" className="h-7 px-2 text-[11px] transition-transform duration-150 ease-out active:scale-95">
          <a href={viewer} target="_blank" rel="noopener noreferrer">
            <ExternalLink className="w-3 h-3 mr-1" /> Open full size
          </a>
        </Button>
      </div>
    </div>
  );
}
