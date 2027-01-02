import { getInitials } from "@/lib/format";
import { thumbnailUrl } from "@/lib/thumbnails";
import { cn } from "@/lib/utils";

interface UserAvatarProps {
  name?: string | null;
  src?: string | null;
  alt?: string;
  className?: string;
  fallbackClassName?: string;
}

/** Photo de profil utilisateur avec repli sur les initiales. */
export function UserAvatar({
  name,
  src,
  alt,
  className,
  fallbackClassName,
}: UserAvatarProps) {
  return (
    <span
      className={cn(
        "relative flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary text-xs font-bold text-primary-foreground",
        className,
      )}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={thumbnailUrl(src, 160) ?? src}
          alt={alt ?? name ?? "Photo de profil"}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover"
        />
      ) : (
        <span className={fallbackClassName}>{getInitials(name)}</span>
      )}
    </span>
  );
}
